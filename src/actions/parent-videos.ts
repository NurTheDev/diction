'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getLocale } from 'next-intl/server';
import { requireArchiver } from '@/lib/admin/guard';
import { audit } from '@/lib/admin/helpers';
import { connectDB } from '@/lib/db';
import { ParentVideo } from '@/models/ParentVideo';
import { parentVideoSchema } from '@/schemas/parent-video';
import { idSchema } from '@/schemas/admin';

async function back(outcome: string): Promise<never> {
  for (const l of ['bn', 'en']) { revalidatePath(`/${l}/parent/videos`); revalidatePath(`/${l}/admin/parent-videos`); }
  redirect(`/${(await getLocale()) === 'en' ? 'en' : 'bn'}/admin/parent-videos?${outcome}`);
}

/** #52 · Add or edit a parent video. Staff and admins, as for portal notices. */
export async function saveParentVideo(form: FormData): Promise<void> {
  const staff = await requireArchiver();
  const parsed = parentVideoSchema.safeParse({ ...Object.fromEntries(form.entries()), published: form.get('published') === 'on' });
  if (!parsed.success) return back('error=invalid');
  await connectDB();
  if (form.get('id')) {
    const id = idSchema.safeParse(form.get('id'));
    if (!id.success) return back('error=invalid');
    await ParentVideo.updateOne({ _id: id.data }, { $set: parsed.data }, { runValidators: true });
    await audit(String(staff.id), 'parentVideo.update', id.data);
  } else {
    const made = await ParentVideo.create(parsed.data);
    await audit(String(staff.id), 'parentVideo.create', String(made._id));
  }
  return back('saved=1');
}

/** Hide or show without deleting. */
export async function toggleParentVideo(form: FormData): Promise<void> {
  const staff = await requireArchiver();
  const id = idSchema.safeParse(form.get('id'));
  if (!id.success) return back('error=invalid');
  await connectDB();
  await ParentVideo.updateOne({ _id: id.data }, { $set: { published: form.get('published') === '1' } });
  await audit(String(staff.id), 'parentVideo.toggle', id.data);
  return back('saved=1');
}
