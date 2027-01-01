import mongoose, { Schema, model, models } from 'mongoose';
import { roles } from '@/schemas/auth';
import { addRecycleFields } from './recycle';
import { dropStale } from './stale';
import { individualFeatures, type PermissionOverrides } from '@/lib/admin/individual-permissions';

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
  /** A parent login: the children the office confirmed (src/lib/family/links.ts). */
  centerChildren?: mongoose.Types.ObjectId[];
  featurePermissions?: PermissionOverrides;
  /** An admin's own home page: the cards shown, in order (src/lib/admin/home-layout.ts). */
  homeLayout?: string[];
  /** Teachers: the weekly hours they cannot come. The routine maker never books them then. */
  offTimes?: { weekday: number; start: string; end: string }[];
  sessionVersion?: number;
  authMutationRevision?: number;
  resetTokenHash?: string;
  resetExpiresAt?: Date;
  /** Roadmap #39 · two-step sign-in. Secrets are sealed (src/lib/totp.ts); backup codes are stored as hashes. */
  twoFactor?: { enabled?: boolean; secret?: string; pending?: string; lastStep?: number; backupHashes?: string[] };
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
    centerChildren: { type: [{ type: Schema.Types.ObjectId, ref: 'CenterStudent' }], default: undefined },
    featurePermissions: Object.fromEntries(
      [...individualFeatures,'content','exams'].map(key=>[key,{type:String,enum:['inherit','none','read','write'],default:'inherit'}])
    ),
    sessionVersion: { type: Number, default: 0, min: 0 },
    authMutationRevision: { type: Number, default: 0, min: 0 },
    resetTokenHash: { type: String, select: false },
    resetExpiresAt: { type: Date, select: false },
    homeLayout: { type: [String], default: undefined },
    offTimes: { type: [{ _id: false, weekday: { type: Number, min: 0, max: 6 }, start: String, end: String }], default: undefined },
    twoFactor: {
      enabled: { type: Boolean, default: false },
      secret: { type: String, select: false },
      pending: { type: String, select: false },
      lastStep: { type: Number, default: -1 },
      backupHashes: { type: [String], select: false, default: undefined },
    },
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

userSchema.index({ centerChildren: 1 }, { sparse: true });

dropStale('User', userSchema);
export const User = (models.User as mongoose.Model<IUser>) || model<IUser>('User', userSchema);
