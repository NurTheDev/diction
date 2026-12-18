import 'server-only';
import mongoose from 'mongoose';
import webpush from 'web-push';
import { connectDB } from '@/lib/db';
import { PushLedger } from '@/models/PushLedger';
import { PushSubscription } from '@/models/PushSubscription';
import { pushGone, safePushPath } from './rules';

/** Push is free (browser vendors carry it) and off until the three VAPID settings exist. */
export function pushConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY && process.env.VAPID_SUBJECT);
}

export type PushMessage = { title: string; body: string; url: string; tag?: string };

/**
 * Send one notification to every active browser of these users, written in each browser's language.
 * Never throws: a failed push must not fail the save that caused it. A browser the push service calls
 * gone is switched off.
 */
export async function pushToUsers(userIds: string[], message: (locale: 'bn' | 'en') => Promise<PushMessage> | PushMessage): Promise<{ sent: number; failed: number }> {
  const ids = [...new Set(userIds)].filter((id) => mongoose.isValidObjectId(id));
  if (!pushConfigured() || !ids.length) return { sent: 0, failed: 0 };
  let sent = 0, failed = 0;
  try {
    webpush.setVapidDetails(process.env.VAPID_SUBJECT!, process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
    await connectDB();
    const subs = await PushSubscription.find({ user: { $in: ids }, active: true }).select('endpoint keys locale').limit(500).lean();
    const texts = new Map<string, PushMessage>();
    for (const sub of subs) {
      const locale = sub.locale === 'en' ? 'en' : 'bn';
      if (!texts.has(locale)) texts.set(locale, await message(locale));
      const text = texts.get(locale)!;
      try {
        await webpush.sendNotification({ endpoint: sub.endpoint, keys: sub.keys },
          JSON.stringify({ ...text, url: safePushPath(text.url) }), { TTL: 60 * 60 * 12, urgency: 'normal' });
        sent += 1;
        await PushSubscription.updateOne({ _id: sub._id }, { $set: { lastSentAt: new Date() } });
      } catch (error) {
        failed += 1;
        if (pushGone((error as { statusCode?: number }).statusCode))
          await PushSubscription.updateOne({ _id: sub._id }, { $set: { active: false } });
      }
    }
  } catch (error) {
    console.error('[push] send failed:', (error as Error).message);
  }
  return { sent, failed };
}

/** Claim a once-only automatic push (`weekly:2026-W51:<user>`). False = someone already sent it. */
export async function claimPush(key: string, user: string, kind: string): Promise<boolean> {
  await connectDB();
  try {
    await PushLedger.create({ key, user, kind });
    return true;
  } catch (error) {
    if ((error as { code?: number }).code === 11000) return false;
    throw error;
  }
}
