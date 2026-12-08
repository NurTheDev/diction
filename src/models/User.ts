import mongoose, { Schema, model, models } from 'mongoose';
import { roles } from '@/schemas/auth';
import { addRecycleFields } from './recycle';
import type { PermissionOverrides } from '@/lib/admin/individual-permissions';

export interface IUser {
  name: string;
  email?: string;
  phone?: string;
  /** Lowercase fallback sign-in id (e.g. a student's DC-XXXXXXXX code) when no email/phone is usable. */
  loginId?: string;
  passwordHash: string;
  role: typeof roles[number];
  active: boolean;
  /** True after an admin-issued temporary password: portals refuse entry until a new password is set. */
  mustChangePassword?: boolean;
  /** Direct link to the centre student record this student login belongs to. */
  centerStudent?: mongoose.Types.ObjectId;
  featurePermissions?: PermissionOverrides;
  sessionVersion?: number;
  authMutationRevision?: number;
  resetTokenHash?: string;
  resetExpiresAt?: Date;
}

const userSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, trim: true, lowercase: true },
    phone: { type: String, trim: true },
    loginId: { type: String, trim: true, lowercase: true, maxlength: 60 },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: roles, default: 'student' },
    active: { type: Boolean, default: true },
    mustChangePassword: { type: Boolean, default: false },
    centerStudent: { type: Schema.Types.ObjectId, ref: 'CenterStudent' },
    featurePermissions: {
      content: {type: String, enum: ['inherit','none','read','write'], default: 'inherit'},
      exams: {type: String, enum: ['inherit','none','read','write'], default: 'inherit'},
    },
    sessionVersion: { type: Number, default: 0, min: 0 },
    authMutationRevision: { type: Number, default: 0, min: 0 },
    resetTokenHash: { type: String, select: false },
    resetExpiresAt: { type: Date, select: false },
  },
  { timestamps: true },
);
addRecycleFields(userSchema);
userSchema.index({ email: 1 }, { unique: true, partialFilterExpression: { email: { $type: 'string' } } });
userSchema.index({ resetTokenHash: 1 }, { sparse: true });
userSchema.index({ phone: 1 }, { unique: true, partialFilterExpression: { phone: { $type: 'string' } } });
userSchema.index(
  { loginId: 1 },
  { unique: true, partialFilterExpression: { loginId: { $type: 'string' } } },
);
userSchema.index(
  { centerStudent: 1 },
  { unique: true, partialFilterExpression: { centerStudent: { $type: 'objectId' } } },
);

export const User = (models.User as mongoose.Model<IUser>) || model<IUser>('User', userSchema);
