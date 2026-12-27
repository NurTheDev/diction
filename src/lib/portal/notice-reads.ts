import 'server-only';
import mongoose from 'mongoose';
import { Student } from '@/models/Academic';
import { NoticeRead } from '@/models/NoticeRead';
import { familiesOf } from '@/lib/push/family';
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

/** For the admin list: each notice's student and parent accounts, and how many have seen it. */
export async function noticeReachFor(notices: { id: string; batch?: string; classGroup?: string; shift?: string }[]) {
  if (!notices.length) return new Map<string, { seen: number; audience: number }>();
  const batches = [...new Set(notices.flatMap((n) => n.batch || []))], classes = [...new Set(notices.flatMap((n) => n.classGroup || []))];
  const [families, profiles, reads] = await Promise.all([
    classes.length ? familiesOf({ classGroup: { $in: classes }, status: { $ne: 'removed' } }) : [],
    Student.find({ batches: { $in: batches } }).select('user parent batches').limit(5000)
      .lean<{ user: unknown; parent?: unknown; batches: unknown[] }[]>(),
    NoticeRead.find({ notice: { $in: notices.map((n) => n.id) } }).select('notice user').limit(50000).lean(),
  ]);
  const byBatch = new Map<string, Set<string>>();
  for (const profile of profiles)
    for (const batch of profile.batches.map(String)) {
      const set = byBatch.get(batch) || new Set<string>();
      set.add(String(profile.user));
      if (profile.parent) set.add(String(profile.parent));
      byBatch.set(batch, set);
    }
  const audience = new Map(notices.map((n) => [n.id, n.batch ? byBatch.get(n.batch) || new Set<string>()
    : new Set(families.filter((f) => f.classGroup === n.classGroup && (!n.shift || f.examShift === n.shift)).flatMap((f) => f.people.map((p) => p.id)))]));
  return noticeReach(notices, audience, reads.map((r) => ({ notice: String(r.notice), user: String(r.user) })));
}
