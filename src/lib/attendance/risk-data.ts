import 'server-only';
import { dhakaDay } from '@/lib/admin/today';
import { liveClassDues } from '@/lib/center/dues-query';
import { weekDay } from '@/lib/portal/completed-week';
import { CenterAttendance } from '@/models/CenterAttendance';
import { CenterExam, CenterExamResult, CenterStudent } from '@/models/CenterRecords';
import type { AtRiskStudent } from './follow-up';
import { needsCall, riskSignals, type RiskFacts, type RiskSignal } from './risk';

type Name = { bn: string; en?: string };
export type RiskFamily = { id: string; studentId: string; name: Name; classGroup: string; guardianPhone: string; since: string; facts: RiskFacts; signals: RiskSignal[] };

/**
 * Every active student with two signs at once, and everybody already absent `absent.length` times in a row.
 * `money` is false for a reader who may not see fees: that sign is then neither read nor shown.
 */
export async function familiesAtRisk(absent: readonly AtRiskStudent[], money: boolean, now = new Date()): Promise<{ rows: RiskFamily[]; duesMissing: boolean }> {
  const today = dhakaDay(now);
  const [students, rolls, exams] = await Promise.all([
    CenterStudent.find({ status: 'active' }).select('studentId name classGroup guardianPhone').limit(5000).lean<{ _id: unknown; studentId: string; name: Name; classGroup?: unknown; guardianPhone?: string }[]>(),
    CenterAttendance.aggregate<{ _id: unknown; rolls: number; absent: number }>([
      { $match: { day: { $gte: weekDay(today, -30) } } }, { $unwind: '$marks' },
      { $group: { _id: '$marks.student', rolls: { $sum: 1 }, absent: { $sum: { $cond: [{ $eq: ['$marks.status', 'absent'] }, 1, 0] } } } }]),
    CenterExam.find({ status: 'published', date: { $gte: weekDay(today, -150), $lte: today } }).select('date').limit(1000).lean<{ _id: unknown; date: string }[]>(),
  ]);
  const dates = new Map(exams.map((exam) => [String(exam._id), exam.date]));
  const results = exams.length ? await CenterExamResult.find({ exam: { $in: exams.map((exam) => exam._id) }, grade: { $ne: 'ABSENT' } }).select('student exam percentage').lean<{ student: unknown; exam: unknown; percentage: number }[]>() : [];
  const marks = new Map<string, { date: string; mark: number }[]>();
  for (const row of results) { const key = String(row.student); marks.set(key, [...marks.get(key) || [], { date: dates.get(String(row.exam)) || '', mark: Number(row.percentage) || 0 }]); }
  const dues = new Map<string, number>();
  let duesMissing = false;
  if (money) for (const classId of new Set(students.map((row) => String(row.classGroup || '')).filter(Boolean)))
    try { for (const row of (await liveClassDues(classId, now, undefined, { held: false })).rows) dues.set(String(row.student._id), row.months.length); }
    catch { duesMissing = true; }
  const seen = new Map(rolls.map((row) => [String(row._id), row])), runs = new Map(absent.map((row) => [String(row._id), row]));
  const rows = students.flatMap((student): RiskFamily[] => {
    const id = String(student._id), run = runs.get(id), roll = seen.get(id);
    const facts: RiskFacts = { streak: run?.absences || 0, rolls: roll?.rolls || 0, absent: roll?.absent || 0, dueMonths: dues.get(id) || 0,
      marks: (marks.get(id) || []).sort((a, b) => b.date.localeCompare(a.date)).map((row) => row.mark) };
    return needsCall(facts) ? [{ id, studentId: student.studentId, name: student.name, classGroup: String(student.classGroup || ''), guardianPhone: student.guardianPhone || '', since: run?.since || '', facts, signals: riskSignals(facts) }] : [];
  });
  return { rows: rows.sort((a, b) => b.signals.length - a.signals.length || b.facts.streak - a.facts.streak), duesMissing };
}
