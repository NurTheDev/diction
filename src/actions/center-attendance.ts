'use server';
import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { notifyAbsences } from '@/lib/attendance/notify';
import { covers, progressScope } from '@/lib/progress/data';
import { saveRoll } from '@/lib/attendance/data';

export type RollState = { status: 'idle' | 'ok' | 'error'; code?: string; revision?: number; marked?: number; at?: number };

/** Who may take a roll: the office (all classes) and a teacher (only the classes they teach). */
const ROLL_ROLES = ['superadmin', 'admin', 'staff', 'teacher'];

/** Form fields: `classId`, `day`, `revision`, `section` (admin|teacher) and one `mark:<studentId>` per student. */
export async function saveRollAction(_: RollState, form: FormData): Promise<RollState> {
  try {
    const scope = await progressScope();
    const section = String(form.get('section') || '');
    if (!scope || !ROLL_ROLES.includes(scope.role) || (scope.role === 'teacher') !== (section === 'teacher'))
      return { status: 'error', code: 'UNAUTHORIZED' };
    const classId = String(form.get('classId') || ''), day = String(form.get('day') || '');
    if (!covers(scope, classId)) return { status: 'error', code: 'UNAUTHORIZED' };
    const revision = Number(form.get('revision'));
    const marks = [...form.entries()].filter(([key]) => key.startsWith('mark:'))
      .map(([key, value]) => ({ student: key.slice(5), status: String(value) }));
    const result = await saveRoll({ actorId: scope.userId, role: scope.role, classId, day,
      revision: Number.isInteger(revision) ? revision : -1, marks });
    if (!result.ok) return { status: 'error', code: result.code };
    // Parents hear about a new absence after the reply is sent, so a slow push never slows the roll call.
    if (result.alertAbsent.length) after(() => notifyAbsences(result.alertAbsent, classId));
    for (const locale of ['bn', 'en'])
      revalidatePath(`/${locale}/${section === 'teacher' ? 'teacher' : 'admin/students'}/attendance`);
    return { status: 'ok', revision: result.revision, marked: result.marked, at: Date.now() };
  } catch {
    return { status: 'error', code: 'FAILED' };
  }
}
