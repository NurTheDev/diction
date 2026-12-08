import 'server-only';
import { WorkTask } from '@/models/WorkTask';
import { User } from '@/models/User';
import { dhakaDay } from '@/lib/admin/today';
import type { TaskView, TaskStatus, TaskKind } from '@/lib/work-tasks';

const live = { archivedAt: { $exists: false } };
const active = { status: { $in: ['open','blocked'] } };

type Raw = { _id: unknown; title: string; instructions: string; kind: TaskKind; dueDay: string;
  status: TaskStatus; note: string; assignee: unknown; assignedBy: unknown;
  reportedAt?: Date; verifiedAt?: Date; createdAt: Date };
async function views(rows: Raw[]): Promise<TaskView[]> {
  const ids = [...new Set(rows.flatMap(row => [String(row.assignee), String(row.assignedBy)]))];
  const users = await User.find({ _id: { $in: ids } }).select('name').lean();
  const names = new Map(users.map(user => [String(user._id), user.name]));
  return rows.map(row => ({
    id: String(row._id), title: row.title, instructions: row.instructions,
    kind: row.kind, dueDay: row.dueDay, status: row.status, note: row.note || '',
    assignee: String(row.assignee), assigneeName: names.get(String(row.assignee)) || '—',
    assignedByName: names.get(String(row.assignedBy)) || '—',
    reportedAt: row.reportedAt?.toISOString() || '', verifiedAt: row.verifiedAt?.toISOString() || '',
    createdAt: row.createdAt.toISOString(),
  }));
}
export async function myTaskBoard(userId: string) {
  const today = dhakaDay();
  // Old completed work belongs in the full list, not at the top of every day's dashboard.
  const [todayRows, overdueRows, futureRows, recentRows] = await Promise.all([
    WorkTask.find({ ...live, assignee: userId, ...active, dueDay: today }).sort({ createdAt: -1 }).limit(50).lean<Raw[]>(),
    WorkTask.find({ ...live, assignee: userId, ...active, dueDay: { $lt: today } }).sort({ dueDay: 1 }).limit(40).lean<Raw[]>(),
    WorkTask.find({ ...live, assignee: userId, ...active, dueDay: { $gt: today } }).sort({ dueDay: 1 }).limit(20).lean<Raw[]>(),
    WorkTask.find({ ...live, assignee: userId, status: { $in: ['reported','verified'] } })
      .sort({ updatedAt: -1 }).limit(15).lean<Raw[]>(),
  ]);
  return { today, active: await views([...todayRows, ...overdueRows, ...futureRows]), recent: await views(recentRows),
    remaining: await WorkTask.countDocuments({ ...live, assignee: userId, ...active, dueDay: { $lte: today } }) };
}
export async function adminTaskPulse() {
  const today = dhakaDay();
  const [overdue, due, reported, samples] = await Promise.all([
    WorkTask.countDocuments({ ...live, ...active, dueDay: { $lt: today } }),
    WorkTask.countDocuments({ ...live, ...active, dueDay: today }),
    WorkTask.countDocuments({ ...live, status: 'reported' }),
    WorkTask.find({ ...live, ...active, dueDay: { $lte: today } }).sort({ dueDay: 1 }).limit(5).lean<Raw[]>(),
  ]);
  return { overdue, due, reported, samples: await views(samples) };
}
export async function adminTaskBoard(filter: 'active'|'reported'|'verified', page: number) {
  const query = { ...live, status: filter === 'active' ? { $in: ['open','blocked'] } : filter };
  const [total, rows] = await Promise.all([
    WorkTask.countDocuments(query),
    WorkTask.find(query).sort(filter === 'active' ? { dueDay: 1, createdAt: -1 } : { updatedAt: -1 })
      .skip((page - 1) * 50).limit(50).lean<Raw[]>(),
  ]);
  return { total, rows: await views(rows) };
}
