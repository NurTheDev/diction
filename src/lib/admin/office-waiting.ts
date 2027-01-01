import 'server-only';
import { classNeeds } from '@/lib/classes/class-needs';
import { atRiskStudents, missedRollWork } from '@/lib/attendance/follow-up';
import { parentCallbackQueue } from '@/lib/portal/parent-callback';
import { oldNoticeFilter } from '@/lib/content/old-notices';
import { Editorial } from '@/models/Editorial';
import { FamilyVoice } from '@/models/FamilyVoice';
import { unconfirmedLinks } from '@/lib/family/links';
import { teacherPayWaiting } from '@/lib/teacher-pay/data';
import { missingRegularExpenses } from '@/lib/reports/regular-expenses';
import { paymentsOn } from '@/lib/reports/report-rows';
import { CenterCashCount } from '@/models/CenterCashCount';
import type { BriefingInput } from './briefing';
import { jobsNeedingHelp } from './job-runs';
import { dhakaDay } from './today';

/** Who took cash yesterday and never counted their drawer. */
async function uncountedDrawers(now: Date): Promise<{ count: number; href: string }> {
  const day = dhakaDay(new Date(now.getTime() - 86_400_000));
  const [payments, counted] = await Promise.all([paymentsOn(day), CenterCashCount.distinct('operator', { day })]);
  const done = new Set(counted.map(String));
  const took = new Set(payments.map((row) => String(row.receivedBy || '')).filter((id) => id && !done.has(id)));
  return { count: took.size, href: `/admin/reports/daily?date=${day}` };
}

type Waiting = Pick<BriefingInput, 'rolls' | 'atRisk' | 'callbacks' | 'jobs' | 'classes' | 'voices' | 'oldNotices' | 'drawers' | 'expenses' | 'parentLinks' | 'teacherPay'>;
/** The "Do next" lines no other card reads. A failed read is left out and reported, never shown as zero. */
export async function officeWaiting(superadmin: boolean, classes: boolean, now = new Date()): Promise<{ waiting: Waiting; incomplete: boolean }> {
  let incomplete = false;
  const read = <T>(work: Promise<T>) => work.catch(() => { incomplete = true; return undefined; });
  const [rolls, atRisk, callbacks, jobs, needs, voices, oldNotices, drawers, expenses, parentLinks, teacherPay] = await Promise.all([
    read(missedRollWork(now)),
    read(atRiskStudents(now).then((rows) => rows.length)),
    read(parentCallbackQueue(now).then((rows) => rows.length)),
    superadmin ? read(jobsNeedingHelp(now)) : undefined,
    classes ? read(classNeeds(now)) : undefined,
    superadmin ? read(FamilyVoice.countDocuments({ done: false })) : undefined,
    read(Editorial.countDocuments(oldNoticeFilter(now))),
    read(uncountedDrawers(now)),
    read(missingRegularExpenses(dhakaDay(now).slice(0, 7)).then((rows) => rows.length)),
    read(unconfirmedLinks()),
    read(teacherPayWaiting(now)),
  ]);
  return { waiting: { rolls, atRisk, callbacks, jobs, voices, oldNotices, drawers, expenses, parentLinks, teacherPay, classes: needs && {
    fees: needs.fees.rows.length, finished: needs.finished.length, finishedId: needs.finished[0]?.id || '',
    behind: needs.behind.count, behindId: needs.behind.id, deciding: needs.deciding, moved: needs.moved } }, incomplete };
}
