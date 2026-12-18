'use server';
import { getCurrentUser } from '@/lib/current-user';
import { checkRateLimit } from '@/lib/rate-limit';
import { parseSubscription } from '@/lib/push/rules';
import { pushConfigured } from '@/lib/push/send';
import { PushSubscription } from '@/models/PushSubscription';

export type PushResult = { ok: boolean };

/** This browser agrees to notifications for the signed-in user. A browser moves with whoever signs in on it. */
export async function savePushSubscription(input: unknown, locale: string): Promise<PushResult> {
  const sub = parseSubscription(input);
  if (!sub || !pushConfigured()) return { ok: false };
  const user = await getCurrentUser();
  if (!user || !(await checkRateLimit(`push-subscribe:${user.id}`, 20))) return { ok: false };
  await PushSubscription.updateOne({ endpoint: sub.endpoint },
    { $set: { user: user.id, keys: sub.keys, locale: locale === 'en' ? 'en' : 'bn', active: true } }, { upsert: true });
  return { ok: true };
}

/** Turn this browser off. Only its own user can, and only by the browser's address. */
export async function removePushSubscription(endpoint: unknown): Promise<PushResult> {
  if (typeof endpoint !== 'string' || endpoint.length > 1000) return { ok: false };
  const user = await getCurrentUser();
  if (!user) return { ok: false };
  await PushSubscription.updateOne({ endpoint, user: user.id }, { $set: { active: false } });
  return { ok: true };
}
