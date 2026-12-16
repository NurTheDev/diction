import { Schema, model, models, type Model, type Types } from 'mongoose';

/**
 * "This automatic push already went out": one row per (kind, period, user), claimed BEFORE sending, so a
 * job that runs twice, or two jobs at once, never send the same weekly summary or birthday wish twice.
 * Rows expire after 400 days; they hold no message text.
 */
export interface IPushLedger { key: string; user: Types.ObjectId; kind: string; createdAt: Date }
const schema = new Schema<IPushLedger>({
  key: { type: String, required: true, maxlength: 200 },
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  kind: { type: String, required: true, maxlength: 40 },
}, { timestamps: { createdAt: true, updatedAt: false } });
schema.index({ key: 1 }, { unique: true });
schema.index({ createdAt: 1 }, { expireAfterSeconds: 400 * 86400 });
export const PushLedger = (models.PushLedger as Model<IPushLedger>) || model<IPushLedger>('PushLedger', schema);
