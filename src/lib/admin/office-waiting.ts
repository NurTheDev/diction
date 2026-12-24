import 'server-only';
import { atRiskStudents, missedRollWork } from '@/lib/attendance/follow-up';
import { parentCallbackQueue } from '@/lib/portal/parent-callback';
import { Lead } from '@/models/Lead';
import type { BriefingInput } from './briefing';
import { jobsNeedingHelp } from './job-runs';
import { dhakaToday } from './today';

type Waiting = Pick<BriefingInput, 'rolls' | 'atRisk' | 'callbacks' | 'calls' | 'jobs'>;
/** The "Do next" lines no other card reads. A failed read is left out and reported, never shown as zero. */
export async function officeWaiting(superadmin: boolean, now = new Date()): Promise<{ waiting: Waiting; incomplete: boolean }> {
  let incomplete = false;
  const read = <T>(work: Promise<T>) => work.catch(() => { incomplete = true; return undefined; });
  const [rolls, atRisk, callbacks, calls, jobs] = await Promise.all([
    read(missedRollWork(now)),
    read(atRiskStudents(now).then((rows) => rows.length)),
    read(parentCallbackQueue(now).then((rows) => rows.length)),
    read(Lead.countDocuments({ callAppointments: { $elemMatch: { status: 'scheduled', scheduledAt: { $lt: dhakaToday(now).end } } } })),
    superadmin ? read(jobsNeedingHelp(now)) : undefined,
  ]);
  return { waiting: { rolls, atRisk, callbacks, calls, jobs }, incomplete };
}
