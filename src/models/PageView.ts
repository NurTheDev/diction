import { Schema, model, models } from 'mongoose';

/** #31 · one public path on one Dhaka day. No visitor data at all; kept ~13 months, then expired. */
const pageViewSchema = new Schema({
  day: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  path: { type: String, required: true, maxlength: 300 },
  count: { type: Number, default: 0, min: 0 },
  expiresAt: { type: Date, required: true },
});
pageViewSchema.index({ day: 1, path: 1 }, { unique: true });
pageViewSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const PageView = models.PageView || model('PageView', pageViewSchema);
