import { Schema, model, models } from 'mongoose';
import { addRecycleFields } from './recycle';

/** #52 · A short video for parents (study habits, exam tips). A YouTube id only: nothing is uploaded. */
export interface IParentVideo { title: string; youtubeId: string; note: string; order: number; published: boolean }

const parentVideoSchema = new Schema<IParentVideo>({
  title: { type: String, required: true, trim: true, maxlength: 160 },
  youtubeId: { type: String, required: true, match: /^[\w-]{11}$/ },
  note: { type: String, trim: true, maxlength: 300, default: '' },
  order: { type: Number, min: 0, max: 10000, default: 0 },
  published: { type: Boolean, default: true },
}, { timestamps: true });
parentVideoSchema.index({ published: 1, order: 1 });
addRecycleFields(parentVideoSchema);

export const ParentVideo = models.ParentVideo || model<IParentVideo>('ParentVideo', parentVideoSchema);
