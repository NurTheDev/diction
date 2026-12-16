'use server';
/**
 * #21 · Meeting writes. Teachers open and remove their own slots; parents book and cancel only for
 * their own linked children, only with those children's class teachers.
 */
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getLocale } from 'next-intl/server';
import { getPortalUser } from '@/lib/portal-guard';
import { connectDB } from '@/lib/db';
import { softDelete } from '@/lib/admin/recycle';
import { portalResultStudents } from '@/lib/exams/student-results';
import { bookMeeting, cancelMeeting } from '@/lib/meetings/data';
import { CenterMeeting } from '@/models/CenterMeeting';
import { meetingBookSchema, meetingIdSchema, meetingSlotSchema } from '@/schemas/meeting';

async function back(path: string, outcome: string): Promise<never> {
  const locale = (await getLocale()) === 'en' ? 'en' : 'bn';
  for (const l of ['bn', 'en']) { revalidatePath(`/${l}/teacher/meetings`); revalidatePath(`/${l}/parent/meetings`); }
  redirect(`/${locale}${path}?${outcome}`);
}

async function teacher() {
  const user = await getPortalUser('teacher');
  if (!user) redirect('/login');
  await connectDB();
  return { id: String(user.id), name: String(user.name || '') };
}

export async function addMeetingSlot(form: FormData): Promise<void> {
  const me = await teacher();
  const parsed = meetingSlotSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success || parsed.data.startAt.getTime() <= Date.now()) return back('/teacher/meetings', 'error=invalid');
  await CenterMeeting.create({ ...parsed.data, teacher: me.id, teacherName: me.name.slice(0, 120) });
  return back('/teacher/meetings', 'saved=1');
}

/** Removal goes to the Recycle Bin, and only for the teacher's own slot. */
export async function removeMeetingSlot(form: FormData): Promise<void> {
  const me = await teacher();
  const id = meetingIdSchema.safeParse({ id: form.get('id') });
  if (!id.success) return back('/teacher/meetings', 'error=invalid');
  const doc = await CenterMeeting.findById(id.data.id).select('teacher').lean<{ teacher: unknown } | null>();
  if (!doc || String(doc.teacher) !== me.id) return back('/teacher/meetings', 'error=invalid');
  await softDelete('meeting', id.data.id, me.id, new Date(), (await getLocale()) === 'en' ? 'en' : 'bn');
  return back('/teacher/meetings', 'removed=1');
}

async function parent() {
  const user = await getPortalUser('parent');
  if (!user) redirect('/login');
  const children = await portalResultStudents({ id: String(user.id), role: String(user.role) });
  return { id: String(user.id), children: children.map((c) => c.id) };
}

export async function bookMeetingSlot(form: FormData): Promise<void> {
  const me = await parent();
  const parsed = meetingBookSchema.safeParse({ id: form.get('id'), student: form.get('student') });
  if (!parsed.success) return back('/parent/meetings', 'error=invalid');
  const outcome = await bookMeeting(me.id, me.children, parsed.data.id, parsed.data.student, (await getLocale()) === 'en' ? 'en' : 'bn');
  return back('/parent/meetings', outcome === 'booked' ? 'saved=1' : `error=${outcome}`);
}

export async function cancelMeetingSlot(form: FormData): Promise<void> {
  const me = await parent();
  const id = meetingIdSchema.safeParse({ id: form.get('id') });
  if (!id.success || !(await cancelMeeting(me.id, id.data.id))) return back('/parent/meetings', 'error=invalid');
  return back('/parent/meetings', 'cancelled=1');
}
