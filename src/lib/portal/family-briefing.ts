import "server-only";
import { dhakaDay } from "@/lib/admin/today";
import type { NotYetDue } from "@/lib/portal/parent-home-dues";
import { portalResultStudents } from "@/lib/exams/student-results";
import { loadStudentStatement } from "@/lib/reports/ledger-data";
import { CenterExam, CenterStudent } from "@/models/CenterRecords";

export type FamilyChildDues = { id: string; name: string; outstanding: number; dueMonths: string[]; /** This month's fee while its due day has not passed: part of `outstanding`, but not late. */ notYet?: NotYetDue | null };
export type FamilyBriefingData = { children: FamilyChildDues[]; examsSoon: number };

/**
 * What a student or parent should know today: each linked child's monthly-fee dues, read through the
 * same ledger engine as the admin statement (read only, nothing is recalculated here), and how many
 * exams fall in the next 7 days. A child whose statement cannot be read is left out, not shown as 0.
 */
export async function familyBriefingData(user: { id: string; role: string }, locale: string, now = new Date()): Promise<FamilyBriefingData> {
  const linked = await portalResultStudents(user);
  if (!linked.length) return { children: [], examsSoon: 0 };
  const today = dhakaDay(now);
  const weekEnd = dhakaDay(new Date(now.getTime() + 7 * 86_400_000));
  const [statements, profiles] = await Promise.all([
    Promise.all(linked.map((child) => loadStudentStatement(child.id, locale, now).catch(() => null))),
    CenterStudent.find({ _id: { $in: linked.map((child) => child.id) } })
      .select("classGroup examShift")
      .lean<{ classGroup: unknown; examShift?: string }[]>(),
  ]);
  const exams = profiles.length
    ? await CenterExam.find({
        $or: profiles.map((p) => ({ classGroups: p.classGroup, examShift: { $in: ["", null, "general", p.examShift || ""] } })),
        date: { $gte: today, $lte: weekEnd },
      })
        .select("_id")
        .limit(50)
        .lean()
    : [];
  const children = linked.flatMap((child, i) => {
    const summary = statements[i]?.statement.summary;
    return summary ? [{ id: child.id, name: child.name, outstanding: summary.outstanding, dueMonths: summary.dueMonths.map((m) => m.monthKey), notYet: summary.notYet }] : [];
  });
  return { children, examsSoon: exams.length };
}
