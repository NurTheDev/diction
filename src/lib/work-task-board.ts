import 'server-only';
import { WorkTask } from '@/models/WorkTask';
import { User } from '@/models/User';
import { dhakaDay } from '@/lib/admin/today';
import { workRecordHref } from '@/lib/work-task-record';
import type { TaskView, TaskStatus, TaskKind, TaskPriority, TaskRepeat } from '@/lib/work-tasks';

const live = { archivedAt: { $exists: false } };
const active = { status: { $in: ['open','in_progress','blocked'] } };

type Raw = { _id: unknown; title: string; instructions: string; kind: TaskKind; dueDay: string;
  status: TaskStatus; priority?: TaskPriority; steps?: { _id: unknown; label: string; doneAt?: Date }[];
  requiresEvidence?: boolean; evidence?: string; reviewNote?: string; verificationNote?: string; note: string;
  recordId?: unknown; recordKey?: string; recordTarget?: string; recordDay?: string; recordShift?: string; recordMatch?: 'performed'|'saved'; linkedAt?: Date;
  assignee: unknown; assignedBy: unknown; startedAt?: Date;
  repeat?: TaskRepeat; reportedAt?: Date; verifiedAt?: Date; assignedAt?: Date; createdAt: Date; updatedAt: Date };
async function views(rows: Raw[], role: string): Promise<TaskView[]> {
  const ids = [...new Set(rows.flatMap(row => [String(row.assignee), String(row.assignedBy)]))];
  const users = await User.find({ _id: { $in: ids } }).select('name').lean();
  const names = new Map(users.map(user => [String(user._id), user.name]));
  return rows.map(row => ({
    id: String(row._id), title: row.title, instructions: row.instructions,
    kind: row.kind, dueDay: row.dueDay, status: row.status,
    priority: row.priority || 'normal', requiresEvidence: row.requiresEvidence === true,
    evidence: role === 'teacher' && row.kind === 'fee' ? '' : row.evidence || '',
    reviewNote: row.reviewNote || '', verificationNote: row.verificationNote || '', note: row.note || '',
    linkedRecord: row.recordId && row.recordMatch ? { id: String(row.recordId),
      key: row.kind === 'fee' && !['admin','superadmin'].includes(role) ? '' : row.recordKey || '',
      match: row.recordMatch, href: workRecordHref(row.kind, {id:String(row.recordId),key:row.recordKey||'',target:row.recordTarget||'',day:row.recordDay||'',shift:row.recordShift||'',match:row.recordMatch},role),
      linkedAt: row.linkedAt?.toISOString() || '' } : null,
    steps: (row.steps || []).map(step => ({ id: String(step._id), label: step.label, doneAt: step.doneAt?.toISOString() || '' })),
    assignee: String(row.assignee), assigneeName: names.get(String(row.assignee)) || '—',
    assignedByName: names.get(String(row.assignedBy)) || '—',
    startedAt: row.startedAt?.toISOString() || '', reportedAt: row.reportedAt?.toISOString() || '',
    verifiedAt: row.verifiedAt?.toISOString() || '', createdAt: (row.assignedAt || row.createdAt).toISOString(),
    updatedAt: row.updatedAt.toISOString(), repeat: row.repeat || '',
  }));
}
export async function myDueTaskCount(userId:string,day=dhakaDay()){return WorkTask.countDocuments({...live,assignee:userId,...active,dueDay:{$lte:day}})}
export async function myTaskBoard(userId: string, role: string = 'teacher') {
  const today = dhakaDay();
  // Show new work due today first even when the person has a large old backlog.
  const [todayRows, overdueRows, futureRows, recentRows] = await Promise.all([
    WorkTask.find({ ...live, assignee: userId, ...active, dueDay: today }).sort({ createdAt: -1 }).limit(50).lean<Raw[]>(),
    WorkTask.find({ ...live, assignee: userId, ...active, dueDay: { $lt: today } }).sort({ dueDay: 1 }).limit(40).lean<Raw[]>(),
    WorkTask.find({ ...live, assignee: userId, ...active, dueDay: { $gt: today } }).sort({ dueDay: 1 }).limit(20).lean<Raw[]>(),
    WorkTask.find({ ...live, assignee: userId, status: { $in: ['reported','verified'] } })
      .sort({ updatedAt: -1 }).limit(15).lean<Raw[]>(),
  ]);
  const priority = { normal: 0, high: 1, urgent: 2 };
  const ranked = (rows: Raw[]) => rows.sort((a,b) => priority[b.priority || 'normal'] - priority[a.priority || 'normal']);
  return { today, active: await views([...ranked(todayRows), ...ranked(overdueRows), ...ranked(futureRows)],role), recent: await views(recentRows,role),
    remaining: await myDueTaskCount(userId,today) };
}
/** Same definition as the manager's sidebar work badge. */
export const managerTaskBadgeQuery = (day:string)=>({ ...live,
  $or: [{ status: 'reported' }, { status: 'blocked' },
    { status: { $in: ['open', 'in_progress'] }, dueDay: { $lte: day } }],
});
export async function adminTaskPulse() {
  const today = dhakaDay();
  const [overdue, due, reported, blocked, samples, attention] = await Promise.all([
    WorkTask.countDocuments({ ...live, ...active, dueDay: { $lt: today } }),
    WorkTask.countDocuments({ ...live, ...active, dueDay: today }),
    WorkTask.countDocuments({ ...live, status: 'reported' }),
    WorkTask.countDocuments({ ...live, status: 'blocked' }),
    WorkTask.find({ ...live, ...active, $or: [{ dueDay: { $lte: today } }, { status: 'blocked' }] })
      .sort({ dueDay: 1 }).limit(5).lean<Raw[]>(),
    WorkTask.countDocuments(managerTaskBadgeQuery(today)),
  ]);
  return { overdue, due, reported, blocked, attention, samples: await views(samples,"admin") };
}
export async function adminTaskBoard(filter: 'active'|'blocked'|'reported'|'verified', page: number, assignee?: string) {
  const query = { ...live, status: filter === 'active' ? { $in: ['open','in_progress','blocked'] } : filter,
    ...(assignee ? { assignee } : {}) };
  const [total, rows] = await Promise.all([
    WorkTask.countDocuments(query),
    WorkTask.find(query).sort(filter === 'active' || filter === 'blocked' ? { dueDay: 1, createdAt: -1 } : { updatedAt: -1 })
      .skip((page - 1) * 50).limit(50).lean<Raw[]>(),
  ]);
  return { total, rows: await views(rows,"admin") };
}
