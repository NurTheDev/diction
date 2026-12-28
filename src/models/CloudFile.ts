import { Schema, model, models, type Model, type Types } from 'mongoose';

/**
 * One sealed file in the centre's cloud storage (Google Drive or Cloudinary), and how to open it again.
 *
 * `backup`  one part of a full copy of the database; `group` is the run's id
 * `file`    the bytes of one PDF or picture; `source` is its record, `group` the collection
 * `rows`    old rows taken out of the database; `group` is what and which year, for example `attendance-2024`
 * `student` everything about one student who left; `source` is the student's old id, `label` finds them
 */
export const CLOUD_KINDS = ['backup', 'file', 'rows', 'student'] as const;
export type CloudKind = (typeof CLOUD_KINDS)[number];
export type StoreName = 'drive' | 'cloudinary';
export interface ICloudFile {
  kind: CloudKind; group: string; source: Types.ObjectId | null; name: string;
  store: StoreName; ref: string; key: string; sha256: string; bytes: number; rows: number;
  /** `file` only: the database gave up its own copy, so this one is read. */
  only: boolean;
  label: { studentId?: string; name?: string; phone?: string; className?: string; leaveDate?: string } | null;
  createdAt: Date;
}
const text = (max: number) => ({ type: String, required: true, maxlength: max });
const schema = new Schema<ICloudFile>({
  kind: { type: String, enum: CLOUD_KINDS, required: true },
  group: text(80),
  source: { type: Schema.Types.ObjectId, default: null },
  name: text(200),
  store: { type: String, enum: ['drive', 'cloudinary'], required: true },
  ref: text(300),
  key: { ...text(100), select: false },
  sha256: text(64),
  bytes: { type: Number, required: true, min: 0 },
  rows: { type: Number, default: 0, min: 0 },
  only: { type: Boolean, default: false },
  label: { type: new Schema({ studentId: String, name: String, phone: String, className: String, leaveDate: String }, { _id: false }), default: null },
}, { timestamps: { createdAt: true, updatedAt: false } });
schema.index({ kind: 1, group: 1 });
schema.index({ kind: 1, source: 1, createdAt: -1 });
export const CloudFile = (models.CloudFile as Model<ICloudFile>) || model<ICloudFile>('CloudFile', schema);

/** One full copy. It may take several nights: `done` lists the collections already sent. */
export interface ICloudRun { startedAt: Date; finishedAt: Date | null; done: string[]; rows: number; bytes: number }
const runSchema = new Schema<ICloudRun>({
  startedAt: { type: Date, required: true },
  finishedAt: { type: Date, default: null },
  done: { type: [String], default: [] },
  rows: { type: Number, default: 0 },
  bytes: { type: Number, default: 0 },
});
runSchema.index({ startedAt: -1 });
export const CloudRun = (models.CloudRun as Model<ICloudRun>) || model<ICloudRun>('CloudRun', runSchema);

/** The owner's own Google Drive, reached through a small script they made there. Tokens are sealed; `pending` is a new script not tried yet. */
export interface ICloudLink { key: 'drive'; url: string; token: string; pending: string; linkedAt: Date | null }
const linkSchema = new Schema<ICloudLink>({
  key: { type: String, enum: ['drive'], required: true, unique: true },
  url: { type: String, default: '', maxlength: 300 },
  token: { type: String, default: '', maxlength: 300 },
  pending: { type: String, default: '', maxlength: 300 },
  linkedAt: { type: Date, default: null },
});
export const CloudLink = (models.CloudLink as Model<ICloudLink>) || model<ICloudLink>('CloudLink', linkSchema);
