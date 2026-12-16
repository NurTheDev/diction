import 'server-only';
import { User } from '@/models/User';
import { hashBackupCode, openSecret, verifyTotp } from './totp';

/**
 * The second step of a sign-in whose password was right. A code counts once: the step is claimed with a
 * conditional update, so two sign-ins racing with the same code cannot both pass. A backup code is removed
 * as it is used.
 */
export async function checkSecondStep(userId: string, twoFactor: { secret?: string; lastStep?: number; backupHashes?: string[] }, code: string, now = new Date()): Promise<boolean> {
  const serverSecret = process.env.NEXTAUTH_SECRET;
  const secret = serverSecret && twoFactor.secret ? openSecret(twoFactor.secret, serverSecret) : null;
  if (secret) {
    const step = verifyTotp(secret, code, now, twoFactor.lastStep ?? -1);
    if (step !== null) {
      const claimed = await User.updateOne({ _id: userId, 'twoFactor.enabled': true, 'twoFactor.lastStep': { $lt: step } }, { $set: { 'twoFactor.lastStep': step } });
      return claimed.modifiedCount === 1;
    }
  }
  if (!/^[0-9a-f]{4}-?[0-9a-f]{4}$/i.test(code.trim())) return false;
  const used = await User.updateOne({ _id: userId, 'twoFactor.enabled': true, 'twoFactor.backupHashes': hashBackupCode(code) },
    { $pull: { 'twoFactor.backupHashes': hashBackupCode(code) } });
  return used.modifiedCount === 1;
}
