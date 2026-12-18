'use server';
import {getTranslations} from 'next-intl/server';
import bcrypt from 'bcryptjs';
import {connectDB} from '@/lib/db';
import {User} from '@/models/User';
import {audit} from '@/lib/admin/helpers';
import {checkRateLimit} from '@/lib/rate-limit';
import {sendMail} from '@/lib/mail';
import {recoveryEnabled,newResetToken,hashResetToken,resetUrl} from '@/lib/recovery';
import {requestResetSchema,completeResetSchema} from '@/schemas/recovery';
export type RecoveryState = {
  status: 'idle' | 'sent' | 'rate_limited' | 'success' | 'invalid' | 'error' | 'unavailable';
  email?: string;
  sentAt?: number;
};

/** Always gives the same response for unknown emails so account existence is never leaked. */
export async function requestPasswordReset(_: RecoveryState, form: FormData): Promise<RecoveryState> {
  if (!recoveryEnabled()) return { status: 'unavailable' };
  const v = requestResetSchema.safeParse(Object.fromEntries(form.entries()));
  if (!v.success) return { status: 'invalid' };
  try {
    await connectDB();
    if (
      !(await checkRateLimit('recovery-ip', 12)) ||
      !(await checkRateLimit(`recovery:${v.data.email}`, 3))
    ) {
      return { status: 'rate_limited', email: v.data.email };
    }
    const token = newResetToken();
    const link = resetUrl(v.data.locale, token);
    const user = await User.findOneAndUpdate(
      { email: v.data.email, active: true },
      { $set: { resetTokenHash: hashResetToken(token), resetExpiresAt: new Date(Date.now() + 30 * 60 * 1000) } },
      { new: true },
    )
      .select('email')
      .lean();
    if (user?.email) {
      const mail = await getTranslations({
        locale: v.data.locale === 'bn' ? 'bn' : 'en',
        namespace: 'recovery',
      });
      const subject = mail('mailSubject');
      const delivered = await sendMail(user.email, subject, mail('mailBody', { link }));
      if (!delivered) {
        await User.updateOne(
          { _id: user._id },
          { $unset: { resetTokenHash: 1, resetExpiresAt: 1 } },
        ).catch(() => {});
        return { status: 'error', email: v.data.email };
      }
    }
    return { status: 'sent', email: v.data.email, sentAt: Date.now() };
  } catch {
    console.error('Password recovery request unavailable.');
    return { status: 'error', email: v.data.email };
  }
}
export async function completePasswordReset(_:RecoveryState,form:FormData):Promise<RecoveryState>{if(!recoveryEnabled())return {status:'unavailable'};const v=completeResetSchema.safeParse(Object.fromEntries(form.entries()));if(!v.success)return {status:'invalid'};try{await connectDB();if(!await checkRateLimit('recovery-complete-ip',12))return {status:'invalid'};const passwordHash=await bcrypt.hash(v.data.password,12);const result=await User.findOneAndUpdate({resetTokenHash:hashResetToken(v.data.token),resetExpiresAt:{$gt:new Date()},active:true},{$set:{passwordHash,mustChangePassword:false},$unset:{resetTokenHash:1,resetExpiresAt:1},$inc:{sessionVersion:1}},{new:true}).select('_id').lean();if(result)await audit(String(result._id),'account.password_reset',String(result._id));return {status:result?'success':'invalid'};}catch{console.error('Password reset failed.');return {status:'error'};}}
