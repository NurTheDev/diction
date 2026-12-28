import { Schema, model, models, type Model } from 'mongoose';

/**
 * One run of a scheduled job. Written when it starts (`ok: null`) and again when it ends, so a run the
 * platform cut off is visible too. Step names only, never message text or people. Kept for 90 days.
 */
export const JOB_NAMES = ['daily', 'smsFlush', 'monthEnd', 'cloud'] as const;
export type JobName = (typeof JOB_NAMES)[number];
export interface IJobRun { job: JobName; startedAt: Date; finishedAt: Date | null; ok: boolean | null; failed: string[] }
const schema = new Schema<IJobRun>({
  job: { type: String, enum: JOB_NAMES, required: true },
  startedAt: { type: Date, required: true },
  finishedAt: { type: Date, default: null },
  ok: { type: Boolean, default: null },
  failed: { type: [String], default: [] },
});
schema.index({ job: 1, startedAt: -1 });
schema.index({ startedAt: 1 }, { expireAfterSeconds: 90 * 86400 });
export const JobRun = (models.JobRun as Model<IJobRun>) || model<IJobRun>('JobRun', schema);
