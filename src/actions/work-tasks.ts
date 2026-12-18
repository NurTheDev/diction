'use server';

import mongoose from 'mongoose';
import { revalidatePath } from 'next/cache';
import { requireAdmin, getStaff } from '@/lib/admin/guard';
import { getPortalUser } from '@/lib/portal-guard';
import { audit } from '@/lib/admin/helpers';
import { parseTaskSteps, taskKinds, taskPriorities, validDueDay, workKeyFromInput } from '@/lib/work-tasks';
import { checkWorkRecord } from '@/lib/work-task-record';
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
const idOf = (form: FormData) => { const id = text(form,'id'); return mongoose.isValidObjectId(id) ? id : null; };
const versionOf = (form: FormData) => {
  const value = text(form,'version');
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value)) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};
async function eligibleAssignee(id: string) {
  if (!mongoose.isValidObjectId(id)) return false;
  const user = await User.findOne({ _id: id, active: true, deletedAt: null, mustChangePassword: false,
    role: { $in: ['teacher','staff','content_editor','exam_manager'] } }).select('role').lean();
  if (!user) return false;
  const settings = await CenterSettings.findOne({}).select('disabledRoles').lean<{disabledRoles?:string[]}>();
  return !(settings?.disabledRoles || []).includes(user.role);
}
async function assigneeActor() { return await getStaff() || await getPortalUser('teacher'); }

export async function createWorkTask(_: TaskActionState, form: FormData): Promise<TaskActionState> {
  try {
    const admin = await requireAdmin();
    const title = text(form,'title'), instructions = text(form,'instructions');
    const dueDay = text(form,'dueDay'), assignee = text(form,'assignee');
    const kind = text(form,'kind'), priority = text(form,'priority');
    const rawSteps = text(form,'steps');
    const steps = rawSteps.length <= 1000 ? parseTaskSteps(rawSteps) : null;
    if (!title || title.length > 160 || instructions.length > 1000 || !validDueDay(dueDay) ||
        !taskKinds.includes(kind as typeof taskKinds[number]) ||
        !taskPriorities.includes(priority as typeof taskPriorities[number]) || !steps) return error('invalid');
    if (!await eligibleAssignee(assignee)) return error('assignee');
    const task = await WorkTask.create({ title, instructions, dueDay, kind, priority, assignee,
      steps: steps.map(label => ({label})), requiresEvidence: form.get('requiresEvidence') === 'on', assignedBy: admin.id });
    await audit(admin.id, 'work-task.create', String(task._id));
    refresh();
    return { status: 'ok' };
  } catch { return error('save'); }
}

/** A manager can correct an unfinished job, but not silently change an already reported result. */
export async function editWorkTask(_: TaskActionState, form: FormData): Promise<TaskActionState> {
  try {
    const admin = await requireAdmin();
    const id = idOf(form), version = versionOf(form);
    const title = text(form,'title'), instructions = text(form,'instructions');
    const assignee = text(form,'assignee'), dueDay = text(form,'dueDay'), priority = text(form,'priority');
    if (!id || !version || !title || title.length > 160 || instructions.length > 1000 || !validDueDay(dueDay) ||
        !taskPriorities.includes(priority as typeof taskPriorities[number])) return error('invalid');
    if (!await eligibleAssignee(assignee)) return error('assignee');
    const prior = await WorkTask.findOne({ _id: id, archivedAt: { $exists: false }, updatedAt: version,
      status: { $in: ['open','in_progress','blocked'] } }).select('assignee steps').lean();
    if (!prior) return { status: 'conflict' };
    const reassigned = String(prior.assignee) !== assignee;
    const result = await WorkTask.updateOne({ _id: id, archivedAt: { $exists: false }, updatedAt: version,
      status: { $in: ['open','in_progress','blocked'] } }, {
      $set: { title, instructions, assignee, dueDay, priority, ...(reassigned ? { status: 'open', assignedAt: new Date(), note: '', evidence: '', reviewNote: '', verificationNote: '', recordKey: '', recordTarget: '', recordDay: '', recordShift: '',
        steps: (prior.steps || []).map(step => ({ label: step.label })) } : {}) },
      ...(reassigned ? { $unset: { startedAt: 1, recordId: 1, linkedAt: 1, linkedBy: 1, recordMatch: 1 } } : {}),
    }, { runValidators: true });
    if (!result.matchedCount) return { status: 'conflict' };
    await audit(admin.id, reassigned ? 'work-task.reassign' : 'work-task.edit', id);
    refresh(); return { status: 'ok' };
  } catch { return error('save'); }
}

/** Attach only a server-checked, role-scoped record; do not accept a URL from the browser. */
export async function linkWorkRecord(_: TaskActionState, form: FormData): Promise<TaskActionState> {
  try {
    const actor = await assigneeActor(), id = idOf(form), version = versionOf(form);
    if (!actor || !id || !version) return error('access');
    const admin = actor.role === 'admin' || actor.role === 'superadmin';
    const task = await WorkTask.findOne({ _id: id, archivedAt: { $exists: false }, updatedAt: version,
      status: { $in: ['open','in_progress','blocked','reported'] } })
      .select('assignee kind assignedAt createdAt recordId').lean();
    if (!task) return { status: 'conflict' };
    if (!admin && String(task.assignee) !== actor.id) return error('access');
    const rawKey = text(form,'recordKey');
    if (rawKey.length > 300) return error('invalid');
    const key = workKeyFromInput(task.kind, rawKey);
    if (key.length > 120 || rawKey && !key) return error('invalid');
    if (!key && !admin) return error('invalid');
    if (!key && !task.recordId) return { status: 'conflict' };
    const checked = key ? await checkWorkRecord({ kind: task.kind, key, assignee: String(task.assignee),
      assignedAt: task.assignedAt || task.createdAt, role: actor.role }) : null;
    if (checked && checked.status !== 'ok') return error(checked.status);
    const record = checked?.status === 'ok' ? checked.record : null;
    const result = await WorkTask.updateOne({ _id: id, archivedAt: { $exists: false }, updatedAt: version,
      status: { $in: ['open','in_progress','blocked','reported'] },
      ...(!admin ? { assignee: actor.id } : {}) }, record ? { $set: {
      recordId: record.id, recordKey: record.key, recordTarget: record.target, recordDay: record.day, recordShift: record.shift,
      recordMatch: record.match, linkedAt: new Date(), linkedBy: actor.id,
    } } : { $set: { recordKey: '', recordTarget: '', recordDay: '', recordShift: '' },
      $unset: { recordId: 1, recordMatch: 1, linkedAt: 1, linkedBy: 1 } }, { runValidators: true });
    if (!result.matchedCount) return { status: 'conflict' };
    await audit(actor.id, record ? 'work-task.record.link' : 'work-task.record.clear', id);
    refresh(); return { status: 'ok' };
  } catch { return error('save'); }
}

/** Staff/teachers can start their own task; the admin immediately sees progress. */
export async function startWorkTask(_: TaskActionState, form: FormData): Promise<TaskActionState> {
  try {
    const actor = await assigneeActor(), id = idOf(form), version = versionOf(form);
    if (!actor || !id || !version) return error('access');
    const result = await WorkTask.updateOne({ _id: id, assignee: actor.id, archivedAt: { $exists: false },
      updatedAt: version, status: { $in: ['open','blocked'] } }, {
      $set: { status: 'in_progress', startedAt: new Date() },
    });
    if (!result.matchedCount) return { status: 'conflict' };
    await audit(actor.id, 'work-task.start', id); refresh(); return { status: 'ok' };
  } catch { return error('save'); }
}

/** Each step changes atomically and only while the assignee still owns an unfinished job. */
export async function toggleWorkStep(_: TaskActionState, form: FormData): Promise<TaskActionState> {
  try {
    const actor = await assigneeActor(), id = idOf(form), stepId = text(form,'stepId');
    const done = text(form,'done') === 'true';
    if (!actor || !id || !mongoose.isValidObjectId(stepId) || !['true','false'].includes(text(form,'done'))) return error('invalid');
    const result = await WorkTask.updateOne({ _id: id, assignee: actor.id, archivedAt: { $exists: false },
      status: { $in: ['in_progress','blocked'] },
      steps: { $elemMatch: { _id: stepId, doneAt: { $exists: done ? false : true } } } },
      done ? { $set: { 'steps.$.doneAt': new Date() } } : { $unset: { 'steps.$.doneAt': 1 } });
    if (!result.matchedCount) return { status: 'conflict' };
    await audit(actor.id, done ? 'work-task.step.done' : 'work-task.step.undo', id);
    refresh(); return { status: 'ok' };
  } catch { return error('save'); }
}

/** A completion report requires every step and, when requested, a reference to inspect. */
export async function reportWorkTask(_: TaskActionState, form: FormData): Promise<TaskActionState> {
  try {
    const actor = await assigneeActor(), id = idOf(form), version = versionOf(form);
    if (!actor || !id || !version) return error('access');
    const status = text(form,'status'), note = text(form,'note'), evidence = text(form,'evidence');
    if (!['reported','blocked','open'].includes(status) || note.length > 500 || evidence.length > 300 ||
        (status === 'blocked' && !note)) return error('invalid');
    const task = await WorkTask.findOne({ _id: id, assignee: actor.id, archivedAt: { $exists: false },
      updatedAt: version, status: { $in: ['open','in_progress','blocked','reported'] } })
      .select('status requiresEvidence recordId').lean();
    if (!task) return { status: 'conflict' };
    if (status === 'reported' && task.status === 'reported') return { status: 'conflict' };
    if (status === 'reported' && task.requiresEvidence && !evidence && !task.recordId) return error('evidence');
    const result = await WorkTask.updateOne({ _id: id, assignee: actor.id, archivedAt: { $exists: false },
      updatedAt: version, status: status === 'reported' ? { $in: ['open','in_progress','blocked'] } :
        { $in: ['open','in_progress','blocked','reported'] },
      ...(status === 'reported' ? { steps: { $not: { $elemMatch: { doneAt: { $exists: false } } } } } : {}) }, {
      $set: { status, note, ...(status === 'reported' ? { evidence, reportedAt: new Date() } : {}) },
      ...(status !== 'reported' ? { $unset: { reportedAt: 1, verifiedAt: 1, verifiedBy: 1, ...(status === 'open' ? { startedAt: 1 } : {}) } } : {}),
    }, { runValidators: true });
    if (!result.matchedCount) return status === 'reported' ? error('steps') : { status: 'conflict' };
    await audit(actor.id, `work-task.${status}`, id); refresh(); return { status: 'ok' };
  } catch { return error('save'); }
}

/** Confirmation is a manager's decision, not an automatic inference from the checkbox. */
export async function manageWorkTask(_: TaskActionState, form: FormData): Promise<TaskActionState> {
  try {
    const admin = await requireAdmin(), id = idOf(form), version = versionOf(form);
    const action = text(form,'action'), reviewNote = text(form,'reviewNote');
    if (!id || !version || !['verify','reopen','archive'].includes(action) || reviewNote.length > 500) return error('invalid');
    const task = await WorkTask.findOne({ _id: id, archivedAt: { $exists: false }, updatedAt: version })
      .select('status requiresEvidence evidence steps kind assignee assignedAt createdAt recordId').lean();
    if (!task) return { status: 'conflict' };
    if (action === 'verify' && task.status !== 'reported') return { status: 'conflict' };
    if (action === 'verify' && ((task.requiresEvidence && !task.evidence && !task.recordId) || task.steps?.some(step => !step.doneAt))) return error('evidence');
    let verifiedMatch: 'performed'|'saved'|undefined;
    if (action === 'verify' && task.recordId) {
      const checked = await checkWorkRecord({ kind: task.kind, key: String(task.recordId),
        assignee: String(task.assignee), assignedAt: task.assignedAt || task.createdAt, role: admin.role });
      if (checked.status !== 'ok') return error('recordStale');
      verifiedMatch = checked.record.match;
      if (checked.record.match !== 'performed' && !reviewNote) return error('manualReason');
    } else if (action === 'verify' && task.kind !== 'other' && !reviewNote) return error('manualReason');
    if (action === 'reopen' && !['reported','verified','blocked'].includes(task.status)) return { status: 'conflict' };
    if (action === 'reopen' && task.status !== 'blocked' && !reviewNote) return error('feedback');
    const update = action === 'archive' ? { $set: { archivedAt: new Date(), archivedBy: admin.id } } :
      action === 'verify' ? { $set: { status: 'verified', verifiedAt: new Date(), verifiedBy: admin.id, reviewNote: '', verificationNote: reviewNote,
        ...(verifiedMatch ? { recordMatch: verifiedMatch } : {}) } } :
      { $set: { status: 'open', reviewNote, note: '' }, $unset: { reportedAt: 1, verifiedAt: 1, verifiedBy: 1 } };
    const result = await WorkTask.updateOne({ _id: id, archivedAt: { $exists: false }, updatedAt: version,
      ...(action === 'verify' ? { status: 'reported' } : action === 'reopen' ? { status: task.status } : {}) },
      update, { runValidators: true });
    if (!result.matchedCount) return { status: 'conflict' };
    await audit(admin.id, `work-task.${action}`, id); refresh(); return { status: 'ok' };
  } catch { return error('save'); }
}
