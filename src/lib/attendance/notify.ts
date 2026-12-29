import 'server-only';
import bn from '@/messages/bn.json';
import en from '@/messages/en.json';
import { connectDB } from '@/lib/db';
import { normalizePhone } from '@/lib/center/phone';
import { dhakaDay } from '@/lib/admin/today';
import { leavesOn } from '@/lib/family/leave';
import { pushConfigured, pushToUsers } from '@/lib/push/send';
import { CenterClassGroup, CenterStudent } from '@/models/CenterRecords';
import { User } from '@/models/User';

/** Parent logins of one student: the guardian or alternate number, the same match the parent portal uses. */
export async function parentUserIds(student: { guardianPhone?: string; altPhone?: string }): Promise<string[]> {
  const phones = [student.guardianPhone, student.altPhone].map((p) => normalizePhone(String(p || ''))).filter((p): p is string => !!p);
  if (!phones.length) return [];
  // shortcut: matches parent phones stored as 01…, +8801… or 8801…; widen if accounts store other shapes.
  const variants = phones.flatMap((p) => [p, `+88${p}`, `88${p}`]);
  const parents = await User.find({ role: 'parent', active: true, phone: { $in: variants } }).select('_id').limit(20).lean();
  return parents.map((p) => String(p._id));
}

/**
 * Tell each newly-absent student's parents, by free web push only (never SMS: that costs money). A parent
 * is a parent login whose phone is the student's guardian or alternate number, the same match the parent
 * portal uses to show the child. Nobody subscribed, nobody told; failures are logged, never thrown.
 */
export async function notifyAbsences(studentIds: string[], classId: string): Promise<void> {
  if (!studentIds.length || !pushConfigured()) return;
  try {
    await connectDB();
    const [students, group] = await Promise.all([
      CenterStudent.find({ _id: { $in: studentIds }, status: 'active' }).select('name guardianPhone altPhone').limit(500)
        .lean<{ _id: unknown; name: { bn: string; en?: string }; guardianPhone?: string; altPhone?: string }[]>(),
      CenterClassGroup.findById(classId).select('name').lean<{ name: { bn: string; en?: string } } | null>(),
    ]);
    // Who told us beforehand is not told back.
    const told = await leavesOn(students.map((student) => student._id), dhakaDay());
    for (const student of students) {
      if (told.has(String(student._id))) continue;
      const parents = await parentUserIds(student);
      if (!parents.length) continue;
      await pushToUsers(parents, (locale) => {
        const text = (locale === 'en' ? en : bn).push;
        const fill = (template: string, values: Record<string, string>) => template.replace(/\{(\w+)\}/g, (whole, key) => values[key] ?? whole);
        const pick = (n?: { bn: string; en?: string } | null) => (locale === 'en' && n?.en) || n?.bn || '';
        return { title: fill(text.absentTitle, { name: pick(student.name) }), body: fill(text.absentBody, { className: pick(group?.name) }),
          url: `/${locale}/parent`, tag: `absent-${String(student._id)}` };
      });
    }
  } catch (error) {
    console.error('[attendance] absence alert failed:', (error as Error).message);
  }
}
