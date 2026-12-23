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
  intake: { pendingAdmissions: number; unreadMessages: number };
  examsAwaitingMarks?: number;
  owingStudents?: number;
  backupStale?: boolean;
  /** Absent students whose guardians nobody has called yet today, and where to call them from. */
  absences?: { count: number; href: string };
};

/** Below this many taka the next reminder batch may not go out. Shared with the morning SMS. */
export const LOW_SMS_BALANCE_TAKA = 100;
export const BRIEFING_LIMIT = 5;

export function buildBriefing(input: BriefingInput): BriefingItem[] {
  const { leads, tasks, sms, intake } = input;
  // Listed in priority order: broken promises to families first, then anything that blocks work, then today's queue.
  const all: (BriefingItem | false)[] = [
    !!leads?.overdue && { key: 'leadsOverdue', tone: 'urgent', count: leads.overdue, href: '/admin/leads?followUp=overdue' },
    !!tasks?.overdue && { key: 'tasksOverdue', tone: 'urgent', count: tasks.overdue, href: '/admin/tasks' },
    !!input.absences?.count && { key: 'absences', tone: 'warn', ...input.absences },
    !!sms?.problems && { key: 'smsProblems', tone: 'warn', count: sms.problems, href: '/admin/sms' },
    !!sms?.lowBalance && { key: 'smsLow', tone: 'warn', count: 0, href: '/admin/sms' },
    !!tasks?.blocked && { key: 'tasksBlocked', tone: 'warn', count: tasks.blocked, href: '/admin/tasks?view=blocked' },
    !!input.backupStale && { key: 'backup', tone: 'warn', count: 0, href: '/admin/backup' },
    !!leads?.dueToday && { key: 'leadsToday', tone: 'info', count: leads.dueToday, href: '/admin/leads?followUp=today' },
    !!intake.pendingAdmissions && { key: 'admissions', tone: 'info', count: intake.pendingAdmissions, href: '/admin/admissions?status=pending' },
    !!tasks?.reported && { key: 'tasksReported', tone: 'info', count: tasks.reported, href: '/admin/tasks?view=reported' },
    !!input.examsAwaitingMarks && { key: 'marks', tone: 'info', count: input.examsAwaitingMarks, href: '/admin/center-exams' },
    !!intake.unreadMessages && { key: 'messages', tone: 'info', count: intake.unreadMessages, href: '/admin/messages' },
    !!input.owingStudents && { key: 'dues', tone: 'info', count: input.owingStudents, href: '/admin/students/dues' },
  ];
  return all.filter((item): item is BriefingItem => !!item);
}

/** Teacher home: marks first (a class is waiting on them), then the day's own work. */
export function buildTeacherBriefing(input: { marks?: number; tasks: number; classesToday: number; examsSoon?: number }): BriefingItem[] {
  const all: (BriefingItem | false)[] = [
    !!input.marks && { key: 'marks', tone: 'warn', count: input.marks, href: '/teacher/exams' },
    !!input.tasks && { key: 'tasksOverdue', tone: 'info', count: input.tasks, href: '/teacher/tasks' },
    !!input.classesToday && { key: 'classesToday', tone: 'info', count: input.classesToday, href: '/teacher/routine' },
    !!input.examsSoon && { key: 'examsSoon', tone: 'info', count: input.examsSoon, href: '/teacher/exam-routine' },
  ];
  return all.filter((item): item is BriefingItem => !!item);
}

/** Student and parent homes: fees owed, then exams in the coming week. `base` is '/dashboard' or '/parent'. */
export function buildFamilyBriefing(input: { base: '/dashboard' | '/parent'; dueMonths?: number; examsSoon?: number }): BriefingItem[] {
  const all: (BriefingItem | false)[] = [
    !!input.dueMonths && { key: 'fees', tone: 'warn', count: input.dueMonths, href: `${input.base}/fees` },
    !!input.examsSoon && { key: 'examsSoon', tone: 'info', count: input.examsSoon, href: `${input.base}/exam-routine` },
  ];
  return all.filter((item): item is BriefingItem => !!item);
}

/** Short English labels: plain GSM-7 text keeps the owner's morning summary to one SMS unit. */
const SMS_LABELS: Record<string, string> = {
  leadsOverdue: 'overdue calls', tasksOverdue: 'overdue tasks', absences: 'absentees to call', smsProblems: 'SMS failed', smsLow: 'SMS balance low',
  tasksBlocked: 'blocked tasks', backup: 'backup >30 days', leadsToday: 'calls today',
  admissions: 'new admissions', tasksReported: 'tasks to check', marks: 'exams need marks', messages: 'unread messages',
  dues: 'students owe',
};
export const MORNING_SMS_MAX = 160;

/**
 * The owner's morning SMS, built from the same ranked list as the dashboard. It never runs past one
 * 160-character unit: lower-ranked lines are dropped and counted as "+N more" instead.
 */
export function morningSummaryText(items: BriefingItem[], day: string): string {
  const head = `Diction ${day}: `;
  if (!items.length) return `${head}all clear, nothing waiting.`;
  const parts = items.map((item) => (item.count ? `${item.count} ${SMS_LABELS[item.key] || item.key}` : SMS_LABELS[item.key] || item.key));
  for (let keep = parts.length; keep > 0; keep--) {
    const more = parts.length - keep;
    const text = `${head}${parts.slice(0, keep).join(', ')}${more ? `, +${more} more` : ''}.`;
    if (text.length <= MORNING_SMS_MAX) return text;
  }
  return `${head}${items.length} things waiting.`;
}
