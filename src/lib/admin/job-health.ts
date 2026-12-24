import type { JobName } from '@/models/JobRun';

/** Pure: what the last run of a scheduled job means. No database, so the rules are tested alone. */
export type JobState = 'ok' | 'running' | 'failed' | 'stopped' | 'late' | 'never';
export type LastRun = { startedAt: Date; finishedAt: Date | null; ok: boolean | null } | null | undefined;

/** The platform may start a daily job up to an hour late, so a day's silence is judged after 26 hours. */
export const LATE_HOURS = 26;
/** A job may use 60 seconds; one still open after ten minutes was cut off. */
const OPEN_MINUTES = 10;

export function jobState(job: JobName, run: LastRun, now: Date): JobState {
  if (!run) return 'never';
  const age = now.getTime() - new Date(run.startedAt).getTime();
  // Month end runs only on the last days of a month, so its silence means nothing.
  if (job !== 'monthEnd' && age > LATE_HOURS * 3_600_000) return 'late';
  if (run.ok === null || !run.finishedAt) return age > OPEN_MINUTES * 60_000 ? 'stopped' : 'running';
  return run.ok ? 'ok' : 'failed';
}
/** `never` is a new installation, not a fault. */
export const needsHelp = (state: JobState) => state === 'failed' || state === 'stopped' || state === 'late';
