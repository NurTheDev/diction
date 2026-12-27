import "server-only";
/**
 * UX-E · Student home pulse.
 *
 * Identity: `User.centerStudent` (exact link written at provisioning) first, falling back to the exact
 * normalized-phone check in `portalResultStudents`. Only academic fields are selected on `CenterStudent`
 * and `CenterExam` — never fee history, dues, phones or guardian data.
 * Results come from the shared audited `studentResultHistory` reader (published exams only).
 */
import { classShiftWords } from "@/lib/classes/shift-words";
import {
  portalResultStudents,
  studentResultHistory,
  type StudentResultHistory,
} from "@/lib/exams/student-results";
import { localName, meanPercent } from "@/lib/portal/teacher-summary";
import { latestPortalNotices, type PortalNoticePeek } from "@/lib/portal/portal-notices";
import { dailySheet, routineClass, shiftsForClass } from "@/lib/routine/read";
import type { DailySheetView } from "@/lib/routine/read";
import type { Language } from "@/lib/routine/time";
import { CenterExam, CenterStudent } from "@/models/CenterRecords";
import { User } from "@/models/User";
import type mongoose from "mongoose";

export type StudentUpcomingExam = {
  id: string;
  name: string;
  type: string;
  date: string;
  subjectCount: number;
  fullTotal: number;
};

export type StudentPulse = {
  studentId: string | null;
  name: string;
  idLabel: string;
  roll: string;
  className: string;
  shift: string;
  onHold: boolean;
  todaySheet: DailySheetView | null;
  upcoming: StudentUpcomingExam[];
  history: StudentResultHistory | null;
  averagePct: number | null;
  notices: PortalNoticePeek[];
  degraded: boolean;
};

const todayIso = (): string => new Date().toISOString().slice(0, 10);

type StudentIdentity = {
  _id: mongoose.Types.ObjectId;
  studentId: string;
  name: { bn: string; en?: string };
  roll?: string;
  status?: string;
  classGroup: mongoose.Types.ObjectId;
  examShift?: string;
};

const IDENTITY_SELECT = "studentId name roll status classGroup examShift";

export async function getStudentPulse(
  user: { id: string; role: string },
  language: Language,
): Promise<StudentPulse> {
  const locale = language === "en" ? "en" : "bn";
  const notices = await latestPortalNotices(user, locale, 3).catch(() => []);
  let degraded = false;

  const base = (): StudentPulse => ({
    studentId: null,
    name: "",
    idLabel: "",
    roll: "",
    className: "",
    shift: "",
    onHold: false,
    todaySheet: null,
    upcoming: [],
    history: null,
    averagePct: null,
    notices,
    degraded,
  });

  let student: StudentIdentity | null = null;
  try {
    const account = await User.findById(user.id)
      .select("centerStudent")
      .lean<{ centerStudent?: mongoose.Types.ObjectId } | null>();
    if (account?.centerStudent) {
      student = await CenterStudent.findOne({
        _id: account.centerStudent,
        status: { $ne: "removed" },
      })
        .select(IDENTITY_SELECT)
        .lean<StudentIdentity | null>();
    }
    if (!student) {
      const candidates = await portalResultStudents({ id: user.id, role: user.role });
      const own = candidates.find((c) => c.relation === "self") ?? candidates[0];
      if (own) {
        student = await CenterStudent.findById(own.id)
          .select(IDENTITY_SELECT)
          .lean<StudentIdentity | null>();
      }
    }
  } catch {
    return { ...base(), degraded: true };
  }

  if (!student) return base();
  const studentId = String(student._id);

  const [group, history] = await Promise.all([
    routineClass(String(student.classGroup), language).catch(() => {
      degraded = true;
      return null;
    }),
    studentResultHistory(studentId, locale).catch(() => {
      degraded = true;
      return null;
    }),
  ]);

  /* Exactly how `admin/routine/daily` resolves a class's shift: canonical keys translated through the
     class catalog, then any shift words already stored in master/daily routines. */
  const bnShiftLabels = await classShiftWords().catch(() => []);
  const groupShifts = group
    ? await shiftsForClass(group, bnShiftLabels).catch(() => [group.shift].filter(Boolean))
    : [];
  const groupShift = groupShifts[0] || group?.shift || "";

  const [todaySheet, upcomingDocs] = await Promise.all([
    group
      ? dailySheet(group.id, groupShift, todayIso(), language).catch(() => {
          degraded = true;
          return null;
        })
      : Promise.resolve(null),
    CenterExam.find({
      classGroups: student.classGroup,
      examShift: { $in: ["", null, "general", student.examShift || ""] },
      date: { $gte: todayIso() },
    })
      .select("name type date subjects")
      .sort({ date: 1, _id: -1 })
      .limit(4)
      .lean<{
        _id: mongoose.Types.ObjectId;
        name: { bn: string; en?: string };
        type: string;
        date: string;
        subjects: { fullMarks: number }[];
      }[]>()
      .catch(() => {
        degraded = true;
        return [];
      }),
  ]);

  const upcoming: StudentUpcomingExam[] = upcomingDocs.map((d) => ({
    id: String(d._id),
    name: localName(d.name, language),
    type: d.type,
    date: d.date,
    subjectCount: (d.subjects || []).length,
    fullTotal: (d.subjects || []).reduce((sum, s) => sum + (Number(s.fullMarks) || 0), 0),
  }));

  const presentPcts = (history?.results || [])
    .filter((r) => !r.absent)
    .map((r) => r.percentage);

  return {
    studentId,
    name: localName(student.name, language),
    idLabel: String(student.studentId || ""),
    roll: String(student.roll || ""),
    className: group?.name || history?.className || "",
    shift: groupShift,
    onHold: student.status === "on_hold",
    todaySheet,
    upcoming,
    history,
    averagePct: meanPercent(presentPcts),
    notices,
    degraded,
  };
}
