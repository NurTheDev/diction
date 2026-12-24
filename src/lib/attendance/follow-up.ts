import 'server-only';
import { dhakaDay } from '@/lib/admin/today';
import { classDaysOff } from '@/lib/exam-routine/clash-data';
import { weekDay } from '@/lib/portal/completed-week';
import { CenterAttendance } from '@/models/CenterAttendance';
import { CenterClassGroup, CenterStudent } from '@/models/CenterRecords';
import { absentStreaks } from './dropout';
import { MISSED_BACK_DAYS, missedRolls } from './rules';

/** Roll calls nobody took in the last three days, over every active class or only a teacher's own, and where to take the oldest. */
export async function missedRollWork(now = new Date(), classIds?: string[]): Promise<{ count: number; href: string }> {
  const today = dhakaDay(now), page = classIds ? '/teacher/attendance' : '/admin/students/attendance';
  const active = await CenterClassGroup.find({ active: true, ...(classIds ? { _id: { $in: classIds } } : {}) }).select('_id').lean<{ _id: unknown }[]>();
  const from = weekDay(today, -14 - MISSED_BACK_DAYS);
  const rolls = await CenterAttendance.find({ classGroup: { $in: active.map((row) => row._id) }, day: { $gte: from, $lt: today } }).select('classGroup day').lean<{ classGroup: unknown; day: string }[]>();
  if (!rolls.length) return { count: 0, href: page };
  const rows = rolls.map((roll) => ({ classGroup: String(roll.classGroup), day: roll.day }));
  const missed = missedRolls(today, rows, await classDaysOff([...new Set(rows.map((row) => row.classGroup))], weekDay(today, -MISSED_BACK_DAYS)));
  return { count: missed.length, href: missed[0] ? `${page}?class=${missed[0].classGroup}&day=${missed[0].day}` : page };
}

type Name = { bn: string; en?: string };
export type AtRiskStudent = { _id: unknown; studentId: string; name: Name; classGroup?: unknown; guardianPhone?: string; absences: number; since: string };
/** #17 · Active students whose latest roll calls (30 days) are all absences. The page and "Do next" share this. */
export async function atRiskStudents(now = new Date()): Promise<AtRiskStudent[]> {
  const marks = await CenterAttendance.aggregate<{ day: string; student: unknown; status: string }>([
    { $match: { day: { $gte: weekDay(dhakaDay(now), -30) } } },
    { $unwind: '$marks' },
    { $project: { _id: 0, day: 1, student: '$marks.student', status: '$marks.status' } },
  ]);
  const streaks = absentStreaks(marks.map((mark) => ({ day: mark.day, student: String(mark.student), status: mark.status })));
  if (!streaks.size) return [];
  const students = await CenterStudent.find({ _id: { $in: [...streaks.keys()] }, status: 'active' }).select('studentId name classGroup guardianPhone')
    .lean<Omit<AtRiskStudent, 'absences' | 'since'>[]>();
  return students.map((student) => ({ ...student, ...streaks.get(String(student._id))! }))
    .sort((a, b) => b.absences - a.absences || a.since.localeCompare(b.since));
}
