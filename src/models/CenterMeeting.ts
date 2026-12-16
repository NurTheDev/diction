import { Schema, model, models, type Types } from 'mongoose';
import { addRecycleFields } from './recycle';

/**
 * #21 · A parent–teacher meeting slot. A teacher opens it; one parent books it for one child.
 * `bookedBy: null` means free. Booking is one atomic update on that null, so two parents can never
 * hold the same slot. Removed through the Recycle Bin.
 */
export interface ICenterMeeting {
  teacher: Types.ObjectId; teacherName: string; startAt: Date; minutes: number; place: string;
  bookedBy: Types.ObjectId | null; student: Types.ObjectId | null; studentName: string; bookedAt: Date | null;
}

const meetingSchema = new Schema<ICenterMeeting>({
  teacher: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  teacherName: { type: String, trim: true, maxlength: 120, default: '' },
  startAt: { type: Date, required: true },
  minutes: { type: Number, min: 5, max: 120, default: 15 },
  place: { type: String, trim: true, maxlength: 200, default: '' },
  bookedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  student: { type: Schema.Types.ObjectId, ref: 'CenterStudent', default: null },
  studentName: { type: String, trim: true, maxlength: 120, default: '' },
  bookedAt: { type: Date, default: null },
}, { timestamps: true });
meetingSchema.index({ teacher: 1, startAt: 1 });
addRecycleFields(meetingSchema);

export const CenterMeeting = models.CenterMeeting || model<ICenterMeeting>('CenterMeeting', meetingSchema);
