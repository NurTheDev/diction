import "server-only";
/**
 * UX-E · Teacher home pulse.
 *
 * Scope rule (enforced again here, not just on `/teacher/exams`):
 *   - Exams are read ONLY where `classGroups` intersects `scope.classGroups` (`getExamScope()`).
 *   - Headcounts come from active `CenterStudent` aggregation with `.select()` never touching student
 *     documents, phones, guardians or fees — counts only.
 *   - Class performance comes from PUBLISHED `CenterExamResult` rows in those class groups only.
 *   - `aggregate()` does not cast string ids, so every aggregation receives the lean `ObjectId`s.
 * Every section is fault-isolated so a missing DB in preview or a single query error never 500s home.
 */
import type mongoose from "mongoose";
import { dhakaDay } from "@/lib/admin/today";
import { getExamScope } from "@/lib/exams/exam-actor";
import { notSittingCounts } from "@/lib/exams/subject-plan";
import {
  classPerformancePipeline,
  meanPercent,
  passRate,
  type ScheduleLike,
  localName,
} from "@/lib/portal/teacher-summary";
import { latestPortalNotices, type PortalNoticePeek } from "@/lib/portal/portal-notices";
import { teacherSchedule } from "@/lib/routine/read";
import type { Language } from "@/lib/routine/time";
import {
  CenterClassGroup,
  CenterExam,
  CenterExamResult,
  CenterStudent,
} from "@/models/CenterRecords";

export type TeacherPulseClass = {
  id: string;
  name: string;
  students: number;
  active: boolean;
};

export type TeacherPulseExam = {
  id: string;
  name: string;
  type: string;
  date: string;
  classNames: string;
  studentCount: number;
  markedCount: number;
  status: "draft" | "published";
};

export type TeacherPerformancePoint = {
  examId: string;
  name: string;
  date: string;
  avgPct: number | null;
  passRate: number | null;
  present: number;
  total: number;
  aPlus: number;
  topPct: number | null;
};

export type TeacherPulse = {
  classes: TeacherPulseClass[];
  schedule: ScheduleLike | null;
  upcoming: TeacherPulseExam[];
  awaitingMarks: TeacherPulseExam[];
  performance: TeacherPerformancePoint[];
  periodsThisWeek: number;
  notices: PortalNoticePeek[];
  degraded: boolean;
};

export function emptyTeacherPulse(
  notices: PortalNoticePeek[] = [],
  degraded = false,
): TeacherPulse {
  return {
    classes: [],
    schedule: null,
    upcoming: [],
    awaitingMarks: [],
    performance: [],
    periodsThisWeek: 0,
    notices,
    degraded,
  };
}

type LeanGroup = {
  _id: mongoose.Types.ObjectId;
  name: { bn: string; en?: string };
  active?: boolean;
};

type LeanExam = {
  _id: mongoose.Types.ObjectId;
  name: { bn: string; en?: string };
  type: string;
  date: string;
  classGroups: mongoose.Types.ObjectId[];
  status: "draft" | "published";
  excludedStudents?: { classGroup?: mongoose.Types.ObjectId; guest?: boolean }[];
  movedStudents?: { classGroup?: mongoose.Types.ObjectId }[];
};

const todayIso = (): string => dhakaDay();

export async function getTeacherPulse(
  user: { id: string; role: string },
  language: Language,
): Promise<TeacherPulse> {
  let degraded = false;
  const [scope, schedule, notices] = await Promise.all([
    getExamScope().catch(() => {
      degraded = true;
      return null;
    }),
    teacherSchedule(user.id, language).catch(() => {
      degraded = true;
      return null;
    }),
    latestPortalNotices(user, language, 3).catch(() => {
      degraded = true;
      return [] as PortalNoticePeek[];
    }),
  ]);

  if (!scope || degraded) return emptyTeacherPulse(notices, true);
  const allowed = scope.classGroups ?? [];
  if (!allowed.length) return emptyTeacherPulse(notices, false);
  const allowedSet = new Set(allowed);

  const groupDocs = await CenterClassGroup.find({ _id: { $in: allowed } })
    .select("name active order")
    .sort({ active: -1, order: 1, "name.bn": 1 })
    .limit(50)
    .lean<LeanGroup[]>()
    .catch(() => {
      degraded = true;
      return [] as LeanGroup[];
    });
  if (degraded || !groupDocs.length) return { ...emptyTeacherPulse(notices, degraded), schedule: schedule as ScheduleLike | null };

  const groupIds = groupDocs.map((g) => g._id);
  const classNames = new Map(
    groupDocs.map((g) => [String(g._id), localName(g.name, language)]),
  );

  const [studentRows, upcomingDocs, draftDocs, recentPublished] = await Promise.all([
    CenterStudent.aggregate<{ _id: mongoose.Types.ObjectId; count: number }>([
      { $match: { classGroup: { $in: groupIds }, status: "active" } },
      { $group: { _id: "$classGroup", count: { $sum: 1 } } },
    ]).catch(() => {
      degraded = true;
      return [];
    }),
    CenterExam.find({
      classGroups: { $in: groupIds },
      date: { $gte: todayIso() },
    })
      .select("name type date classGroups status")
      .sort({ date: 1, _id: -1 })
      .limit(4)
      .lean<LeanExam[]>()
      .catch(() => {
        degraded = true;
        return [];
      }),
    CenterExam.find({ classGroups: { $in: groupIds }, status: "draft", date: { $lte: todayIso() } })
      .select("name type date classGroups status excludedStudents.classGroup excludedStudents.guest movedStudents.classGroup")
      .sort({ date: -1, _id: -1 })
      .limit(8)
      .lean<LeanExam[]>()
      .catch(() => {
        degraded = true;
        return [];
      }),
    CenterExam.find({ classGroups: { $in: groupIds }, status: "published" })
      .select("name type date classGroups status")
      .sort({ date: -1, _id: -1 })
      .limit(8)
      .lean<LeanExam[]>()
      .catch(() => {
        degraded = true;
        return [];
      }),
  ]);

  const studentCounts = new Map(
    studentRows.map((r) => [String(r._id), Number(r.count) || 0]),
  );
  const classes: TeacherPulseClass[] = groupDocs.map((g) => ({
    id: String(g._id),
    name: classNames.get(String(g._id)) || "",
    students: studentCounts.get(String(g._id)) ?? 0,
    active: g.active !== false,
  }));

  const notSitting = await notSittingCounts([...upcomingDocs, ...draftDocs].map((d) => d._id), groupIds).catch(() => {
    degraded = true;
    return new Map<string, number>();
  });
  const ownClassesOf = (exam: LeanExam): string[] =>
    (exam.classGroups || []).map(String).filter((id) => allowedSet.has(id));
  const countFor = (exam: LeanExam): number =>
    ownClassesOf(exam).reduce((sum, id) => sum + (studentCounts.get(id) ?? 0) +
      (exam.movedStudents || []).filter((row) => String(row.classGroup) === id).length -
      (exam.excludedStudents || []).filter((row) => !row.guest && String(row.classGroup) === id).length, 0) - (notSitting.get(String(exam._id)) ?? 0);
  const namesFor = (exam: LeanExam): string =>
    ownClassesOf(exam)
      .map((id) => classNames.get(id))
      .filter(Boolean)
      .join(", ");

  const markedRows = draftDocs.length
    ? await CenterExamResult.aggregate<{ _id: mongoose.Types.ObjectId; marked: number }>([
        { $match: { exam: { $in: draftDocs.map((d) => d._id) }, classGroup: { $in: groupIds } } },
        { $group: { _id: "$exam", marked: { $sum: 1 } } },
      ]).catch(() => {
        degraded = true;
        return [];
      })
    : [];
  const markedByExam = new Map(markedRows.map((r) => [String(r._id), Number(r.marked) || 0]));

  const upcoming: TeacherPulseExam[] = upcomingDocs.map((d) => ({
    id: String(d._id),
    name: localName(d.name, language),
    type: d.type,
    date: d.date,
    classNames: namesFor(d),
    studentCount: countFor(d),
    markedCount: markedByExam.get(String(d._id)) ?? 0,
    status: d.status,
  }));

  const awaitingMarks: TeacherPulseExam[] = draftDocs
    .map((d) => {
      const total = countFor(d);
      const marked = markedByExam.get(String(d._id)) ?? 0;
      return {
        id: String(d._id),
        name: localName(d.name, language),
        type: d.type,
        date: d.date,
        classNames: namesFor(d),
        studentCount: total,
        markedCount: marked,
        status: d.status,
      };
    })
    .filter((row) => row.studentCount === 0 || row.markedCount < row.studentCount)
    .slice(0, 4);

  type PerfRow = {
    _id: mongoose.Types.ObjectId;
    total: number;
    present: number;
    passed: number;
    aPlus: number;
    avgPct: number | null;
    topPct: number | null;
  };
  const perfRows = recentPublished.length
    ? await CenterExamResult.aggregate<PerfRow>(
        classPerformancePipeline(
          recentPublished.map((d) => d._id),
          groupIds,
        ),
      ).catch(() => {
        degraded = true;
        return [] as PerfRow[];
      })
    : [];
  const perfByExam = new Map(perfRows.map((r) => [String(r._id), r]));
  const performance: TeacherPerformancePoint[] = recentPublished
    .filter((d) => perfByExam.has(String(d._id)))
    .map((d) => {
      const row = perfByExam.get(String(d._id))!;
      return {
        examId: String(d._id),
        name: localName(d.name, language),
        date: d.date,
        avgPct: meanPercent(row.avgPct === null ? [] : [row.avgPct]),
        passRate: passRate(Number(row.passed) || 0, Number(row.present) || 0),
        present: Number(row.present) || 0,
        total: Number(row.total) || 0,
        aPlus: Number(row.aPlus) || 0,
        topPct: row.topPct === null ? null : Math.round(row.topPct * 10) / 10,
      };
    });

  const typedSchedule = schedule as ScheduleLike | null;
  const periodsThisWeek = (typedSchedule?.week || []).reduce(
    (sum, day) => sum + day.rows.length,
    0,
  );

  return {
    classes,
    schedule: typedSchedule,
    upcoming,
    awaitingMarks,
    performance,
    periodsThisWeek,
    notices,
    degraded,
  };
}
