import 'server-only';
import type mongoose from 'mongoose';
import { formatDate, formatDigits, formatNumber } from '@/lib/admin/format';
import { loadMorningJobs } from '@/lib/admin/morning-jobs-data';
import type { PermissionOverrides } from '@/lib/admin/individual-permissions';
import { dhakaDay } from '@/lib/admin/today';
import { connectDB } from '@/lib/db';
import { oneShift } from '@/lib/classes/class-shared';
import { notSitting } from '@/lib/exams/subject-plan';
import bn from '@/messages/bn.json';
import en from '@/messages/en.json';
import { CenterHomework } from '@/models/CenterHomework';
import { CenterCashBatch, CenterExam, CenterPayment, CenterSettings } from '@/models/CenterRecords';
import { PushSubscription } from '@/models/PushSubscription';
import { User } from '@/models/User';
import { clip, familyUrl, fillText, pickName, pushText, sendAll, subscribedFamilies, type Locale, type Name, type PushJob } from './family';
import { pushConfigured } from './send';

/**
 * The free messages of the 07:05 job. Every one reads live records, goes only to people who switched
 * notifications on, is claimed in `PushLedger` so a second run repeats nothing, and never becomes an SMS.
 */
export type MorningPush = { ran: false } | { ran: true; sent: number; failed: number };
type Options = { now?: Date; deadline?: number };
const day = (now: Date, by: number) => dhakaDay(new Date(now.getTime() + by * 86_400_000));

/** Tomorrow's exams, to each student who sits them and their parents: one message with every exam in it. */
export async function runExamReminders({ now = new Date(), deadline }: Options = {}): Promise<MorningPush> {
  if (!pushConfigured()) return { ran: false };
  await connectDB();
  const date = day(now, 1);
  const exams = await CenterExam.find({ date }).select('name classGroups examShift excludedStudents.student').limit(200)
    .lean<{ _id: mongoose.Types.ObjectId; name: Name; classGroups: mongoose.Types.ObjectId[]; examShift?: string | null; excludedStudents?: { student: unknown }[] }[]>();
  if (!exams.length) return { ran: true, sent: 0, failed: 0 };
  const classIds = exams.flatMap((exam) => exam.classGroups);
  const [families, away] = await Promise.all([subscribedFamilies({ status: 'active', classGroup: { $in: classIds } }), notSitting(exams.map((exam) => exam._id), classIds)]);
  const jobs = families.flatMap((family): PushJob[] => {
    const mine = exams.filter((exam) => exam.classGroups.some((id) => String(id) === family.classGroup)
      && (!oneShift(exam.examShift) || exam.examShift === family.examShift)
      && !exam.excludedStudents?.some((row) => String(row.student) === family.id) && !away.get(String(exam._id))?.includes(family.id));
    if (!mine.length) return [];
    return family.people.map((person) => ({ user: person.id, kind: 'exam', key: `exam:${date}:${family.id}:${person.id}`, message: (locale) => {
      const text = pushText(locale);
      return { title: fillText(text.examTitle, { name: pickName(family.name, locale) }), body: clip(mine.map((exam) => pickName(exam.name, locale)).join(', ')),
        url: familyUrl(locale, person.role, 'exam-routine'), tag: `exam-${family.id}` };
    } }));
  });
  return { ran: true, ...(await sendAll(jobs, deadline)) };
}

/** Homework due tomorrow, to those the teacher has not ticked yet. Work given today was already announced. */
export async function runHomeworkReminders({ now = new Date(), deadline }: Options = {}): Promise<MorningPush> {
  if (!pushConfigured()) return { ran: false };
  await connectDB();
  const dueDate = day(now, 1);
  const homework = (await CenterHomework.find({ dueDate }).select('title classGroup submitted createdAt').limit(500)
    .lean<{ title: string; classGroup: unknown; submitted?: unknown[]; createdAt: Date }[]>()).filter((row) => dhakaDay(row.createdAt) < dhakaDay(now));
  if (!homework.length) return { ran: true, sent: 0, failed: 0 };
  const families = await subscribedFamilies({ status: 'active', classGroup: { $in: homework.map((row) => row.classGroup) } });
  const jobs = families.flatMap((family): PushJob[] => {
    const mine = homework.filter((row) => String(row.classGroup) === family.classGroup && !row.submitted?.some((id) => String(id) === family.id));
    if (!mine.length) return [];
    return family.people.map((person) => ({ user: person.id, kind: 'homework', key: `homework:${dueDate}:${family.id}:${person.id}`, message: (locale) => ({
      title: fillText(pushText(locale).homeworkDueTitle, { name: pickName(family.name, locale) }), body: clip(mine.map((row) => row.title).join(', ')),
      url: familyUrl(locale, person.role, 'homework'), tag: `homework-${family.id}` }) }));
  });
  return { ran: true, ...(await sendAll(jobs, deadline)) };
}

/**
 * "We received your fee", the morning after the desk recorded it. Waiting a night lets a mistyped receipt be
 * undone or corrected first: only lines still valid now are counted, and a voided receipt says nothing.
 */
export async function runFeeReceived({ now = new Date(), deadline }: Options = {}): Promise<MorningPush> {
  if (!pushConfigured()) return { ran: false };
  await connectDB();
  // Two days back, so a morning the platform skipped is caught up; an old receipt typed in late stays silent.
  const batches = await CenterCashBatch.find({ status: 'valid', createdAt: { $gte: new Date(now.getTime() - 2 * 86_400_000), $lt: now }, paidOn: { $gte: day(now, -7) } })
    .select('paymentIds receiptNo paidOn').limit(2000).lean<{ _id: unknown; paymentIds: unknown[]; receiptNo: string; paidOn: string }[]>();
  if (!batches.length) return { ran: true, sent: 0, failed: 0 };
  const lines = await CenterPayment.find({ _id: { $in: batches.flatMap((batch) => batch.paymentIds) }, status: 'valid' }).select('student amount discount')
    .lean<{ _id: unknown; student: unknown; amount: number; discount?: number }[]>();
  const line = new Map(lines.map((row) => [String(row._id), row]));
  const families = new Map((await subscribedFamilies({ _id: { $in: lines.map((row) => row.student) } })).map((family) => [family.id, family]));
  const jobs = batches.flatMap((batch): PushJob[] => {
    const paid = new Map<string, number>();
    for (const id of batch.paymentIds) {
      const row = line.get(String(id));
      if (row) paid.set(String(row.student), (paid.get(String(row.student)) || 0) + row.amount - (row.discount || 0));
    }
    return [...paid].flatMap(([student, amount]) => {
      const family = families.get(student);
      return amount > 0 && family ? family.people.map((person): PushJob => ({ user: person.id, kind: 'fee', key: `fee:${batch._id}:${student}:${person.id}`, message: (locale) => ({
        title: fillText(pushText(locale).feeTitle, { name: pickName(family.name, locale) }),
        body: fillText(pushText(locale).feeBody, { amount: formatNumber(amount, locale), receipt: formatDigits(batch.receiptNo, locale), date: formatDate(batch.paidOn, locale, locale) }),
        url: familyUrl(locale, person.role, 'fees'), tag: `fee-${batch._id}-${student}` }) })) : [];
    });
  });
  return { ran: true, ...(await sendAll(jobs, deadline)) };
}

/** Each teacher's and office person's own to-do list for today; nobody with an empty list is disturbed. */
export async function runStaffMorning({ now = new Date(), deadline = Infinity }: Options = {}): Promise<MorningPush> {
  if (!pushConfigured()) return { ran: false };
  await connectDB();
  const today = dhakaDay(now);
  const disabled = (await CenterSettings.findOne({ key: 'main' }).select('disabledRoles').lean<{ disabledRoles?: string[] } | null>())?.disabledRoles || [];
  const staff = await User.find({ _id: { $in: await PushSubscription.distinct('user', { active: true }) }, active: true, mustChangePassword: { $ne: true },
    role: { $in: ['superadmin', 'admin', 'staff', 'teacher', 'exam_manager', 'content_editor'].filter((role) => !disabled.includes(role)) } })
    .select('role featurePermissions').limit(200).lean<{ _id: unknown; role: string; featurePermissions?: PermissionOverrides }[]>();
  let sent = 0, failed = 0;
  for (const person of staff) {
    if (Date.now() >= deadline) break;
    const user = String(person._id);
    const items = await loadMorningJobs({ id: user, role: person.role, featurePermissions: person.featurePermissions }, now).then((list) => list.items, () => { failed += 1; return []; });
    if (!items.length) continue;
    const result = await sendAll([{ user, kind: 'work', key: `work:${today}:${user}`, message: (locale: Locale) => {
      const words = (locale === 'en' ? en : bn).morningJobs;
      return { title: words.pushTitle, body: clip(items.map((item) => fillText(words[item.key], { count: formatNumber(item.count, locale) })).join(' · '), 220),
        url: `/${locale}/${person.role === 'teacher' ? 'teacher' : 'admin'}`, tag: 'work' };
    } }], deadline);
    sent += result.sent; failed += result.failed;
  }
  return { ran: true, sent, failed };
}
