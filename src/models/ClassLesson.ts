import { Schema, model, models, type Model, type Types } from 'mongoose';

/** What a teacher taught in one class period, in a line or two, for the families of that class. Corrected, never deleted. */
export interface IClassLesson {
  classGroup: Types.ObjectId; day: string; /** The start of the period, or the subject when the class has no routine. */ slot: string;
  subject: { bn: string; en: string }; /** Shift keys and the department it was for; empty means everybody. */ shifts: string[]; group: string;
  text: string; teacher: Types.ObjectId; teacherName: string; createdAt: Date; updatedAt: Date;
}
const schema = new Schema<IClassLesson>({
  classGroup: { type: Schema.Types.ObjectId, ref: 'CenterClassGroup', required: true },
  day: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  slot: { type: String, required: true, maxlength: 80 },
  subject: { bn: { type: String, required: true, trim: true, maxlength: 80 }, en: { type: String, default: '', trim: true, maxlength: 80 } },
  shifts: { type: [String], default: [] },
  group: { type: String, default: '', maxlength: 40 },
  text: { type: String, required: true, trim: true, maxlength: 500 },
  teacher: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  teacherName: { type: String, default: '', trim: true, maxlength: 120 },
}, { timestamps: true });
schema.index({ classGroup: 1, day: -1, teacher: 1, slot: 1 }, { unique: true });
export const ClassLesson = (models.ClassLesson as Model<IClassLesson>) || model<IClassLesson>('ClassLesson', schema);
