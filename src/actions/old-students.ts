'use server';
import mongoose from 'mongoose';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireAdminPage } from '@/lib/admin/guard';
import { audit } from '@/lib/admin/helpers';
import { removalWindow, studentPurgeAt } from '@/lib/center/student-purge';
import { returnStudent } from '@/lib/cloud/archive';
import { removeFile } from '@/lib/cloud/store';
import { CloudFile } from '@/models/CloudFile';

export type OldStudentState = { status: 'idle' | 'gone' | 'taken' | 'error' };
/** The page of a file that is gone cannot show anything, so the answer is read on the list. */
const leave = (form: FormData, what: 'back' | 'erased'): never => {
  for (const locale of ['bn', 'en']) revalidatePath(`/${locale}/admin/students`, 'layout');
  redirect(`/${form.get('locale') === 'en' ? 'en' : 'bn'}/admin/students/removed?old=${what}`);
};

export async function bringBackOldStudent(_: OldStudentState, form: FormData): Promise<OldStudentState> {
  const admin = await requireAdminPage(), id = String(form.get('id') || '');
  let status: Awaited<ReturnType<typeof returnStudent>>;
  try { status = await returnStudent(id, studentPurgeAt(new Date(), await removalWindow())); }
  catch (error) { console.error('Old student could not be read.', error); return { status: 'error' }; }
  if (status !== 'ok') return { status };
  await audit(admin.id, 'student.from_cloud', id);
  return leave(form, 'back');
}
/** The last copy of a student: only the owner may erase it. */
export async function eraseOldStudent(_: OldStudentState, form: FormData): Promise<OldStudentState> {
  const admin = await requireAdminPage(), id = String(form.get('id') || '');
  if (admin.role !== 'superadmin' || !mongoose.isValidObjectId(id) || !await CloudFile.exists({ _id: id, kind: 'student' })) return { status: 'error' };
  try { await removeFile(id); }
  catch (error) { console.error('Old student could not be erased.', error); return { status: 'error' }; }
  await audit(admin.id, 'student.cloud_erased', id);
  return leave(form, 'erased');
}
