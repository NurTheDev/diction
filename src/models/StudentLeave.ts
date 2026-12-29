import { Schema, model, models, type Model, type Types } from 'mongoose';
import { LEAVE_REASONS, type LeaveReason } from '@/lib/family/leave-rules';

/**
 * A guardian said beforehand that a child will not come. The roll call shows it; the roll itself stays the record
 * of who came. Taken back = `cancelledAt`, never deleted.
 */
export interface IStudentLeave {
  student: Types.ObjectId; from: string; to: string; reason: LeaveReason; note: string;
  by: Types.ObjectId; cancelledAt?: Date; createdAt: Date;
}
const day = { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ } as const;
const schema = new Schema<IStudentLeave>({
  student: { type: Schema.Types.ObjectId, ref: 'CenterStudent', required: true },
  from: day, to: day,
  reason: { type: String, enum: LEAVE_REASONS, required: true },
  note: { type: String, default: '', trim: true, maxlength: 200 },
  by: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  cancelledAt: Date,
}, { timestamps: true });
schema.index({ student: 1, to: 1 });
export const StudentLeave = (models.StudentLeave as Model<IStudentLeave>) || model<IStudentLeave>('StudentLeave', schema);
