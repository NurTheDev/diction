import { Schema, model, models, type Model } from 'mongoose';

/**
 * Roadmap #11 · one end-of-day cash count: what the system says a person took today (expected), what
 * was in the drawer (counted), and the difference. A financial audit record: never edited or deleted;
 * a recount is a new row, and the newest row of the day is the one that stands.
 */
const cashCountSchema = new Schema(
  {
    day: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    operator: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    expected: { type: Number, required: true, min: 0, max: 1000000000, validate: Number.isSafeInteger },
    counted: { type: Number, required: true, min: 0, max: 1000000000, validate: Number.isSafeInteger },
    difference: { type: Number, required: true, validate: Number.isSafeInteger },
    receipts: { type: Number, default: 0, min: 0 },
    note: { type: String, default: '', trim: true, maxlength: 500 },
  },
  { timestamps: true },
);
cashCountSchema.index({ day: 1, operator: 1, createdAt: -1 });

export const CenterCashCount: Model<any> = models.CenterCashCount || model('CenterCashCount', cashCountSchema);
