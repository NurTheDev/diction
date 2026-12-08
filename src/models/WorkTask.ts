import mongoose, { Schema, model, models } from 'mongoose';

/** A reported completion is not a fee receipt, exam mark or verified call. Keep the work log separate. */
const workTaskSchema = new Schema({
  title: { type: String, required: true, trim: true, maxlength: 160 },
  instructions: { type: String, default: '', trim: true, maxlength: 1000 },
  kind: { type: String, enum: ['other','visitor','routine','marks','exam','fee'], default: 'other' },
  assignee: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  assignedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  dueDay: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ }, // Dhaka calendar day
  status: { type: String, enum: ['open','blocked','reported','verified'], default: 'open' },
  note: { type: String, default: '', trim: true, maxlength: 500 },
  reportedAt: { type: Date },
  verifiedAt: { type: Date },
  verifiedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  archivedAt: { type: Date },
  archivedBy: { type: Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });
workTaskSchema.index({ assignee: 1, archivedAt: 1, dueDay: 1 });
workTaskSchema.index({ archivedAt: 1, status: 1, dueDay: 1 });
export const WorkTask = (models.WorkTask as mongoose.Model<WorkTaskRecord>) || model<WorkTaskRecord>('WorkTask', workTaskSchema);

// Shape for typed queries without coupling the UI to Mongoose documents.
export interface WorkTaskRecord extends mongoose.Document {
  title: string; instructions: string; kind: 'other'|'visitor'|'routine'|'marks'|'exam'|'fee';
  assignee: mongoose.Types.ObjectId; assignedBy: mongoose.Types.ObjectId;
  dueDay: string; status: 'open'|'blocked'|'reported'|'verified'; note: string;
  reportedAt?: Date; verifiedAt?: Date; verifiedBy?: mongoose.Types.ObjectId;
  archivedAt?: Date; archivedBy?: mongoose.Types.ObjectId;
  createdAt: Date; updatedAt: Date;
}
