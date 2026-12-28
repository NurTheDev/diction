/** Where sealed files go: the owner's Google Drive when it is linked, else the Cloudinary account the site already has. */
import 'server-only';
import { connectDB } from '@/lib/db';
import { getCloudinary } from '@/lib/cloudinary';
import { openSecret } from '@/lib/totp';
import { CloudFile, CloudLink, type CloudKind, type ICloudFile, type StoreName } from '@/models/CloudFile';
import { DRIVE_URL } from './drive-script';
import { open, seal, sha256 } from './seal';

export interface Store { put(name: string, data: Buffer): Promise<string>; get(ref: string): Promise<Buffer>; remove(ref: string): Promise<void> }
/** Cloudinary's free plan takes raw files up to 10 MB; every file stays below this on both stores. */
export const MOST_BYTES = 9 * 1024 * 1024;
const WAIT = 25_000;
const secretOf = () => { const secret = process.env.NEXTAUTH_SECRET; if (!secret) throw Error('NEXTAUTH_SECRET is missing'); return secret; };

/** Only Google's own address may be called, except by the tests' stand-in on this machine. */
export const driveUrlAllowed = (url: string) => DRIVE_URL.test(url) || (process.env.CENTER_DATA_MODE === 'test' && /^http:\/\/127\.0\.0\.1:\d+\/exec$/.test(url));

export async function askDrive(url: string, token: string, ask: Record<string, unknown>): Promise<{ id?: string; data?: string; used?: number; limit?: number }> {
  if (!driveUrlAllowed(url)) throw Error('Drive address refused');
  const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ ...ask, token }), signal: AbortSignal.timeout(WAIT), cache: 'no-store' });
  // A script that is not shared with "Anyone" answers with Google's sign-in page.
  const answer = await response.json().catch(() => ({ ok: false, error: 'access' })) as { ok?: boolean; error?: string; id?: string; data?: string };
  if (!answer.ok) throw Error(`Drive: ${answer.error || response.status}`);
  return answer;
}
function driveStore(url: string, token: string): Store {
  return {
    put: async (name, data) => { const { id } = await askDrive(url, token, { action: 'put', name, data: data.toString('base64') }); if (!id) throw Error('Drive: no id'); return id; },
    get: async (ref) => Buffer.from((await askDrive(url, token, { action: 'get', id: ref })).data || '', 'base64'),
    remove: async (ref) => { await askDrive(url, token, { action: 'remove', id: ref }); },
  };
}

const cloudinaryReady = () => Boolean(process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET);
const RAW = { resource_type: 'raw', type: 'private' } as const;
const cloudinaryStore = (): Store => ({
  put: (name, data) => new Promise((resolve, reject) => {
    getCloudinary().uploader.upload_stream({ ...RAW, public_id: `diction-cloud/${name}`, overwrite: false }, (error, result) =>
      error || !result ? reject(Error(`Cloudinary: ${error?.message || 'no answer'}`)) : resolve(result.public_id)).end(data);
  }),
  get: async (ref) => {
    const url = getCloudinary().utils.private_download_url(ref, '', { ...RAW, expires_at: Math.floor(Date.now() / 1000) + 300 });
    const response = await fetch(url, { signal: AbortSignal.timeout(WAIT), cache: 'no-store' });
    if (!response.ok) throw Error(`Cloudinary: ${response.status}`);
    return Buffer.from(await response.arrayBuffer());
  },
  remove: async (ref) => { await getCloudinary().uploader.destroy(ref, { ...RAW, invalidate: true }); },
});

async function driveLink(): Promise<{ url: string; token: string } | null> {
  const link = await CloudLink.findOne({ key: 'drive', linkedAt: { $ne: null } }).lean();
  const token = link && openSecret(link.token, secretOf());
  return link && token ? { url: link.url, token } : null;
}
async function storeNamed(name: StoreName): Promise<Store> {
  if (name === 'cloudinary') return cloudinaryStore();
  const link = await driveLink();
  if (!link) throw Error('Google Drive is not linked');
  return driveStore(link.url, link.token);
}
/** The store new files go to, or null when the centre has none: then nothing is archived and nothing is deleted. */
export async function currentStore(): Promise<StoreName | null> {
  await connectDB();
  return await driveLink() ? 'drive' : cloudinaryReady() ? 'cloudinary' : null;
}

export type NewFile = { kind: CloudKind; group: string; name: string; source?: unknown; rows?: number; label?: ICloudFile['label'] };
/**
 * Seal, send, read back, compare. Only a file that came back whole is written down, so whoever deletes
 * something from the database afterwards may trust the record.
 */
export async function putFile(store: StoreName, file: NewFile, data: Buffer) {
  const { blob, key } = seal(data, secretOf()), to = await storeNamed(store);
  if (blob.length > MOST_BYTES) throw Error(`Cloud file ${file.group} is too large`);
  const ref = await to.put(`${file.name}-${Date.now().toString(36)}.dcb`, blob);
  try {
    if (!(await to.get(ref)).equals(blob)) throw Error('Cloud file came back changed');
    return await CloudFile.create({ ...file, source: file.source || null, store, ref, key, sha256: sha256(data), bytes: blob.length });
  } catch (error) { await to.remove(ref).catch(() => {}); throw error; }
}
export async function readFile(id: unknown): Promise<Buffer> {
  const file = await CloudFile.findById(id).select('+key').lean();
  if (!file) throw Error('Cloud file is unknown');
  // A database rebuilt from a downloaded copy has no keys; the file carries its own, wrapped with the secret.
  const data = open(await (await storeNamed(file.store)).get(file.ref), file.key ? { key: file.key } : { secret: secretOf() });
  if (sha256(data) !== file.sha256) throw Error('Cloud file is damaged');
  return data;
}
/** The file is gone or broken (somebody emptied the folder), as opposed to a cloud that does not answer now. */
export const isLost = (error: unknown) => /No item|not here|no such file|damaged|unable to authenticate|: 404/i.test(String((error as Error)?.message));
/** The cloud copy first: a record without a file is a lost file, a file without a record is only litter. */
export async function removeFile(id: unknown): Promise<void> {
  const file = await CloudFile.findById(id).lean();
  if (!file) return;
  await (await storeNamed(file.store)).remove(file.ref).catch((error) => { if (!isLost(error)) throw error; });
  await CloudFile.deleteOne({ _id: file._id });
}
