import 'server-only';
import mongoose from 'mongoose';
import { Student } from '@/models/Academic';
import { NoticeRead } from '@/models/NoticeRead';
import { noticeReach } from './notice-reach';

/** First sight only: re-opening the page never moves `seenAt`. A failure here never hides the notices. */
export async function markNoticesSeen(userId: string, noticeIds: string[], now = new Date()): Promise<void> {
  if (!mongoose.isValidObjectId(userId) || !noticeIds.length) return;
  try {
    await NoticeRead.bulkWrite(noticeIds.map((notice) => ({
      updateOne: { filter: { notice, user: userId }, update: { $setOnInsert: { seenAt: now } }, upsert: true },
    })), { ordered: false });
  } catch (error) {
    if ((error as { code?: number }).code !== 11000) console.error('[notices] read receipt failed:', (error as Error).message);
  }
}

/** For the admin list: each notice's student and parent accounts in its batch, and how many have seen it. */
export async function noticeReachFor(notices: { id: string; batch: string }[]) {
  if (!notices.length) return new Map<string, { seen: number; audience: number }>();
  const batches = [...new Set(notices.map((n) => n.batch))];
  const [profiles, reads] = await Promise.all([
    Student.find({ batches: { $in: batches } }).select('user parent batches').limit(5000)
      .lean<{ user: unknown; parent?: unknown; batches: unknown[] }[]>(),
    NoticeRead.find({ notice: { $in: notices.map((n) => n.id) } }).select('notice user').limit(50000).lean(),
  ]);
  const audience = new Map<string, Set<string>>();
  for (const profile of profiles)
    for (const batch of profile.batches.map(String)) {
      const set = audience.get(batch) || new Set<string>();
      set.add(String(profile.user));
      if (profile.parent) set.add(String(profile.parent));
      audience.set(batch, set);
    }
  return noticeReach(notices, audience, reads.map((r) => ({ notice: String(r.notice), user: String(r.user) })));
}
