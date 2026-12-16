import { Schema, model, models } from 'mongoose';

/** #47 · How many AI helper drafts were made on one Dhaka day: the daily cap's counter. Kept 40 days. */
export interface IAiDailyUse { day: string; count: number; expiresAt: Date }

const aiDailyUseSchema = new Schema<IAiDailyUse>({
  day: { type: String, required: true, unique: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  count: { type: Number, min: 0, default: 0 },
  expiresAt: { type: Date, required: true },
});
aiDailyUseSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const AiDailyUse = models.AiDailyUse || model<IAiDailyUse>('AiDailyUse', aiDailyUseSchema);
