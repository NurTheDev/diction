'use server';

import mongoose from 'mongoose';
import { revalidatePath } from 'next/cache';
import { requireAdmin, getStaff } from '@/lib/admin/guard';
import { getPortalUser } from '@/lib/portal-guard';
import { audit } from '@/lib/admin/helpers';
import { dhakaDay } from '@/lib/admin/today';
import { taskKinds, validDueDay } from '@/lib/work-tasks';
import { WorkTask } from '@/models/WorkTask';
import { User } from '@/models/User';
import { CenterSettings } from '@/models/CenterRecords';

export type TaskActionState = { status: 'idle'|'ok'|'error'|'conflict'; message?: string };
const error = (message: string): TaskActionState => ({ status: 'error', message });
function refresh() {
  for (const locale of ['bn','en']) {
    revalidatePath(`/${locale}/admin`);
    revalidatePath(`/${locale}/admin/tasks`);
    revalidatePath(`/${locale}/teacher`);
    revalidatePath(`/${locale}/teacher/tasks`);
  }
}
const text = (form: FormData, key: string) => typeof form.get(key) === 'string' ? String(form.get(key)).trim() : '';

export async function createWorkTask(_: TaskActionState, form: FormData): Promise<TaskActionState> {
  try {
    const admin = await requireAdmin();
    const title = text(form, 'title'), instructions = text(form, 'instructions');
    const dueDay = text(form, 'dueDay'), assignee = text(form, 'assignee'), kind = text(form, 'kind');
    if (!title || title.length > 160 || instructions.length > 1000 || !validDueDay(dueDay) ||
        !mongoose.isValidObjectId(assignee) || !taskKinds.includes(kind as typeof taskKinds[number])) return error('invalid');
    // Only live, usable operator accounts can receive work; never assign a task to a learner.
    const user = await User.exists({ _id: assignee, active: true, deletedAt: null,
      mustChangePassword: false, role: { $in: ['teacher','staff','content_editor','exam_manager'] } });
    if (!user) return error('assignee');
    const account = await User.findById(assignee).select('role').lean();
    const settings = await CenterSettings.findOne({}).select('disabledRoles').lean<{disabledRoles?:string[]}>();
    if (!account || (settings?.disabledRoles || []).includes(account.role)) return error('assignee');
    const task = await WorkTask.create({ title, instructions, dueDay, kind, assignee, assignedBy: admin.id });
    await audit(admin.id, 'work-task.create', String(task._id));
    refresh();
    return { status: 'ok' };
  } catch { return error('save'); }
}

/** Assignees may report their own task, but cannot verify or silently erase it. */
export async function reportWorkTask(_: TaskActionState, form: FormData): Promise<TaskActionState> {
  try {
    const staff = await getStaff();
    const actor = staff || await getPortalUser('teacher');
    if (!actor) return error('access');
    const id = text(form, 'id'), status = text(form, 'status'), note = text(form, 'note');
    if (!mongoose.isValidObjectId(id) || !['reported','blocked','open'].includes(status) || note.length > 500 ||
        (status === 'blocked' && !note)) return error('invalid');
    const result = await WorkTask.updateOne({ _id: id, assignee: actor.id, archivedAt: { $exists: false },
      status: { $in: ['open','blocked','reported'] } }, {
      $set: { status, note, ...(status === 'reported' ? { reportedAt: new Date() } : {}) },
      ...(status !== 'reported' ? { $unset: { reportedAt: 1, verifiedAt: 1, verifiedBy: 1 } } : {}),
    }, { runValidators: true });
    if (!result.matchedCount) return { status: 'conflict' };
    await audit(actor.id, `work-task.${status}`, id);
    refresh();
    return { status: 'ok' };
  } catch { return error('save'); }
}

export async function manageWorkTask(_: TaskActionState, form: FormData): Promise<TaskActionState> {
  try {
    const admin = await requireAdmin();
    const id = text(form, 'id'), action = text(form, 'action');
    if (!mongoose.isValidObjectId(id) || !['verify','reopen','archive'].includes(action)) return error('invalid');
    const filter = { _id: id, archivedAt: { $exists: false },
      ...(action === 'verify' ? { status: 'reported' } : action === 'reopen' ? { status: { $in: ['reported','verified','blocked'] } } : {}) };
    const update = action === 'archive' ? { $set: { archivedAt: new Date(), archivedBy: admin.id } } :
      action === 'verify' ? { $set: { status: 'verified', verifiedAt: new Date(), verifiedBy: admin.id } } :
      { $set: { status: 'open', note: '' }, $unset: { reportedAt: 1, verifiedAt: 1, verifiedBy: 1 } };
    const result = await WorkTask.updateOne(filter, update, { runValidators: true });
    if (!result.matchedCount) return { status: 'conflict' };
    await audit(admin.id, `work-task.${action}`, id);
    refresh();
    return { status: 'ok' };
  } catch { return error('save'); }
}
