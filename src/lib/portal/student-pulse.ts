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
import { dhakaDay } from "@/lib/admin/today";
import { weekDay } from "@/lib/portal/completed-week";
import { localName, meanPercent } from "@/lib/portal/teacher-summary";
import { latestPortalNotices, type PortalNoticePeek } from "@/lib/portal/portal-notices";
import { dailySheet, routineClass, shiftsForClass } from "@/lib/routine/read";
import type { DailySheetView } from "@/lib/routine/read";
import { isStudentGroup, takesSubject } from "@/lib/exams/subject-groups";
import { subjectPlan } from "@/lib/exams/subject-plan";
import { examShiftForRoutine } from "@/lib/routine/linked-exams";
import type { Language } from "@/lib/routine/time";
import { CenterExam, CenterStudent } from "@/models/CenterRecords";
import { CenterExamRoutine } from "@/models/CenterExamRoutine";
import { User } from "@/models/User";
import type mongoose from "mongoose";

export type StudentUpcomingExam = {
  id: string;
  name: string;
  type: string;
  date: string;
  subjectCount: number;
  fullTotal: number;
  /** What to study, when the exam routine says it. */
  syllabus: string;
};
/** What a parent's child card needs beyond attendance. */
export type ChildAcademics = { history: StudentResultHistory | null; upcoming: StudentUpcomingExam[] };

export type StudentPulse = {
  studentId: string | null;
  name: string;
  idLabel: string;
  roll: string;
  className: string;
  shift: string;
  onHold: boolean;
  todaySheet: DailySheetView | null;
  /** Read only once today has no class left, so an evening visit shows what to get ready for. */
  tomorrowSheet: DailySheetView | null;
  upcoming: StudentUpcomingExam[];
  history: StudentResultHistory | null;
  averagePct: number | null;
  notices: PortalNoticePeek[];
  degraded: boolean;
};

const todayIso = (): string => dhakaDay();

/** Clock time in Dhaka as "HH:MM", to know which of today's classes are over. */
const dhakaClock = (now = new Date()): string =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now);

type StudentIdentity = {
  _id: mongoose.Types.ObjectId;
  studentId: string;
  name: { bn: string; en?: string };
  roll?: string;
  status?: string;
  classGroup: mongoose.Types.ObjectId;
  examShift?: string;
  group?: string;
  subjectsOff?: string[];
  subjectsOn?: string[];
};

const IDENTITY_SELECT = "studentId name roll status classGroup examShift group subjectsOff subjectsOn";

type ExamPerson = Pick<StudentIdentity, "classGroup" | "examShift" | "group" | "subjectsOff" | "subjectsOn">;

/** The next exams of a student's class and exam shift, with the syllabus the routine gives for each. */
async function upcomingExams(
  student: ExamPerson,
  language: Language,
): Promise<StudentUpcomingExam[]> {
  const all = await CenterExam.find({
    classGroups: student.classGroup,
    examShift: { $in: ["", null, "general", student.examShift || ""] },
    date: { $gte: todayIso() },
  })
    .select("name type date subjects")
    .sort({ date: 1, _id: -1 })
    .limit(30)
    .lean<{
      _id: mongoose.Types.ObjectId;
      name: { bn: string; en?: string };
      type: string;
      date: string;
      subjects: { name: { bn: string }; groups?: string[]; fullMarks: number }[];
    }[]>();
  // The departments of Class 9 and up sit side by side: show what this student sits. Three subjects a day is usual.
  const sits = isStudentGroup(student.group) && all.length ? takesSubject(await subjectPlan(), student) : null;
  const docs = all.filter((exam) => !sits || !exam.subjects?.length || exam.subjects.some((subject) => sits(subject.name.bn, subject.groups))).slice(0, 6);
  const plans = docs.length
    ? await CenterExamRoutine.find({ exam: { $in: docs.map((d) => d._id) }, classGroup: student.classGroup })
        .select("exam syllabus")
        .lean<{ exam: unknown; syllabus?: string }[]>()
    : [];
  const syllabus = new Map(plans.map((plan) => [String(plan.exam), String(plan.syllabus || "")]));
  return docs.map((d) => ({
    id: String(d._id),
    name: localName(d.name, language),
    type: d.type,
    date: d.date,
    subjectCount: (d.subjects || []).length,
    fullTotal: (d.subjects || []).reduce((sum, s) => sum + (Number(s.fullMarks) || 0), 0),
    syllabus: syllabus.get(String(d._id)) || "",
  }));
}

/** One child for a parent's home. The caller passes an id it already resolved as this parent's own child. */
export async function childAcademics(studentId: string, language: Language): Promise<ChildAcademics | null> {
  const student = await CenterStudent.findOne({ _id: studentId, status: { $ne: "removed" } })
    .select("classGroup examShift group subjectsOff subjectsOn")
    .lean<ExamPerson | null>();
  if (!student) return null;
  const [history, upcoming] = await Promise.all([
    studentResultHistory(studentId, language),
    upcomingExams(student, language),
  ]);
  return { history, upcoming };
}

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
    tomorrowSheet: null,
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
  /* The student's own shift, when their class has several; and only the lessons of their own department. */
  const own = group && student.examShift
    ? groupShifts.find((word) => examShiftForRoutine(group, word, bnShiftLabels) === student.examShift) : undefined;
  const groupShift = own || groupShifts[0] || group?.shift || "";
  const mine = (sheet: DailySheetView | null): DailySheetView | null => sheet && student.group
    ? { ...sheet, periods: sheet.periods.filter((period) => !period.group || period.group === student.group) } : sheet;

  const [todaySheet, upcoming] = await Promise.all([
    group
      ? dailySheet(group.id, groupShift, todayIso(), language).then(mine).catch(() => {
          degraded = true;
          return null;
        })
      : Promise.resolve(null),
    upcomingExams(student, language).catch(() => {
      degraded = true;
      return [];
    }),
  ]);
  const classesLeft = !!todaySheet && todaySheet.status !== "holiday" && todaySheet.periods.some((p) => p.end > dhakaClock());
  const tomorrowSheet = group && !classesLeft
    ? await dailySheet(group.id, groupShift, weekDay(todayIso(), 1), language).then(mine).catch(() => null)
    : null;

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
    tomorrowSheet,
    upcoming,
    history,
    averagePct: meanPercent(presentPcts),
    notices,
    degraded,
  };
}
