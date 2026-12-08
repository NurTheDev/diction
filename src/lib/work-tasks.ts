import { dhakaDay } from '@/lib/admin/today';

export const taskKinds = ['other','visitor','routine','marks','exam','fee'] as const;
export type TaskKind = typeof taskKinds[number];
export type TaskStatus = 'open'|'blocked'|'reported'|'verified';
export const taskLinks: Record<TaskKind, string> = {
  other: '', visitor: '/admin/leads', routine: '/admin/routine/daily',
  marks: '/admin/center-exams', exam: '/admin/center-exams', fee: '/admin/students/collect',
};
export function validDueDay(day: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const date = new Date(`${day}T00:00:00+06:00`);
  return !Number.isNaN(date.valueOf()) && dhakaDay(date) === day;
}
export function taskBucket(status: TaskStatus, day: string, today: string): 'overdue'|'today'|'upcoming'|'reported'|'verified' {
  if (status === 'reported' || status === 'verified') return status;
  if (day < today) return 'overdue';
  return day === today ? 'today' : 'upcoming';
}
export interface TaskView {
  id: string; title: string; instructions: string; kind: TaskKind; dueDay: string;
  status: TaskStatus; note: string; assignee: string; assigneeName: string;
  assignedByName: string; reportedAt: string; verifiedAt: string; createdAt: string;
}
