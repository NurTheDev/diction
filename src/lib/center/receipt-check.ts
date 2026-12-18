import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Roadmap #8 · a short check code printed on every receipt (no QR). It is a keyed hash of the cash
 * batch id, so nobody can make a valid code without the server's secret, and it never changes for the
 * same receipt (a reprint shows the same code). 8 letters/digits from an alphabet with no 0/O or 1/I.
 */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function receiptCheckCode(batchId: string, secret = process.env.NEXTAUTH_SECRET || ''): string {
  if (!secret) throw Error('NO_SECRET');
  const digest = createHmac('sha256', secret).update(`receipt-check:${batchId}`).digest();
  const chars = Array.from(digest.subarray(0, 8), (byte) => ALPHABET[byte % ALPHABET.length]).join('');
  return `${chars.slice(0, 4)}-${chars.slice(4)}`;
}

/** What a person types: any case, with or without spaces or the dash. */
export function cleanCheckCode(input: string): string {
  return String(input || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

export function checkCodeMatches(batchId: string, input: string, secret?: string): boolean {
  const want = Buffer.from(cleanCheckCode(receiptCheckCode(batchId, secret)));
  const got = Buffer.from(cleanCheckCode(input));
  return want.length === got.length && timingSafeEqual(want, got);
}
