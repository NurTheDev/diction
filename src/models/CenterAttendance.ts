import { Schema, model, models, type Model, type Types } from 'mongoose';
import { ROLL_STATUSES, type RollStatus } from '@/lib/attendance/rules';

/**
 * One class's roll call for one day. A record is corrected, never deleted (like a progress report), so it
 * carries no Recycle Bin fields. `revision` makes two people saving the same roll at once a conflict, not
 * a silent overwrite.
 */
export interface ICenterAttendance {
  classGroup: Types.ObjectId; day: string;
  marks: { student: Types.ObjectId; status: RollStatus; call?: { outcome: 'called' | 'no_answer'; by: Types.ObjectId; at: Date } }[];
  recordedBy: Types.ObjectId; revision: number; createdAt: Date; updatedAt: Date;
}
const call = new Schema({
  outcome: { type: String, enum: ['called', 'no_answer'], required: true },
  by: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  at: { type: Date, required: true },
}, { _id: false });
const mark = new Schema({
  student: { type: Schema.Types.ObjectId, ref: 'CenterStudent', required: true },
  status: { type: String, enum: ROLL_STATUSES, required: true },
  call: { type: call, default: undefined },
}, { _id: false });
const schema = new Schema<ICenterAttendance>({
  classGroup: { type: Schema.Types.ObjectId, ref: 'CenterClassGroup', required: true },
  day: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  marks: { type: [mark], default: [], validate: (rows: unknown[]) => rows.length <= 500 },
  recordedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  revision: { type: Number, default: 0, min: 0 },
}, { timestamps: true });
schema.index({ classGroup: 1, day: 1 }, { unique: true });
schema.index({ 'marks.student': 1, day: 1 });
export const CenterAttendance = (models.CenterAttendance as Model<ICenterAttendance>) ||
  model<ICenterAttendance>('CenterAttendance', schema);
