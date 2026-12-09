import { Link } from '@/i18n/navigation';
import { getTranslations } from 'next-intl/server';
import type { TaskView } from '@/lib/work-tasks';
export async function AdminTaskPulse({ pulse }: { pulse: { overdue: number; due: number; reported: number; blocked: number; samples: TaskView[] } }) {
  const t = await getTranslations('workTasks');
  return <section className="task-board" data-task-pulse>
    <div className="task-board-heading"><div><h2>{t('adminTitle')}</h2><p>{t('adminIntro')}</p></div><Link className="button button-navy" href="/admin/tasks">+ {t('manageTasks')}</Link></div>
    <div className="task-summary"><strong>{t('overdueCount', {count: pulse.overdue})}</strong><strong>{t('dueCount', {count: pulse.due})}</strong><strong>{t('reportedCount', {count: pulse.reported})}</strong><strong>{t('blockedCount', {count: pulse.blocked})}</strong></div>
    {pulse.samples.length > 0 && <ul className="task-pulse-list">{pulse.samples.map(task => <li key={task.id}><span>{task.dueDay} · {task.assigneeName} · {task.title}</span><span>{task.status === 'blocked' ? t('blocked') : task.dueDay < new Date().toLocaleDateString('en-CA', {timeZone:'Asia/Dhaka'}) ? t('overdue') : t('today')}</span></li>)}</ul>}
  </section>;
}
