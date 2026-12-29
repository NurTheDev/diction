'use server';
/**
 * #13 · Homework writes. Teachers only, and only for the classes they take (the list exams use):
 * a teacher can never post to, tick, or remove another class's homework.
 */
import mongoose from 'mongoose';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { after } from 'next/server';
import { getLocale } from 'next-intl/server';
import { getPortalUser } from '@/lib/portal-guard';
import { connectDB } from '@/lib/db';
import { teacherClassGroups } from '@/lib/exams/exam-scope';
import { notifyHomework } from '@/lib/push/portal';
import { softDelete } from '@/lib/admin/recycle';
import { CenterHomework } from '@/models/CenterHomework';
import { CenterActivityLog, CenterStudent } from '@/models/CenterRecords';
import { homeworkIdSchema, homeworkSchema } from '@/schemas/homework';

async function back(path: string, outcome: string): Promise<never> {
  const locale = (await getLocale()) === 'en' ? 'en' : 'bn';
  for (const l of ['bn', 'en']) { revalidatePath(`/${l}/teacher/homework`); revalidatePath(`/${l}/dashboard/homework`); revalidatePath(`/${l}/parent/homework`); }
  redirect(`/${locale}${path}${path.includes('?') ? '&' : '?'}${outcome}`);
}

async function teacher() {
  const user = await getPortalUser('teacher');
  if (!user) redirect('/login');
  await connectDB();
  return { id: String(user.id), name: String(user.name || ''), classes: await teacherClassGroups(String(user.id)) };
}

export async function addHomework(form: FormData): Promise<void> {
  const me = await teacher();
  const parsed = homeworkSchema.safeParse(Object.fromEntries(form));
  // Sent from "Today's classes", the teacher stays in that class.
  const page = form.get('from') === 'today' ? `/teacher/today${parsed.success ? `?class=${parsed.data.classGroup}` : ''}` : '/teacher/homework';
  if (!parsed.success || !me.classes.includes(parsed.data.classGroup)) return back(page, 'error=invalid');
  const row = await CenterHomework.create({ ...parsed.data, createdBy: me.id, createdByName: me.name.slice(0, 120) });
  await CenterActivityLog.create({ actor: me.id, action: 'homework.add', target: row._id, after: { ...parsed.data } });
  after(() => notifyHomework(String(row._id)));
  return back(page, 'saved=1');
}

/** Save who handed it in: the ticked boxes replace the list, filtered to that class's own students. */
export async function saveSubmissions(form: FormData): Promise<void> {
  const me = await teacher();
  const id = homeworkIdSchema.safeParse({ id: form.get('id') });
  if (!id.success) return back('/teacher/homework', 'error=invalid');
  const doc = await CenterHomework.findById(id.data.id).select('classGroup').lean<{ classGroup: unknown } | null>();
  if (!doc || !me.classes.includes(String(doc.classGroup))) return back('/teacher/homework', 'error=invalid');
  const ticked = form.getAll('done').map(String).filter((v) => mongoose.isValidObjectId(v));
  const valid = ticked.length
    ? (await CenterStudent.find({ _id: { $in: ticked }, classGroup: doc.classGroup }).select('_id').lean<{ _id: unknown }[]>()).map((s) => s._id)
    : [];
  await CenterHomework.updateOne({ _id: id.data.id }, { $set: { submitted: valid } });
  return back(`/teacher/homework/${id.data.id}`, 'saved=1');
}

/** Remove goes to the Recycle Bin (restorable by the office for 30 days), never a hard delete. */
export async function removeHomework(form: FormData): Promise<void> {
  const me = await teacher();
  const id = homeworkIdSchema.safeParse({ id: form.get('id') });
  if (!id.success) return back('/teacher/homework', 'error=invalid');
  const doc = await CenterHomework.findById(id.data.id).select('classGroup').lean<{ classGroup: unknown } | null>();
  if (!doc || !me.classes.includes(String(doc.classGroup))) return back('/teacher/homework', 'error=invalid');
  await softDelete('homework', id.data.id, me.id, new Date(), (await getLocale()) === 'en' ? 'en' : 'bn');
  return back('/teacher/homework', 'removed=1');
}
