/**
 * Today's briefing: the dashboard's numbers turned into a short, ranked "do this next" list.
 * Pure on purpose: every number is already read by the dashboard, this only decides what to say first.
 */
export type BriefingTone = 'urgent' | 'warn' | 'info';
export type BriefingItem = { key: string; tone: BriefingTone; count: number; href: string };

export type BriefingInput = {
  leads?: { overdue: number; dueToday: number };
  tasks?: { overdue: number; blocked: number; reported: number };
  sms?: { problems: number; lowBalance: boolean };
  intake: { pendingAdmissions: number; trialsToday: number; unreadMessages: number };
  examsAwaitingMarks?: number;
  owingStudents?: number;
  backupStale?: boolean;
};

/** Below this many taka the next reminder batch may not go out. Shared with the dues card. */
export const LOW_SMS_BALANCE_TAKA = 100;
export const BRIEFING_LIMIT = 5;

export function buildBriefing(input: BriefingInput): BriefingItem[] {
  const { leads, tasks, sms, intake } = input;
  // Listed in priority order: broken promises to families first, then anything that blocks work, then today's queue.
  const all: (BriefingItem | false)[] = [
    !!leads?.overdue && { key: 'leadsOverdue', tone: 'urgent', count: leads.overdue, href: '/admin/leads?followUp=overdue' },
    !!tasks?.overdue && { key: 'tasksOverdue', tone: 'urgent', count: tasks.overdue, href: '/admin/tasks' },
    !!sms?.problems && { key: 'smsProblems', tone: 'warn', count: sms.problems, href: '/admin/sms' },
    !!sms?.lowBalance && { key: 'smsLow', tone: 'warn', count: 0, href: '/admin/sms' },
    !!tasks?.blocked && { key: 'tasksBlocked', tone: 'warn', count: tasks.blocked, href: '/admin/tasks?view=blocked' },
    !!input.backupStale && { key: 'backup', tone: 'warn', count: 0, href: '/admin/backup' },
    !!leads?.dueToday && { key: 'leadsToday', tone: 'info', count: leads.dueToday, href: '/admin/leads?followUp=today' },
    !!intake.trialsToday && { key: 'trialsToday', tone: 'info', count: intake.trialsToday, href: '/admin/bookings' },
    !!intake.pendingAdmissions && { key: 'admissions', tone: 'info', count: intake.pendingAdmissions, href: '/admin/admissions?status=pending' },
    !!tasks?.reported && { key: 'tasksReported', tone: 'info', count: tasks.reported, href: '/admin/tasks?view=reported' },
    !!input.examsAwaitingMarks && { key: 'marks', tone: 'info', count: input.examsAwaitingMarks, href: '/admin/center-exams' },
    !!intake.unreadMessages && { key: 'messages', tone: 'info', count: intake.unreadMessages, href: '/admin/messages' },
    !!input.owingStudents && { key: 'dues', tone: 'info', count: input.owingStudents, href: '/admin/students/dues' },
  ];
  return all.filter((item): item is BriefingItem => !!item);
}
