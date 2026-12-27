import 'server-only';
import {getAdmin} from '@/lib/admin/guard';
import {getPortalUser} from '@/lib/portal-guard';
import type {PostReader} from './class-posts';

/** Who may send a notice or a PDF: the office, or a teacher. Which classes is `postTarget`. */
export async function requirePostWriter(): Promise<PostReader> {
  const user = await getAdmin() || await getPortalUser('teacher');
  if (!user) throw new Error('UNAUTHORIZED');
  return {id: String(user.id), role: user.role};
}
