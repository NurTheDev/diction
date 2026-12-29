import { Schema, model, models, type Model, type Types } from 'mongoose';
import { VOICE_KINDS, type VoiceKind } from '@/lib/family/voice-kinds';

/** A suggestion or complaint of a guardian, for the owner alone. Without a name nothing here says who wrote it. Closed, never deleted. */
export interface IFamilyVoice {
  kind: VoiceKind; text: string; by?: Types.ObjectId; name: string; phone: string;
  reply: string; repliedAt?: Date; done: boolean; createdAt: Date; updatedAt: Date;
}
const schema = new Schema<IFamilyVoice>({
  kind: { type: String, enum: VOICE_KINDS, required: true },
  text: { type: String, required: true, trim: true, minlength: 5, maxlength: 1500 },
  by: { type: Schema.Types.ObjectId, ref: 'User' },
  name: { type: String, default: '', maxlength: 120 },
  phone: { type: String, default: '', maxlength: 20 },
  reply: { type: String, default: '', trim: true, maxlength: 1000 },
  repliedAt: Date,
  done: { type: Boolean, default: false },
}, { timestamps: true });
schema.index({ done: 1, createdAt: -1 });
schema.index({ by: 1, createdAt: -1 }, { sparse: true });
export const FamilyVoice = (models.FamilyVoice as Model<IFamilyVoice>) || model<IFamilyVoice>('FamilyVoice', schema);
