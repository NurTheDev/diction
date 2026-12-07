import { Schema, model, models } from 'mongoose';
import { AREA_KEYS } from '@/lib/progress/rules';

const rating = { type: Number, min: 1, max: 5, default: null };
const assessment = new Schema({
  daysHeld: { type: Number, default: null, min: 0, max: 31 },
  daysAttended: { type: Number, default: null, min: 0, max: 31 },
  ratings: new Schema(Object.fromEntries(AREA_KEYS.map(key => [key, rating])), { _id: false }),
  strengths: { type: String, default: '', maxlength: 500 },
  improvements: { type: String, default: '', maxlength: 500 },
  targets: { type: String, default: '', maxlength: 500 },
  support: { type: String, default: '', maxlength: 500 },
  familyNote: { type: String, default: '', maxlength: 500 },
  writingFeedback: { type: String, default: '', maxlength: 500 },
  focusFeedback: { type: String, default: '', maxlength: 500 },
}, { _id: false });
/** A published copy is independent of the editable draft. Revisions survive activity-log retention. */
const snapshot = new Schema({
  assessment: { type: assessment, required: true },
  exams: [{ id: String, name: { bn: String, en: String }, percentage: { type: Number, default: null }, absent: Boolean }],
  className: { bn: String, en: String },
  asOf: { type: String, required: true },
  index: { value: { type: Number, default: null }, coverage: Number,
    components: { type: Map, of: Number, default: {} },
    weights: { type: Map, of: Number, default: {} } },
  by: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  at: { type: Date, required: true },
  reason: { type: String, default: '', maxlength: 500 },
}, { _id: false });
const schema = new Schema({
  student: { type: Schema.Types.ObjectId, ref: 'CenterStudent', required: true },
  classGroup: { type: Schema.Types.ObjectId, ref: 'CenterClassGroup', required: true },
  month: { type: String, required: true, match: /^\d{4}-(0[1-9]|1[0-2])$/ },
  revision: { type: Number, default: 0, min: 0 },
  draft: { type: assessment, required: true },
  draftBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  draftDirty: { type: Boolean, default: true },
  published: { type: snapshot, default: null },
  history: { type: [snapshot], default: [] },
}, { timestamps: true });
schema.index({ student: 1, month: 1 }, { unique: true });
schema.index({ classGroup: 1, month: 1 });
export const CenterProgress = models.CenterProgress || model('CenterProgress', schema);
