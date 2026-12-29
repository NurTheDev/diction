'use server';
/** Between a family and the class: "cannot come" from the guardian, "taught today" from the teacher. Nothing here sends an SMS. */
import { revalidatePath } from 'next/cache';
import { getPortalUser } from '@/lib/portal-guard';
import { cancelLeave, tellLeave } from '@/lib/family/leave';
import { writeLesson } from '@/lib/lessons/data';
import { checkRateLimit } from '@/lib/rate-limit';

const refresh = (...pages: string[]) => { for (const lang of ['bn', 'en']) for (const page of pages) revalidatePath(`/${lang}/${page}`); };

export async function sendLeave(input: { student: string; from: string; to: string; reason: string; note: string }): Promise<boolean> {
  try {
    const user = await getPortalUser('parent');
    if (!user || !await checkRateLimit(`leave:${user.id}`, 20)) return false;
    const ok = await tellLeave(user.id, { student: String(input.student), from: String(input.from), to: String(input.to), reason: String(input.reason), note: String(input.note || '').trim() });
    if (ok) refresh('parent', 'teacher/attendance', 'teacher/today', 'admin/students/attendance');
    return ok;
  } catch (error) { console.error('LEAVE_FAILED', error instanceof Error ? error.name : ''); return false; }
}
export async function takeBackLeave(id: string): Promise<boolean> {
  try {
    const user = await getPortalUser('parent');
    const ok = !!user && await cancelLeave(user.id, String(id));
    if (ok) refresh('parent', 'teacher/attendance', 'teacher/today', 'admin/students/attendance');
    return ok;
  } catch (error) { console.error('LEAVE_CANCEL_FAILED', error instanceof Error ? error.name : ''); return false; }
}
export async function saveLesson(input: { classGroup: string; day: string; slot: string; subject: string; text: string }): Promise<boolean> {
  try {
    const user = await getPortalUser('teacher');
    const ok = !!user && await writeLesson({ id: user.id, name: String(user.name || '') }, { classGroup: String(input.classGroup), day: String(input.day), slot: String(input.slot || ''), subject: String(input.subject || ''), text: String(input.text || '') });
    if (ok) refresh('teacher/today', 'parent', 'dashboard', 'parent/lessons', 'dashboard/lessons');
    return ok;
  } catch (error) { console.error('LESSON_FAILED', error instanceof Error ? error.name : ''); return false; }
}
