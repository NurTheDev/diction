import {Link} from '@/i18n/navigation';
import {formatDate,formatNumber,type Digits} from '@/lib/admin/format';
import {getLocale,getTranslations} from 'next-intl/server';
import type {TaskView} from '@/lib/work-tasks';
export async function AdminTaskPulse({pulse,digits='bn'}:{digits?:Digits;pulse:{overdue:number;due:number;reported:number;blocked:number;attention:number;samples:TaskView[]}}){
  const [t,d,locale]=await Promise.all([getTranslations('workTasks'),getTranslations('adminRedesign.workspace'),getLocale()]);
  const language=locale==='en'?'en':'bn';
  return <section className="task-board db-task" data-task-pulse>
    <div className="task-board-heading"><div><h3>{t('adminTitle')}</h3><p>{t('adminIntro')}</p></div><Link className="admin-mini-button" href="/admin/tasks?view=active">{d('allOpenTasks')}</Link></div>
    <div className="task-summary"><Link href="/admin/tasks">{formatNumber(pulse.attention,digits)} · {d('attentionCount')}</Link><Link href="/admin/tasks?view=reported">{t('reportedCount',{count:formatNumber(pulse.reported,digits)})}</Link><Link href="/admin/tasks?view=blocked">{t('blockedCount',{count:formatNumber(pulse.blocked,digits)})}</Link></div>
    {pulse.samples.length?<ul className="task-pulse-list">{pulse.samples.map(task=><li key={task.id}><span>{formatDate(`${task.dueDay}T00:00:00+06:00`,digits,language)} · {task.assigneeName} · {task.title}</span><span>{task.status==='blocked'?t('blocked'):task.dueDay<new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Dhaka'})?t('overdue'):t('today')}</span></li>)}</ul>:<p className="db-state">{d('noDueTasks')}</p>}
    <nav className="db-task-history"><Link href="/admin/tasks?view=reported" className="ov-link">{t('reportedTab')}</Link><Link href="/admin/tasks?view=verified" className="ov-link">{t('verifiedTab')}</Link></nav>
  </section>;
}
