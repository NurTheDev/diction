/**
 * Files leave the site locked. Each file has its own random key, kept in the database AND inside the file,
 * wrapped with NEXTAUTH_SECRET: a changed secret does not lose the archive, and a lost database can still be
 * rebuilt from the cloud with the secret alone. Layout: "DCB1" | wrapped key (60) | iv (12) | tag (16) | data.
 */
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from 'node:crypto';

const MAGIC = Buffer.from('DCB1');
const lock = (data: Buffer, key: Buffer) => {
  const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key, iv);
  const out = Buffer.concat([cipher.update(data), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), out]);
};
const unlock = (blob: Buffer, key: Buffer) => {
  const decipher = createDecipheriv('aes-256-gcm', key, blob.subarray(0, 12));
  decipher.setAuthTag(blob.subarray(12, 28));
  return Buffer.concat([decipher.update(blob.subarray(28)), decipher.final()]);
};
const wrapKey = (secret: string) => Buffer.from(hkdfSync('sha256', secret, 'diction', 'cloud-files', 32));

export const sha256 = (data: Buffer) => createHash('sha256').update(data).digest('hex');

export function seal(data: Buffer, secret: string): { blob: Buffer; key: string } {
  const key = randomBytes(32);
  return { blob: Buffer.concat([MAGIC, lock(key, wrapKey(secret)), lock(data, key)]), key: key.toString('base64') };
}

/** With the file's own key when the database still knows it, else with the server secret. Throws on a changed file. */
export function open(blob: Buffer, by: { key?: string; secret?: string }): Buffer {
  if (!blob.subarray(0, 4).equals(MAGIC)) throw Error('Not a Diction cloud file');
  const key = by.key ? Buffer.from(by.key, 'base64') : unlock(blob.subarray(4, 64), wrapKey(by.secret || ''));
  return unlock(blob.subarray(64), key);
}
