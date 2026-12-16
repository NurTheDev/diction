import { Schema, model, models } from 'mongoose';
import { addRecycleFields } from './recycle';

/**
 * #34 · One former student on the public alumni wall. `consent` records that the student (or a
 * guardian) agreed to be shown; an entry cannot be published without it. Deleted via the Recycle Bin.
 */
export interface IAlumni {
  name: string; batchYear: number; nowAt: string; quote: string; photoUrl: string;
  consent: boolean; published: boolean; order: number;
}

const alumniSchema = new Schema<IAlumni>({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  batchYear: { type: Number, required: true, min: 1990, max: 2100 },
  nowAt: { type: String, trim: true, maxlength: 160, default: '' },
  quote: { type: String, trim: true, maxlength: 300, default: '' },
  photoUrl: { type: String, trim: true, maxlength: 1000, default: '' },
  consent: { type: Boolean, default: false },
  published: { type: Boolean, default: false },
  order: { type: Number, min: 0, max: 10000, default: 0 },
}, { timestamps: true });
alumniSchema.index({ published: 1, batchYear: -1, order: 1 });
addRecycleFields(alumniSchema);

export const Alumni = models.Alumni || model<IAlumni>('Alumni', alumniSchema);
