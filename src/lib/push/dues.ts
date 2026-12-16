import 'server-only';
import { connectDB } from '@/lib/db';
import { formatNumber } from '@/lib/admin/format';
import { parentUserIds } from '@/lib/attendance/notify';
import { liveClassDues } from '@/lib/center/dues-query';
import { dhakaCalendar } from '@/lib/center/month-status';
import { CenterClassGroup, CenterSettings, CenterStudent } from '@/models/CenterRecords';
import { User } from '@/models/User';
import bn from '@/messages/bn.json';
import en from '@/messages/en.json';
import { duePushDay } from './rules';
import { claimPush, pushConfigured, pushToUsers } from './send';

type Name = { bn: string; en?: string };

/**
 * Roadmap #9 · the dues ladder, first rung (07:05 job): on the morning after the fee due day, a free push
 * to each owing student's own login and parents. Rung two is the existing opt-in SMS on its own day; rung
 * three is the staff call list (due follow-ups). Amounts come from the same live dues read the due list
 * and the SMS use — nothing is calculated here. Once per person per student per month. Never SMS.
 */
export async function runDuePush(options: { now?: Date; force?: boolean } = {}): Promise<{ ran: false; reason: string } | { ran: true; students: number; sent: number }> {
  if (!pushConfigured()) return { ran: false, reason: 'push off' };
  const now = options.now || new Date();
  await connectDB();
  const settings = await CenterSettings.findOne({ key: 'main' }).select('dueDay').lean<{ dueDay?: number } | null>();
  const today = dhakaCalendar(now);
  if (!options.force && today.day !== duePushDay(settings?.dueDay)) return { ran: false, reason: 'not the day' };
  const month = `${today.year}-${String(today.month).padStart(2, '0')}`;
  const groups = await CenterClassGroup.find({ active: true }).select('_id').limit(200).lean();
  let students = 0, sent = 0;
  for (const group of groups) {
    try {
      const dues = await liveClassDues(String(group._id), now, undefined, { held: false });
      if (!dues.rows.length) continue;
      const phones = await CenterStudent.find({ _id: { $in: dues.rows.map((r) => r.student._id) } }).select('guardianPhone altPhone')
        .lean<{ _id: unknown; guardianPhone?: string; altPhone?: string }[]>();
      const byId = new Map(phones.map((p) => [String(p._id), p]));
      for (const row of dues.rows) {
        const id = String(row.student._id);
        const own = await User.find({ role: 'student', active: true, centerStudent: row.student._id }).select('_id').limit(5).lean();
        const people = [...own.map((u) => ({ id: String(u._id), home: 'dashboard' })),
          ...(await parentUserIds(byId.get(id) || {})).map((u) => ({ id: u, home: 'parent/fees' }))];
        if (people.length) students += 1;
        for (const person of people) {
          if (!(await claimPush(`dues:${month}:${id}:${person.id}`, person.id, 'dues'))) continue;
          const result = await pushToUsers([person.id], (locale) => {
            const text = (locale === 'en' ? en : bn).push;
            const name = (locale === 'en' && (row.student.name as Name).en) || (row.student.name as Name).bn;
            const fill: Record<string, string> = { name, count: formatNumber(row.months.length, locale), amount: formatNumber(row.total, locale) };
            return { title: text.duesTitle.replace('{name}', name), body: text.duesBody.replace(/\{(\w+)\}/g, (w, k) => fill[k] ?? w),
              url: `/${locale}/${person.home}`, tag: `dues-${id}` };
          });
          sent += result.sent;
        }
      }
    } catch (error) {
      console.error('[push] dues reminder failed for one class:', (error as Error).message);
    }
  }
  return { ran: true, students, sent };
}
