import 'server-only';
import { classNeeds } from '@/lib/classes/class-needs';
import { atRiskStudents, missedRollWork } from '@/lib/attendance/follow-up';
import { parentCallbackQueue } from '@/lib/portal/parent-callback';
import { Lead } from '@/models/Lead';
import type { BriefingInput } from './briefing';
import { jobsNeedingHelp } from './job-runs';
import { dhakaToday } from './today';

type Waiting = Pick<BriefingInput, 'rolls' | 'atRisk' | 'callbacks' | 'calls' | 'jobs' | 'classes'>;
/** The "Do next" lines no other card reads. A failed read is left out and reported, never shown as zero. */
export async function officeWaiting(superadmin: boolean, classes: boolean, now = new Date()): Promise<{ waiting: Waiting; incomplete: boolean }> {
  let incomplete = false;
  const read = <T>(work: Promise<T>) => work.catch(() => { incomplete = true; return undefined; });
  const [rolls, atRisk, callbacks, calls, jobs, needs] = await Promise.all([
    read(missedRollWork(now)),
    read(atRiskStudents(now).then((rows) => rows.length)),
    read(parentCallbackQueue(now).then((rows) => rows.length)),
    read(Lead.countDocuments({ callAppointments: { $elemMatch: { status: 'scheduled', scheduledAt: { $lt: dhakaToday(now).end } } } })),
    superadmin ? read(jobsNeedingHelp(now)) : undefined,
    classes ? read(classNeeds(now)) : undefined,
  ]);
  return { waiting: { rolls, atRisk, callbacks, calls, jobs, classes: needs && {
    fees: needs.fees.rows.length, finished: needs.finished.length, finishedId: needs.finished[0]?.id || '',
    behind: needs.behind.count, behindId: needs.behind.id, moved: needs.moved } }, incomplete };
}
