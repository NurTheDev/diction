import { Schema, model, models, type Model, type Types } from 'mongoose';

/** The mark a student set for themself in one subject. Put aside = `closedAt`, never deleted. */
export interface IStudentGoal { student: Types.ObjectId; subject: string; from: number; full: number; target: number; since: string; closedAt?: Date; createdAt: Date }
const schema = new Schema<IStudentGoal>({
  student: { type: Schema.Types.ObjectId, ref: 'CenterStudent', required: true },
  subject: { type: String, required: true, trim: true, maxlength: 120 },
  from: { type: Number, required: true, min: 0 },
  full: { type: Number, required: true, min: 1 },
  target: { type: Number, required: true, min: 1 },
  since: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  closedAt: Date,
}, { timestamps: true });
schema.index({ student: 1, closedAt: 1 });
export const StudentGoal = (models.StudentGoal as Model<IStudentGoal>) || model<IStudentGoal>('StudentGoal', schema);
