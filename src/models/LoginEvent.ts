import { Schema, model, models, type Model, type Types } from 'mongoose';

/**
 * Roadmap #40 · one successful sign-in: when, on which browser (a short label, not the raw user agent), from
 * which device (a hash of a random cookie, not a fingerprint) and roughly where (the first three parts of an
 * IPv4 address only). Kept 180 days for the person's own "recent sign-ins" list and new-device alerts.
 */
export interface ILoginEvent { user: Types.ObjectId; at: Date; device: string; agent: string; ipPrefix: string }
const schema = new Schema<ILoginEvent>({
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  at: { type: Date, required: true },
  device: { type: String, required: true, maxlength: 64 },
  agent: { type: String, default: '', maxlength: 80 },
  ipPrefix: { type: String, default: '', maxlength: 40 },
});
schema.index({ user: 1, at: -1 });
schema.index({ at: 1 }, { expireAfterSeconds: 180 * 86400 });
export const LoginEvent = (models.LoginEvent as Model<ILoginEvent>) || model<ILoginEvent>('LoginEvent', schema);
