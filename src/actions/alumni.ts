'use server';
import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/admin/guard';
import { audit } from '@/lib/admin/helpers';
import { connectDB } from '@/lib/db';
import { Alumni } from '@/models/Alumni';
import { alumniSchema } from '@/schemas/alumni';
import { idSchema } from '@/schemas/admin';
import type { ActionState } from './admin';

function refresh() { for (const l of ['bn', 'en']) { revalidatePath(`/${l}/alumni`); revalidatePath(`/${l}/admin/alumni`); } }

/** #34 · Add or edit an alumni entry. Admins only, as for achievements. */
export async function saveAlumni(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const admin = await requireAdmin();
    const parsed = alumniSchema.safeParse({ ...Object.fromEntries(form.entries()), consent: form.get('consent') === 'on', published: form.get('published') === 'on' });
    if (!parsed.success) return { status: 'error', reason: 'invalid' };
    await connectDB();
    if (form.has('id')) {
      const id = idSchema.safeParse(form.get('id'));
      if (!id.success) return { status: 'error' };
      const result = await Alumni.updateOne({ _id: id.data }, { $set: parsed.data }, { runValidators: true });
      if (!result.matchedCount) return { status: 'error' };
      await audit(String(admin.id), 'alumni.update', id.data);
    } else {
      const made = await Alumni.create(parsed.data);
      await audit(String(admin.id), 'alumni.create', String(made._id));
    }
    refresh();
    return { status: 'ok' };
  } catch { return { status: 'error' }; }
}
