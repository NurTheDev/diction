import 'server-only';
import type { FilterQuery } from 'mongoose';
import { normalizePhone } from '@/lib/center/phone';
import bn from '@/messages/bn.json';
import en from '@/messages/en.json';
import { CenterStudent } from '@/models/CenterRecords';
import { PushSubscription } from '@/models/PushSubscription';
import { User } from '@/models/User';
import { claimPush, pushToUsers, type PushMessage } from './send';

export type Name = { bn: string; en?: string };
export type Locale = 'bn' | 'en';
export type FamilyMember = { id: string; role: 'student' | 'parent' };
export type Family = { id: string; name: Name; classGroup: string; examShift: string; group: string; people: FamilyMember[] };

export const pushText = (locale: Locale) => (locale === 'en' ? en : bn).push;
export const pickName = (name: Name, locale: Locale) => (locale === 'en' && name.en) || name.bn;
export const fillText = (template: string, values: Record<string, string>) => template.replace(/\{(\w+)\}/g, (whole, key) => values[key] ?? whole);
export const clip = (text: string, max = 140) => { const clean = text.replace(/\s+/g, ' ').trim(); return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean; };

/**
 * The students a filter finds, each with their own login and their parents, keeping only people who have
 * switched notifications on for a phone. Same matching as the parent portal: the guardian or alternate
 * number. Reads the switched-on people first, so a centre where few families use it does little work.
 */
export const subscribedFamilies = async (filter: FilterQuery<unknown>) =>
  familiesOf(filter, { _id: { $in: await PushSubscription.distinct('user', { active: true }) } });

/** The same matching for every student and parent login, or for the ones `accounts` picks. */
export async function familiesOf(filter: FilterQuery<unknown>, accounts: FilterQuery<unknown> = {}): Promise<Family[]> {
  const users = await User.find({ ...accounts, role: { $in: ['student', 'parent'] }, active: true })
    .select('role phone centerStudent').lean<{ _id: unknown; role: 'student' | 'parent'; phone?: string; centerStudent?: unknown }[]>();
  if (!users.length) return [];
  const byPhone = new Map<string, string[]>(), byStudent = new Map<string, string[]>();
  const put = (map: Map<string, string[]>, key: string, id: string) => map.set(key, [...(map.get(key) || []), id]);
  for (const user of users) {
    const phone = user.role === 'parent' && normalizePhone(String(user.phone || ''));
    if (phone) put(byPhone, phone, String(user._id));
    if (user.role === 'student' && user.centerStudent) put(byStudent, String(user.centerStudent), String(user._id));
  }
  const students = await CenterStudent.find(filter).select('name classGroup examShift group guardianPhone altPhone').limit(5000)
    .lean<{ _id: unknown; name: Name; classGroup?: unknown; examShift?: string; group?: string; guardianPhone?: string; altPhone?: string }[]>();
  return students.flatMap((student) => {
    const parents = [student.guardianPhone, student.altPhone].flatMap((raw) => byPhone.get(normalizePhone(String(raw || '')) || '') || []);
    const people: FamilyMember[] = [
      ...(byStudent.get(String(student._id)) || []).map((id) => ({ id, role: 'student' as const })),
      ...[...new Set(parents)].map((id) => ({ id, role: 'parent' as const })),
    ];
    return people.length ? [{ id: String(student._id), name: student.name, classGroup: String(student.classGroup || ''), examShift: student.examShift || '', group: student.group || '', people }] : [];
  });
}

/** The portal page a member opens: students and parents have the same pages under their own home. */
export const familyUrl = (locale: Locale, role: FamilyMember['role'], page = '') => `/${locale}/${role === 'parent' ? 'parent' : 'dashboard'}${page ? `/${page}` : ''}`;

export type PushJob = { user: string; key?: string; kind: string; message: (locale: Locale) => PushMessage };

/** Send a list of messages, a few at a time. A `key` makes it once-only; one person's failure never stops the rest. */
export async function sendAll(jobs: PushJob[], deadline = Infinity): Promise<{ sent: number; failed: number }> {
  let sent = 0, failed = 0;
  const queue = [...jobs];
  await Promise.all(Array.from({ length: 8 }, async () => {
    for (let job = queue.shift(); job && Date.now() < deadline; job = queue.shift()) {
      try {
        if (job.key && !(await claimPush(job.key, job.user, job.kind))) continue;
        const result = await pushToUsers([job.user], job.message);
        sent += result.sent; failed += result.failed;
      } catch (error) {
        failed += 1;
        console.error(`[push] ${job.kind} failed for one person:`, (error as Error).message);
      }
    }
  }));
  return { sent, failed };
}
