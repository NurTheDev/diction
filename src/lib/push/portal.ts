import 'server-only';
import mongoose from 'mongoose';
import { formatDate, formatTime } from '@/lib/admin/format';
import { connectDB } from '@/lib/db';
import bn from '@/messages/bn.json';
import en from '@/messages/en.json';
import { Student } from '@/models/Academic';
import { CenterHomework } from '@/models/CenterHomework';
import { PortalNotice } from '@/models/PortalNotice';
import { User } from '@/models/User';
import { clip, familyUrl, fillText, pickName, pushText, sendAll, subscribedFamilies, type FamilyMember, type Locale, type Name } from './family';
import { pushConfigured, pushToUsers } from './send';

/** Free pushes for something a person just did in the app. All run inside `after()`, never throw, never an SMS. */
async function quietly(what: string, work: () => Promise<unknown>): Promise<void> {
  if (!pushConfigured()) return;
  try { await connectDB(); await work(); } catch (error) { console.error(`[push] ${what} failed:`, (error as Error).message); }
}

const classReaders = async (notice: { classGroup?: unknown; shift?: string }): Promise<FamilyMember[]> => {
  const families = await subscribedFamilies({ status: 'active', classGroup: notice.classGroup, ...(notice.shift ? { examShift: notice.shift } : {}) });
  return [...new Map(families.flatMap((family) => family.people).map((person) => [person.id, person])).values()];
};
/** Notices from before they were sent to a class. */
const batchReaders = async (batch: unknown): Promise<FamilyMember[]> => {
  const profiles = await Student.find({ batches: batch }).select('user parent').limit(5000).lean<{ user: unknown; parent?: unknown }[]>();
  const ids = [...new Set(profiles.flatMap((row) => [row.user, row.parent]).filter(Boolean).map(String))];
  const users = await User.find({ _id: { $in: ids }, active: true, role: { $in: ['student', 'parent'] } }).select('role').lean<{ _id: unknown; role: FamilyMember['role'] }[]>();
  return users.map((user) => ({ id: String(user._id), role: user.role }));
};

/** A published portal notice reaches the student and parent accounts that can read it. Hiding and publishing it again repeats nothing. */
export const notifyNotice = (id: string) => quietly('notice', async () => {
  const notice = await PortalNotice.findOne({ _id: id, published: true }).select('batch classGroup shift title body').lean<{ batch?: unknown; classGroup?: unknown; shift?: string; title: Name; body: Name } | null>();
  if (!notice) return;
  const people = notice.classGroup ? await classReaders(notice) : await batchReaders(notice.batch);
  await sendAll(people.map((person) => ({ user: person.id, kind: 'notice', key: `notice:${id}:${person.id}`, message: (locale: Locale) => ({
    title: clip(pickName(notice.title, locale), 80), body: clip(pickName(notice.body, locale)), url: familyUrl(locale, person.role, 'notices'), tag: `notice-${id}` }) })));
});

/** New homework, to the class's students and their parents. */
export const notifyHomework = (id: string) => quietly('homework', async () => {
  const row = await CenterHomework.findById(id).select('title classGroup dueDate').lean<{ title: string; classGroup: unknown; dueDate: string } | null>();
  if (!row) return;
  const families = await subscribedFamilies({ status: 'active', classGroup: row.classGroup });
  await sendAll(families.flatMap((family) => family.people.map((person) => ({ user: person.id, kind: 'homework', key: `homework-new:${id}:${family.id}:${person.id}`, message: (locale: Locale) => ({
    title: fillText(pushText(locale).homeworkTitle, { name: pickName(family.name, locale) }),
    body: fillText(pushText(locale).homeworkBody, { title: clip(row.title, 100), date: formatDate(row.dueDate, locale, locale) }),
    url: familyUrl(locale, person.role, 'homework'), tag: `homework-new-${id}` }) }))));
});

export type MeetingNews = { to: unknown; what: 'booked' | 'cancelled' | 'removed'; student: string; startAt: Date };
/** Teacher: a parent booked or gave up a time. Parent: the teacher took their booked time away. */
export const notifyMeeting = ({ to, what, student, startAt }: MeetingNews) => quietly('meeting', async () => {
  if (!mongoose.isValidObjectId(to)) return;
  await pushToUsers([String(to)], (locale) => {
    const text = (locale === 'en' ? en : bn).push.meeting;
    const when = `${formatDate(startAt, locale, locale)} · ${formatTime(startAt, locale, locale)}`;
    return { title: text[what], body: `${student} · ${when}`, url: `/${locale}/${what === 'removed' ? 'parent' : 'teacher'}/meetings`, tag: `meeting-${what}` };
  });
});
