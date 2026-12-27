import 'server-only';
import { dhakaDay } from '@/lib/admin/today';
import { connectDB } from '@/lib/db';
import { portalResultStudents } from '@/lib/exams/student-results';
import { familyBriefingData } from '@/lib/portal/family-briefing';
import { CenterAttendance } from '@/models/CenterAttendance';
import { CenterExam, CenterStudent } from '@/models/CenterRecords';
import { PushSubscription } from '@/models/PushSubscription';
import { User } from '@/models/User';
import bn from '@/messages/bn.json';
import en from '@/messages/en.json';
import { claimPush, pushConfigured, pushToUsers } from './send';
import { WEEKLY_DAY, dhakaWeekday, isoWeek, weeklyMessage, type WeeklyFacts } from './weekly-text';
import {lastCompletedWeek,weeklyReportPath,weekDay} from '@/lib/portal/completed-week';

export type WeeklyResult = { ran: false; reason: 'off' | 'not_today' } | { ran: true; people: number; sent: number; skipped: number; failed: number };


/**
 * Roadmap #19 · Friday morning, every student and parent with a phone switched on gets one free push per
 * child: last completed Mon–Sun roll call, current months of fees due (read from the same ledger engine as the office statement,
 * nothing recalculated), and exams in the next seven days. Each person is claimed once per ISO week before
 * anything is sent, so a re-run never repeats it. Never SMS.
 */
export async function runWeeklySummary(options: { now?: Date; force?: boolean; deadline?: number } = {}): Promise<WeeklyResult> {
  const now = options.now || new Date();
  if (!pushConfigured()) return { ran: false, reason: 'off' };
  if (!options.force && dhakaWeekday(now) !== WEEKLY_DAY) return { ran: false, reason: 'not_today' };
  await connectDB();
  const today = dhakaDay(now), completed = lastCompletedWeek(now), nextWeek = weekDay(today, 7), week = isoWeek(today);
  const subscribed = await PushSubscription.distinct('user', { active: true });
  const people = await User.find({ _id: { $in: subscribed }, role: { $in: ['parent', 'student'] }, active: true })
    .select('_id role').limit(2000).lean<{ _id: unknown; role: string }[]>();
  const deadline = options.deadline ?? Date.now() + 45_000;
  let sent = 0, skipped = 0, failed = 0;
  for (const person of people) {
    // shortcut: one 60-second job; past the deadline the rest wait for next week. Batch by cursor if families pass ~1,500.
    if (Date.now() > deadline) break;
    const user = { id: String(person._id), role: person.role };
    try {
      const children = await portalResultStudents(user);
      if (!children.length || !(await claimPush(`weekly:${week}:${user.id}`, user.id, 'weekly'))) { skipped += 1; continue; }
      const ids = children.map((c) => c.id);
      const [family, rolls, profiles] = await Promise.all([
        familyBriefingData(user, 'bn', now).catch(() => null),
        CenterAttendance.find({ 'marks.student': { $in: ids }, day: { $gte: completed.start, $lte: completed.end } }).select('marks').lean(),
        CenterStudent.find({ _id: { $in: ids } }).select('name classGroup examShift')
          .lean<{ _id: unknown; name: { bn: string; en?: string }; classGroup: unknown; examShift?: string }[]>(),
      ]);
      for (const profile of profiles) {
        const id = String(profile._id);
        const marks = rolls.flatMap((r) => r.marks.filter((m) => String(m.student) === id));
        const exams = await CenterExam.countDocuments({ classGroups: profile.classGroup, examShift: { $in: ['', null, 'general', profile.examShift || ''] }, date: { $gte: today, $lte: nextWeek } });
        const dues = family?.children.find((c) => c.id === id);
        const facts = (locale: 'bn' | 'en'): WeeklyFacts => ({
          name: (locale === 'en' && profile.name.en) || profile.name.bn, held: marks.length,
          present: marks.filter((m) => m.status !== 'absent').length, absent: marks.filter((m) => m.status === 'absent').length,
          dueMonths: dues ? dues.dueMonths.length : null, examsNextWeek: exams,
        });
        const role = user.role === 'parent' ? 'parent' : 'student';
        const result = await pushToUsers([user.id], (locale) => ({
          ...weeklyMessage(facts(locale), (locale === 'en' ? en : bn).push, locale), url: weeklyReportPath(locale,role,id,completed.start), tag: `weekly-${id}`,
        }));
        sent += result.sent; failed += result.failed;
      }
    } catch (error) {
      failed += 1;
      console.error('[push] weekly summary failed for one person:', (error as Error).message);
    }
  }
  return { ran: true, people: people.length, sent, skipped, failed };
}
