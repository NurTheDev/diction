import { dhakaDay } from '@/lib/admin/today';

export const taskKinds = ['other','visitor','routine','marks','exam','fee'] as const;
export const taskPriorities = ['normal','high','urgent'] as const;
export type TaskKind = typeof taskKinds[number];
export type TaskPriority = typeof taskPriorities[number];
export type TaskStatus = 'open'|'in_progress'|'blocked'|'reported'|'verified';
export const taskLinks: Record<TaskKind, string> = {
  other: '', visitor: '/admin/leads', routine: '/admin/routine/daily',
  marks: '/admin/center-exams', exam: '/admin/center-exams', fee: '/admin/students/collect',
};
/** Allow a copied exam/visitor page URL as well as its ID; never visit the supplied URL. */
export function workKeyFromInput(kind: TaskKind, input: string): string {
  const raw = input.trim();
  if (!/^https?:\/\//i.test(raw)) return raw;
  try {
    const url = new URL(raw);
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts.length !== 4 || !['bn','en'].includes(parts[0])) return '';
    const [, section, list, id] = parts;
    if (section === 'admin' && list === 'leads' && kind === 'visitor' ||
      ((section === 'admin' && list === 'center-exams' || section === 'teacher' && list === 'exams') &&
      (kind === 'exam' || kind === 'marks'))) return decodeURIComponent(id);
  } catch { /* Invalid URLs are not record keys. */ }
  return '';
}

export function validDueDay(day: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const date = new Date(`${day}T00:00:00+06:00`);
  return !Number.isNaN(date.valueOf()) && dhakaDay(date) === day;
}
/** Checklist lines are deliberately bounded: this is a small daily job, not an unbounded document. */
export function parseTaskSteps(input: string): string[] | null {
  const lines = input.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  return lines.length <= 8 && lines.every(line => line.length <= 120) ? lines : null;
}
export function taskBucket(status: TaskStatus, day: string, today: string): 'overdue'|'today'|'upcoming'|'reported'|'verified' {
  if (status === 'reported' || status === 'verified') return status;
  if (day < today) return 'overdue';
  return day === today ? 'today' : 'upcoming';
}
export interface TaskStepView { id: string; label: string; doneAt: string }
export interface TaskView {
  id: string; title: string; instructions: string; kind: TaskKind; dueDay: string;
  priority: TaskPriority; status: TaskStatus; note: string; evidence: string;
  requiresEvidence: boolean; steps: TaskStepView[]; reviewNote: string; verificationNote: string;
  linkedRecord: { id: string; key: string; match: 'performed'|'saved'; href: string; linkedAt: string } | null;
  assignee: string; assigneeName: string; assignedByName: string;
  reportedAt: string; verifiedAt: string; startedAt: string; createdAt: string;
  updatedAt: string;
}
