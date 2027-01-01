import type { roles } from '@/schemas/auth';

/** Where each role lands after sign-in. A role without a home does not compile. */
export const ROLE_HOME: Record<(typeof roles)[number], 'admin' | 'teacher' | 'dashboard' | 'parent'> = {
  superadmin: 'admin',
  admin: 'admin',
  staff: 'admin',
  content_editor: 'admin',
  exam_manager: 'admin',
  teacher: 'teacher',
  student: 'dashboard',
  parent: 'parent',
};
