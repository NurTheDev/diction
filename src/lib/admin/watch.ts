import 'server-only';
import bn from '@/messages/bn.json';
import en from '@/messages/en.json';
import { connectDB } from '@/lib/db';
import { formatNumber } from '@/lib/admin/format';
import { pushConfigured, pushToUsers } from '@/lib/push/send';
import { User } from '@/models/User';
import { watchReason, type WatchEvent, type WatchReason } from './watch-rules';

const LINKS: Record<WatchReason, string> = {
  bigVoid: 'admin/audit', bigEdit: 'admin/audit', lateDelete: 'admin/recycle-bin', lateArchive: 'admin/recycle-bin', bigSms: 'admin/sms', cashShort: 'admin/reports/daily', cashOver: 'admin/reports/daily',
};

/**
 * Roadmap #41: tell every other active super admin, by free push, when an office action looks unusual.
 * Call it inside after(): it never throws and never sends SMS, so the action it watches is never slowed or failed.
 */
export async function watchAction(event: WatchEvent, actor: string): Promise<void> {
  const reason = watchReason(event);
  if (!reason || !pushConfigured()) return;
  try {
    await connectDB();
    const [who, owners] = await Promise.all([
      User.findById(actor).select('name').lean<{ name?: string } | null>(),
      User.find({ role: 'superadmin', active: true, _id: { $ne: actor } }).select('_id').limit(20).lean(),
    ]);
    if (!owners.length) return;
    const amount = event.kind === 'payment' ? (event.mode === 'void' ? event.amount : Math.abs(event.amount - (event.newAmount ?? event.amount)))
      : event.kind === 'cash' ? Math.abs(event.difference) : 0;
    const count = event.kind === 'sms' ? event.recipients : event.kind === 'delete' || event.kind === 'archive' ? event.count : 0;
    await pushToUsers(owners.map((o) => String(o._id)), (locale) => {
      const text = (locale === 'en' ? en : bn).watch;
      const values: Record<string, string> = { who: who?.name || '?', amount: formatNumber(amount, locale), count: formatNumber(count, locale) };
      return { title: text.title, body: text[reason].replace(/\{(\w+)\}/g, (whole, key) => values[key] ?? whole),
        url: `/${locale}/${LINKS[reason]}`, tag: `watch-${reason}` };
    });
  } catch (error) {
    console.error('[watch] alert failed:', (error as Error).message);
  }
}
