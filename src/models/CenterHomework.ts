import { Schema, model, models, type Types } from 'mongoose';
import { addRecycleFields } from './recycle';

/**
 * #13 · Homework a teacher sets for one class. `submitted` lists the students the teacher ticked as
 * having handed it in. Deleted through the Recycle Bin like every other record.
 */
export interface ICenterHomework {
  classGroup: Types.ObjectId; title: string; details: string; dueDate: string; link: string;
  createdBy: Types.ObjectId; createdByName: string; submitted: Types.ObjectId[];
}

const homeworkSchema = new Schema<ICenterHomework>({
  classGroup: { type: Schema.Types.ObjectId, ref: 'CenterClassGroup', required: true },
  title: { type: String, required: true, trim: true, maxlength: 120 },
  details: { type: String, trim: true, maxlength: 2000, default: '' },
  dueDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  link: { type: String, trim: true, maxlength: 500, default: '' },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  createdByName: { type: String, trim: true, maxlength: 120, default: '' },
  submitted: { type: [Schema.Types.ObjectId], default: [] },
}, { timestamps: true });
homeworkSchema.index({ classGroup: 1, dueDate: -1 });
addRecycleFields(homeworkSchema);

export const CenterHomework = models.CenterHomework || model<ICenterHomework>('CenterHomework', homeworkSchema);
