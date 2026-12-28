'use server';
import { randomBytes } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { getAdmin } from '@/lib/admin/guard';
import { audit } from '@/lib/admin/helpers';
import { driveScript } from '@/lib/cloud/drive-script';
import { runCloudWork } from '@/lib/cloud/job';
import { askDrive, driveUrlAllowed } from '@/lib/cloud/store';
import { checkRateLimit } from '@/lib/rate-limit';
import { openSecret, sealSecret } from '@/lib/totp';
import { CloudLink } from '@/models/CloudFile';

const owner = async () => { const admin = await getAdmin(); return admin?.role === 'superadmin' && process.env.NEXTAUTH_SECRET ? { id: admin.id, secret: process.env.NEXTAUTH_SECRET } : null; };
const refresh = () => { for (const locale of ['bn', 'en']) revalidatePath(`/${locale}/admin/backup`); };

export type DriveState = { status: 'idle' | 'script' | 'ok' | 'url' | 'access' | 'token' | 'error'; script?: string };
/** Step 1: a script with a password of its own. A Drive that already works stays in use until the new one answers. */
export async function startDriveLink(): Promise<DriveState> {
  const who = await owner();
  if (!who || !await checkRateLimit(`drive-start:${who.id}`, 10)) return { status: 'error' };
  const token = randomBytes(24).toString('hex');
  await CloudLink.updateOne({ key: 'drive' }, { $set: { pending: sealSecret(token, who.secret) } }, { upsert: true });
  return { status: 'script', script: driveScript(token) };
}
/** Step 2: the script's address. It counts only after a small file went there and came back. */
export async function finishDriveLink(_: DriveState, form: FormData): Promise<DriveState> {
  const who = await owner();
  if (!who || !await checkRateLimit(`drive-finish:${who.id}`, 15)) return { status: 'error' };
  const url = String(form.get('url') || '').trim();
  if (!driveUrlAllowed(url)) return { status: 'url' };
  const link = await CloudLink.findOne({ key: 'drive' }).lean();
  const token = link?.pending ? openSecret(link.pending, who.secret) : null;
  if (!link || !token) return { status: 'error' };
  try {
    const data = randomBytes(64).toString('base64');
    const { id } = await askDrive(url, token, { action: 'put', name: 'diction-test', data });
    const back = await askDrive(url, token, { action: 'get', id });
    await askDrive(url, token, { action: 'remove', id });
    if (back.data !== data) return { status: 'error' };
  } catch (error) {
    const why = String((error as Error).message);
    return { status: /access|permission/.test(why) ? 'access' : why.includes('token') ? 'token' : 'error' };
  }
  await CloudLink.updateOne({ key: 'drive' }, { $set: { url, token: link.pending, pending: '', linkedAt: new Date() } });
  await audit(who.id, 'backup.drive_linked', 'drive');
  refresh();
  return { status: 'ok' };
}

/** One stretch of the full copy. The button asks again while the answer is `more`. */
export async function backupNow(): Promise<{ status: 'done' | 'more' | 'none' | 'error' }> {
  const who = await owner();
  if (!who || !await checkRateLimit(`backup-now:${who.id}`, 40)) return { status: 'error' };
  try {
    const { store, copy } = await runCloudWork({ deadline: Date.now() + 25_000, backup: true });
    if (!store) return { status: 'none' };
    if (!copy?.finished) return { status: 'more' };
    await audit(who.id, 'backup.cloud', store);
    refresh();
    return { status: 'done' };
  } catch (error) { console.error('Cloud copy failed.', error); return { status: 'error' }; }
}
