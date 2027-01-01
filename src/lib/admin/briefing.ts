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
  /** Roll calls nobody took in the last three days, and where to take the oldest. */
  rolls?: { count: number; href: string };
  /** Students absent three or more roll calls in a row. */
  atRisk?: number;
  /** Parents who asked the office for a call. */
  callbacks?: number;
  /** Suggestions and complaints of guardians the owner has not closed. Super admin only. */
  voices?: number;
  /** Scheduled jobs that failed, stopped or did not run. Super admin only. */
  jobs?: number;
  /** People who took cash yesterday and did not count their drawer, and that day's report. */
  drawers?: { count: number; href: string };
  /** Last month's salaries, rent and bills not written yet this month. */
  expenses?: number;
  /** Classes of teachers paid by the class that wait for a decision, and payments nobody signed for. */
  teacherPay?: { count: number; href: string };
  /** Children a parent cannot see until the office confirms the pair; only while confirmed pairs alone count. */
  parentLinks?: number;
  /** Public notices nobody touched for two months; the owner removes them or says they are still needed. */
  oldNotices?: number;
  /** Ready-made website content waiting for one press. Dashboard only, never in the SMS. */
  starter?: number;
  /** What the classes need: a fee, a finished batch, students left in last year's class, and what the site just moved. */
  classes?: { fees: number; finished: number; finishedId: string; behind: number; behindId: string; moved: number; deciding?: number };
};

/** Below this many taka the next reminder batch may not go out. Shared with the morning SMS. */
export const LOW_SMS_BALANCE_TAKA = 100;
export const BRIEFING_LIMIT = 5;

export function buildBriefing(input: BriefingInput): BriefingItem[] {
  const { leads, tasks, sms, intake, classes } = input;
  // Listed in priority order: broken promises to families first, then anything that blocks work, then today's queue.
  const all: (BriefingItem | false)[] = [
    !!leads?.overdue && { key: 'leadsOverdue', tone: 'urgent', count: leads.overdue, href: '/admin/leads?followUp=overdue' },
    !!input.callbacks && { key: 'callbacks', tone: 'urgent', count: input.callbacks, href: '/admin/leads' },
    !!input.voices && { key: 'voices', tone: 'urgent', count: input.voices, href: '/admin/family-voice' },
    !!tasks?.overdue && { key: 'tasksOverdue', tone: 'urgent', count: tasks.overdue, href: '/admin/tasks' },
    !!input.absences?.count && { key: 'absences', tone: 'warn', ...input.absences },
    !!input.atRisk && { key: 'atRisk', tone: 'warn', count: input.atRisk, href: '/admin/students/at-risk' },
    !!input.rolls?.count && { key: 'rolls', tone: 'warn', ...input.rolls },
    !!input.jobs && { key: 'jobs', tone: 'warn', count: input.jobs, href: '/admin/backup' },
    !!input.drawers?.count && { key: 'drawers', tone: 'warn', ...input.drawers },
    !!input.teacherPay?.count && { key: 'teacherPay', tone: 'warn', ...input.teacherPay },
    !!classes?.fees && { key: 'classFees', tone: 'warn', count: classes.fees, href: '/admin/classes#class-fees' },
    !!classes?.deciding && { key: 'deciding', tone: 'warn', count: classes.deciding, href: '/admin/classes#new-year' },
    !!classes?.behind && { key: 'behind', tone: 'warn', count: classes.behind, href: `/admin/classes/${classes.behindId}` },
    !!sms?.problems && { key: 'smsProblems', tone: 'warn', count: sms.problems, href: '/admin/sms' },
    !!sms?.lowBalance && { key: 'smsLow', tone: 'warn', count: 0, href: '/admin/sms' },
    !!tasks?.blocked && { key: 'tasksBlocked', tone: 'warn', count: tasks.blocked, href: '/admin/tasks?view=blocked' },
    !!input.backupStale && { key: 'backup', tone: 'warn', count: 0, href: '/admin/backup' },
    !!input.oldNotices && { key: 'oldNotices', tone: 'warn', count: input.oldNotices, href: '/admin/content?kind=notice&status=old' },
    !!leads?.dueToday && { key: 'leadsToday', tone: 'info', count: leads.dueToday, href: '/admin/leads?followUp=today' },
    !!intake.pendingAdmissions && { key: 'admissions', tone: 'info', count: intake.pendingAdmissions, href: '/admin/admissions?status=pending' },
    !!tasks?.reported && { key: 'tasksReported', tone: 'info', count: tasks.reported, href: '/admin/tasks?view=reported' },
    !!classes?.moved && { key: 'moved', tone: 'info', count: classes.moved, href: '/admin/classes' },
    !!classes?.finished && { key: 'finished', tone: 'info', count: classes.finished, href: `/admin/classes/${classes.finishedId}` },
    !!input.examsAwaitingMarks && { key: 'marks', tone: 'info', count: input.examsAwaitingMarks, href: '/admin/center-exams' },
    !!intake.unreadMessages && { key: 'messages', tone: 'info', count: intake.unreadMessages, href: '/admin/messages' },
    !!input.owingStudents && { key: 'dues', tone: 'info', count: input.owingStudents, href: '/admin/students/dues' },
    !!input.parentLinks && { key: 'parentLinks', tone: 'warn', count: input.parentLinks, href: '/admin/accounts/links' },
    !!input.expenses && { key: 'expenses', tone: 'info', count: input.expenses, href: '/admin/reports/profit' },
    !!input.starter && { key: 'starter', tone: 'info', count: input.starter, href: '/admin/content?kind=blog' },
  ];
  return all.filter((item): item is BriefingItem => !!item);
}

/** Student and parent homes: fees owed, then homework to hand in, then exams in the coming week. `base` is '/dashboard' or '/parent'. */
export function buildFamilyBriefing(input: { base: '/dashboard' | '/parent'; dueMonths?: number; /** This month's fee is unpaid but not late: the last day to pay it. */ payByDay?: number; homework?: number; examsSoon?: number }): BriefingItem[] {
  const all: (BriefingItem | false)[] = [
    !!input.dueMonths && { key: 'fees', tone: 'warn', count: input.dueMonths, href: `${input.base}/fees` },
    !!input.payByDay && { key: 'feeSoon', tone: 'info', count: input.payByDay, href: `${input.base}/fees` },
    !!input.homework && { key: 'homework', tone: 'info', count: input.homework, href: `${input.base}/homework` },
    !!input.examsSoon && { key: 'examsSoon', tone: 'info', count: input.examsSoon, href: `${input.base}/exam-routine` },
  ];
  return all.filter((item): item is BriefingItem => !!item);
}

/** Short English labels: plain GSM-7 text keeps the owner's morning summary to one SMS unit. */
const SMS_LABELS: Record<string, string> = {
  leadsOverdue: 'overdue calls', tasksOverdue: 'overdue tasks', absences: 'absentees to call', smsProblems: 'SMS failed', smsLow: 'SMS balance low',
  tasksBlocked: 'blocked tasks', backup: 'backup >30 days', leadsToday: 'calls today',
  admissions: 'new admissions', tasksReported: 'tasks to check', marks: 'exams need marks', messages: 'unread messages',
  dues: 'students owe', callbacks: 'parents want a call', voices: 'parents wrote to you', atRisk: 'students absent 3+ times', rolls: 'roll calls missed',
  jobs: 'automatic jobs failed', classFees: 'classes have no fee', behind: 'students in old class', deciding: 'new students need a class', moved: 'students moved up', finished: 'exam batches to close', oldNotices: 'old notices to remove',
  drawers: 'cash drawers not counted', expenses: 'monthly expenses to enter', parentLinks: 'parent logins to confirm', teacherPay: 'teacher classes to check',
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
