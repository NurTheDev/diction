import 'server-only';
import type { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { pushConfigured, pushToUsers } from '@/lib/push/send';
import bn from '@/messages/bn.json';
import en from '@/messages/en.json';
import { JOB_NAMES, JobRun, type IJobRun, type JobName } from '@/models/JobRun';
import { PushSubscription } from '@/models/PushSubscription';
import { User } from '@/models/User';
import { jobState, needsHelp, type JobState } from './job-health';

export type JobRow = { job: JobName; state: JobState; at: Date | null; failed: string[] };

export async function jobRows(now = new Date()): Promise<JobRow[]> {
  await connectDB();
  return Promise.all(JOB_NAMES.map(async (job) => {
    const run = await JobRun.findOne({ job }).sort({ startedAt: -1 }).lean<IJobRun | null>();
    return { job, state: jobState(job, run, now), at: run?.startedAt || null, failed: run?.failed || [] };
  }));
}
export const jobsNeedingHelp = async (now = new Date()) => (await jobRows(now)).filter((row) => needsHelp(row.state)).length;

/** Tell the super admins by free push. A morning when nothing is wrong says nothing. */
async function alertOwners(job: JobName, state: JobState): Promise<void> {
  if (!pushConfigured()) return;
  const owners = await User.find({ role: 'superadmin', active: true }).select('_id').limit(20).lean();
  await pushToUsers(owners.map((owner) => String(owner._id)), (locale) => {
    const text = (locale === 'en' ? en : bn).center.autoWork;
    return { title: text.alertTitle, body: `${text.jobs[job]}: ${text.states[state]}`, url: `/${locale}/admin/backup`, tag: `job-${job}` };
  });
}

/**
 * Run a scheduled job and keep a record of it. The record is a witness, not a gate: if it cannot be
 * written the job still runs, and the job's own answer is returned untouched. A job also looks at the
 * others, so one that silently stopped is reported by one that still runs.
 */
export async function recordJob(job: JobName, work: () => Promise<NextResponse>): Promise<NextResponse> {
  const witness = async <T>(step: () => Promise<T>) => { try { return await step(); } catch (error) { console.error(`Job record (${job}) failed.`, error); return null; } };
  const run = await witness(async () => { await connectDB(); return JobRun.create({ job, startedAt: new Date() }); });
  const response = await work();
  await witness(async () => {
    const body = await response.clone().json() as { failed?: string[] | number; pushFailed?: string[]; error?: string };
    // The SMS job counts failed messages under `failed`; only step names belong in the record.
    const steps = [...(Array.isArray(body.failed) ? body.failed : []), ...(body.pushFailed || [])];
    const failed = steps.length ? steps : body.error ? [body.error] : [];
    const ok = response.status < 400 && !failed.length;
    if (run) await JobRun.updateOne({ _id: run._id }, { $set: { finishedAt: new Date(), ok, failed: failed.map(String).slice(0, 30) } });
    if (!ok) await alertOwners(job, 'failed');
    for (const other of await jobRows()) if (other.job !== job && (other.state === 'late' || other.state === 'stopped')) await alertOwners(other.job, other.state);
  });
  return response;
}

export type PhoneReach = { role: string; on: number; accounts: number };
/** How many accounts have free notifications switched on, by kind of person. */
export async function phoneReach(): Promise<{ configured: boolean; rows: PhoneReach[] }> {
  await connectDB();
  const users = await PushSubscription.distinct('user', { active: true });
  const groups: [string, string[]][] = [['parent', ['parent']], ['student', ['student']], ['teacher', ['teacher']], ['office', ['superadmin', 'admin', 'staff', 'exam_manager', 'content_editor']]];
  const rows = await Promise.all(groups.map(async ([role, roles]) => {
    const [accounts, on] = await Promise.all([User.countDocuments({ role: { $in: roles }, active: true }), User.countDocuments({ _id: { $in: users }, role: { $in: roles }, active: true })]);
    return { role, on, accounts };
  }));
  return { configured: pushConfigured(), rows };
}
