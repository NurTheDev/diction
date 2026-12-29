'use server';
import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/admin/guard';
import { audit } from '@/lib/admin/helpers';
import { addStarter } from '@/lib/content/starter';
import type { ActionState } from './admin';

/** The one press that fills an empty website, or the one that says "not wanted". Admin and super admin only. */
export async function answerStarter(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const admin = await requireAdmin(), skip = form.get('answer') === 'skip';
    if (!skip && form.get('answer') !== 'add') return { status: 'error' };
    const added = await addStarter(admin.id, skip);
    await audit(admin.id, skip ? 'starter.skip' : 'starter.add', Object.values(added).join('/'));
    for (const locale of ['bn', 'en']) for (const path of ['', '/blog', '/notices', '/practice-tests', '/lecture-sheets', '/admin', '/admin/content', '/admin/practice-tests', '/admin/public-sheets']) revalidatePath(`/${locale}${path}`);
    for (const page of ['blog', 'practice-tests', 'lecture-sheets']) revalidatePath(`/[locale]/${page}/[slug]`, 'page');
    revalidatePath('/sitemap.xml');
    return { status: 'ok' };
  } catch { return { status: 'error' }; }
}
