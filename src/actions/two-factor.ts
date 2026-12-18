'use server';
import { revalidatePath } from 'next/cache';
import { audit } from '@/lib/admin/helpers';
import { getCurrentUser } from '@/lib/current-user';
import { checkRateLimit } from '@/lib/rate-limit';
import { checkSecondStep } from '@/lib/two-factor';
import { hashBackupCode, newBackupCodes, newTotpSecret, openSecret, otpauthUrl, sealSecret, verifyTotp } from '@/lib/totp';
import { twoFactorRoles } from '@/schemas/auth';
import { User } from '@/models/User';

export type TwoFactorState = { status: 'idle' | 'setup' | 'enabled' | 'disabled' | 'wrong' | 'error'; secret?: string; url?: string; backupCodes?: string[] };

async function officeUser() {
  const user = await getCurrentUser();
  const serverSecret = process.env.NEXTAUTH_SECRET;
  if (!user || !serverSecret || !(twoFactorRoles as readonly string[]).includes(user.role)) return null;
  return { user, serverSecret };
}

/** Step 1: a new secret, kept as `pending` until a code from the app proves it was copied correctly. */
export async function startTwoFactor(): Promise<TwoFactorState> {
  const who = await officeUser();
  if (!who) return { status: 'error' };
  const account = await User.findById(who.user.id).select('email phone loginId twoFactor.enabled').lean();
  if (!account || account.twoFactor?.enabled) return { status: 'error' };
  const secret = newTotpSecret();
  await User.updateOne({ _id: who.user.id }, { $set: { 'twoFactor.pending': sealSecret(secret, who.serverSecret) } });
  return { status: 'setup', secret, url: otpauthUrl(secret, account.email || account.phone || account.loginId || who.user.name) };
}

/** Step 2: the first code turns it on and returns eight backup codes, shown this once. */
export async function confirmTwoFactor(_: TwoFactorState, form: FormData): Promise<TwoFactorState> {
  const who = await officeUser();
  if (!who || !(await checkRateLimit(`2fa-confirm:${who.user.id}`, 8))) return { status: 'error' };
  const account = await User.findById(who.user.id).select('+twoFactor.pending twoFactor.enabled').lean();
  const secret = account?.twoFactor?.pending ? openSecret(account.twoFactor.pending, who.serverSecret) : null;
  if (!secret || account?.twoFactor?.enabled) return { status: 'error' };
  const step = verifyTotp(secret, String(form.get('code') || ''), new Date());
  if (step === null) return { status: 'wrong', secret, url: String(form.get('url') || '') };
  const backupCodes = newBackupCodes();
  const done = await User.updateOne({ _id: who.user.id, 'twoFactor.enabled': { $ne: true } }, {
    $set: { 'twoFactor.enabled': true, 'twoFactor.secret': account!.twoFactor!.pending, 'twoFactor.lastStep': step, 'twoFactor.backupHashes': backupCodes.map(hashBackupCode) },
    $unset: { 'twoFactor.pending': '' },
  });
  if (!done.modifiedCount) return { status: 'error' };
  await audit(who.user.id, 'account.two_factor_on', who.user.id);
  revalidatePath('/[locale]/account/security', 'page');
  return { status: 'enabled', backupCodes };
}

/** Turning it off needs a current code (or a backup code), so a borrowed signed-in browser cannot do it. */
export async function disableTwoFactor(_: TwoFactorState, form: FormData): Promise<TwoFactorState> {
  const who = await officeUser();
  if (!who || !(await checkRateLimit(`2fa-off:${who.user.id}`, 8))) return { status: 'error' };
  const account = await User.findById(who.user.id).select('+twoFactor.secret +twoFactor.backupHashes twoFactor.enabled twoFactor.lastStep').lean();
  if (!account?.twoFactor?.enabled) return { status: 'error' };
  if (!(await checkSecondStep(who.user.id, account.twoFactor, String(form.get('code') || '')))) return { status: 'wrong' };
  await User.updateOne({ _id: who.user.id }, { $set: { 'twoFactor.enabled': false, 'twoFactor.lastStep': -1 }, $unset: { 'twoFactor.secret': '', 'twoFactor.pending': '', 'twoFactor.backupHashes': '' } });
  await audit(who.user.id, 'account.two_factor_off', who.user.id);
  revalidatePath('/[locale]/account/security', 'page');
  return { status: 'disabled' };
}
