'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getLocale } from 'next-intl/server';
import { getPortalUser } from '@/lib/portal-guard';
import { connectDB } from '@/lib/db';
import { softDelete } from '@/lib/admin/recycle';
import { CenterVoiceNote } from '@/models/CenterVoiceNote';
import { idSchema } from '@/schemas/admin';

/** #48 · A teacher removes their own note: Recycle Bin (the audio is destroyed only when it is purged). */
export async function removeVoiceNote(form: FormData): Promise<void> {
  const user = await getPortalUser('teacher');
  if (!user) redirect('/login');
  const locale = (await getLocale()) === 'en' ? 'en' : 'bn';
  const id = idSchema.safeParse(form.get('id'));
  await connectDB();
  const doc = id.success ? await CenterVoiceNote.findById(id.data).select('teacher').lean<{ teacher: unknown } | null>() : null;
  if (!id.success || !doc || String(doc.teacher) !== String(user.id)) redirect(`/${locale}/teacher/voice-notes?error=invalid`);
  await softDelete('voiceNote', id.data, String(user.id), new Date(), locale);
  for (const l of ['bn', 'en']) { revalidatePath(`/${l}/teacher/voice-notes`); revalidatePath(`/${l}/parent/voice-notes`); }
  redirect(`/${locale}/teacher/voice-notes?removed=1`);
}
