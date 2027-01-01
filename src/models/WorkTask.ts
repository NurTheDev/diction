import mongoose, { Schema, model, models } from 'mongoose';

/** A task is an accountability record, never a substitute for a receipt, marks grid or call log. */
const stepSchema = new Schema({
  label: { type: String, required: true, trim: true, maxlength: 120 },
  doneAt: { type: Date },
}, { _id: true });
const workTaskSchema = new Schema({
  title: { type: String, required: true, trim: true, maxlength: 160 },
  instructions: { type: String, default: '', trim: true, maxlength: 1000 },
  kind: { type: String, enum: ['other','visitor','routine','marks','exam','fee'], default: 'other' },
  priority: { type: String, enum: ['normal','high','urgent'], default: 'normal' },
  steps: { type: [stepSchema], default: [] },
  requiresEvidence: { type: Boolean, default: false },
  evidence: { type: String, default: '', trim: true, maxlength: 300 },
  recordId: { type: Schema.Types.ObjectId },
  recordKey: { type: String, default: '', trim: true, maxlength: 120 },
  recordTarget: { type: String, default: '', maxlength: 40 },
  recordDay: { type: String, default: '', maxlength: 10 },
  recordShift: { type: String, default: '', maxlength: 100 },
  recordMatch: { type: String, enum: ['performed','saved'] },
  linkedAt: { type: Date },
  linkedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  verificationNote: { type: String, default: '', trim: true, maxlength: 500 },
  reviewNote: { type: String, default: '', trim: true, maxlength: 500 },
  assignee: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  assignedAt: { type: Date, default: Date.now },
  assignedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  dueDay: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ }, // Dhaka calendar day
  status: { type: String, enum: ['open','in_progress','blocked','reported','verified'], default: 'open' },
  /** The newest copy of a repeating task carries the repeat (src/lib/work-task-repeat.ts). */
  repeat: { type: String, enum: ['','daily','weekly','monthly'], default: '' },
  /** Monthly: the date it was first set for, so the 31st comes back after a short month. */
  repeatDate: { type: Number, min: 1, max: 31 },
  repeatOf: { type: Schema.Types.ObjectId },
  note: { type: String, default: '', trim: true, maxlength: 500 },
  startedAt: { type: Date },
  reportedAt: { type: Date },
  verifiedAt: { type: Date },
  verifiedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  archivedAt: { type: Date },
  archivedBy: { type: Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });
workTaskSchema.index({ assignee: 1, archivedAt: 1, dueDay: 1 });
workTaskSchema.index({ archivedAt: 1, status: 1, dueDay: 1 });
workTaskSchema.index({ repeatOf: 1 }, { unique: true, partialFilterExpression: { repeatOf: { $type: 'objectId' } } });
export const WorkTask = (models.WorkTask as mongoose.Model<WorkTaskRecord>) || model<WorkTaskRecord>('WorkTask', workTaskSchema);

export interface WorkTaskRecord extends mongoose.Document {
  title: string; instructions: string; kind: 'other'|'visitor'|'routine'|'marks'|'exam'|'fee';
  priority: 'normal'|'high'|'urgent';
  steps: { _id: mongoose.Types.ObjectId; label: string; doneAt?: Date }[];
  requiresEvidence: boolean; evidence: string; reviewNote: string; verificationNote: string;
  recordId?: mongoose.Types.ObjectId; recordKey: string; recordTarget: string; recordDay: string; recordShift: string;
  recordMatch?: 'performed'|'saved'; linkedAt?: Date; linkedBy?: mongoose.Types.ObjectId;
  assignee: mongoose.Types.ObjectId; assignedBy: mongoose.Types.ObjectId; assignedAt?: Date;
  dueDay: string; status: 'open'|'in_progress'|'blocked'|'reported'|'verified'; note: string;
  startedAt?: Date; reportedAt?: Date; verifiedAt?: Date; verifiedBy?: mongoose.Types.ObjectId;
  archivedAt?: Date; archivedBy?: mongoose.Types.ObjectId;
  repeat?: ''|'daily'|'weekly'|'monthly'; repeatDate?: number; repeatOf?: mongoose.Types.ObjectId;
  createdAt: Date; updatedAt: Date;
}
