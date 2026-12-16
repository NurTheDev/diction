import { Schema, model, models, type Model, type Types } from 'mongoose';

/**
 * One browser that agreed to receive notifications for one signed-in user. Turning it off, signing in as
 * someone else on that browser, or the push service saying the browser is gone sets `active: false`; the row
 * is never deleted (it holds no personal data beyond the user link and the browser's own address).
 */
export interface IPushSubscription {
  user: Types.ObjectId; endpoint: string; keys: { p256dh: string; auth: string };
  locale: 'bn' | 'en'; active: boolean; lastSentAt?: Date; createdAt: Date; updatedAt: Date;
}
const schema = new Schema<IPushSubscription>({
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  endpoint: { type: String, required: true, maxlength: 1000 },
  keys: { p256dh: { type: String, required: true, maxlength: 200 }, auth: { type: String, required: true, maxlength: 200 } },
  locale: { type: String, enum: ['bn', 'en'], default: 'bn' },
  active: { type: Boolean, default: true },
  lastSentAt: Date,
}, { timestamps: true });
schema.index({ endpoint: 1 }, { unique: true });
schema.index({ user: 1, active: 1 });
export const PushSubscription = (models.PushSubscription as Model<IPushSubscription>) ||
  model<IPushSubscription>('PushSubscription', schema);
