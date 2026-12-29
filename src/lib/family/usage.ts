import 'server-only';
import { normalizePhone } from '@/lib/center/phone';
import { pushConfigured } from '@/lib/push/send';
import { CenterStudent } from '@/models/CenterRecords';
import { LoginEvent } from '@/models/LoginEvent';
import { PushSubscription } from '@/models/PushSubscription';
import { User } from '@/models/User';
import type { UsageState } from './usage-states';

export type FamilyUsage = { phone: string; /** One of the children, whose guardian this is. */ student: string; guardian: string; children: { name: string; classGroup: string }[]; state: UsageState; lastSeen: Date | null };
type Name = { bn: string; en?: string };

/** How each guardian of an active student uses the site. Two children of one number are one family. Sign-ins are kept 180 days. */
export async function familyUsage(locale: string): Promise<{ families: FamilyUsage[]; withoutPhone: number }> {
  const students = await CenterStudent.find({ status: { $in: ['active', 'on_hold'] } }).select('name classGroup guardianName guardianPhone').sort({ 'name.bn': 1, _id: 1 }).limit(5000)
    .lean<{ _id: unknown; name: Name; classGroup?: unknown; guardianName?: string; guardianPhone?: string }[]>();
  const families = new Map<string, FamilyUsage>();
  let withoutPhone = 0;
  for (const student of students) {
    const phone = normalizePhone(student.guardianPhone || '');
    if (!phone) { withoutPhone++; continue; }
    const family = families.get(phone) || { phone, student: String(student._id), guardian: (student.guardianName || '').trim(), children: [], state: 'none' as const, lastSeen: null };
    family.children.push({ name: (locale === 'en' && student.name.en) || student.name.bn, classGroup: String(student.classGroup || '') });
    families.set(phone, family);
  }
  const phones = [...families.keys()];
  // shortcut: parent phones stored as 01…, +8801… or 8801…, like the absence alert reads them.
  const users = phones.length ? await User.find({ role: 'parent', active: true, phone: { $in: phones.flatMap((phone) => [phone, `+88${phone}`, `88${phone}`]) } }).select('phone mustChangePassword').lean<{ _id: unknown; phone?: string; mustChangePassword?: boolean }[]>() : [];
  const ids = users.map((user) => user._id);
  const [seen, reached] = await Promise.all([
    LoginEvent.aggregate<{ _id: unknown; at: Date }>([{ $match: { user: { $in: ids } } }, { $group: { _id: '$user', at: { $max: '$at' } } }]),
    PushSubscription.distinct('user', { user: { $in: ids }, active: true }),
  ]);
  const last = new Map(seen.map((row) => [String(row._id), row.at])), push = new Set(reached.map(String)), counts = pushConfigured();
  for (const user of users) {
    const family = families.get(normalizePhone(user.phone || '') || '');
    if (!family) continue;
    const at = last.get(String(user._id));
    family.lastSeen = at || null;
    // Who chose a password of their own has been here, also before sign-ins were recorded.
    family.state = !at && user.mustChangePassword ? 'never' : counts && !push.has(String(user._id)) ? 'noPush' : 'using';
  }
  return { families: [...families.values()], withoutPhone };
}
