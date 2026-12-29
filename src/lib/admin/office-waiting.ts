import 'server-only';
import { classNeeds } from '@/lib/classes/class-needs';
import { atRiskStudents, missedRollWork } from '@/lib/attendance/follow-up';
import { parentCallbackQueue } from '@/lib/portal/parent-callback';
import { oldNoticeFilter } from '@/lib/content/old-notices';
import { Editorial } from '@/models/Editorial';
import { FamilyVoice } from '@/models/FamilyVoice';
import type { BriefingInput } from './briefing';
import { jobsNeedingHelp } from './job-runs';

type Waiting = Pick<BriefingInput, 'rolls' | 'atRisk' | 'callbacks' | 'jobs' | 'classes' | 'voices' | 'oldNotices'>;
/** The "Do next" lines no other card reads. A failed read is left out and reported, never shown as zero. */
export async function officeWaiting(superadmin: boolean, classes: boolean, now = new Date()): Promise<{ waiting: Waiting; incomplete: boolean }> {
  let incomplete = false;
  const read = <T>(work: Promise<T>) => work.catch(() => { incomplete = true; return undefined; });
  const [rolls, atRisk, callbacks, jobs, needs, voices, oldNotices] = await Promise.all([
    read(missedRollWork(now)),
    read(atRiskStudents(now).then((rows) => rows.length)),
    read(parentCallbackQueue(now).then((rows) => rows.length)),
    superadmin ? read(jobsNeedingHelp(now)) : undefined,
    classes ? read(classNeeds(now)) : undefined,
    superadmin ? read(FamilyVoice.countDocuments({ done: false })) : undefined,
    read(Editorial.countDocuments(oldNoticeFilter(now))),
  ]);
  return { waiting: { rolls, atRisk, callbacks, jobs, voices, oldNotices, classes: needs && {
    fees: needs.fees.rows.length, finished: needs.finished.length, finishedId: needs.finished[0]?.id || '',
    behind: needs.behind.count, behindId: needs.behind.id, deciding: needs.deciding, moved: needs.moved } }, incomplete };
}
