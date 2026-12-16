import { Schema, model, models, type Types } from 'mongoose';
import { addRecycleFields } from './recycle';

/**
 * #48 · A teacher's short voice note (≤60 s) about one student, for that student's parents. The audio
 * lives on Cloudinary (resource type `video`, as Cloudinary files audio); the purge job destroys it.
 */
export interface ICenterVoiceNote {
  student: Types.ObjectId; classGroup: Types.ObjectId; teacher: Types.ObjectId; teacherName: string;
  url: string; publicId: string; seconds: number; bytes: number;
}

const voiceNoteSchema = new Schema<ICenterVoiceNote>({
  student: { type: Schema.Types.ObjectId, ref: 'CenterStudent', required: true },
  classGroup: { type: Schema.Types.ObjectId, ref: 'CenterClassGroup', required: true },
  teacher: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  teacherName: { type: String, trim: true, maxlength: 120, default: '' },
  url: { type: String, required: true, maxlength: 500, match: /^https:\/\/res\.cloudinary\.com\// },
  publicId: { type: String, required: true, maxlength: 200 },
  seconds: { type: Number, min: 0, max: 62, required: true },
  bytes: { type: Number, min: 0, max: 2 * 1024 * 1024, required: true },
}, { timestamps: true });
voiceNoteSchema.index({ student: 1, createdAt: -1 });
voiceNoteSchema.index({ teacher: 1, createdAt: -1 });
addRecycleFields(voiceNoteSchema);

export const CenterVoiceNote = models.CenterVoiceNote || model<ICenterVoiceNote>('CenterVoiceNote', voiceNoteSchema);
