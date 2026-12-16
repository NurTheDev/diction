import { Schema, model, models, type Model, type Types } from 'mongoose';

/**
 * Roadmap #20 · "this person has opened their notices page while this notice was on it". One row per
 * (notice, user), first sight only. Not a user record: never edited or deleted by anyone, so it carries no
 * Recycle Bin fields; it goes when the notice's own retention removes the notice's reads.
 */
export interface INoticeRead { notice: Types.ObjectId; user: Types.ObjectId; seenAt: Date }
const schema = new Schema<INoticeRead>({
  notice: { type: Schema.Types.ObjectId, ref: 'PortalNotice', required: true },
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  seenAt: { type: Date, required: true },
});
schema.index({ notice: 1, user: 1 }, { unique: true });
export const NoticeRead = (models.NoticeRead as Model<INoticeRead>) || model<INoticeRead>('NoticeRead', schema);
