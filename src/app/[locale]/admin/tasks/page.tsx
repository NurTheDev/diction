import { getStaff, requireAdminPage } from '@/lib/admin/guard';
import mongoose from 'mongoose';
import { redirect } from 'next/navigation';
import { CenterSettings } from '@/models/CenterRecords';
import { User } from '@/models/User';
import { dhakaDay } from '@/lib/admin/today';
import { adminTaskBoard, adminTaskPulse, myTaskBoard } from '@/lib/work-task-board';
import { AdminTaskList, MyTaskBoard, TaskCreate } from '@/components/work-tasks/task-board';
import { Link } from '@/i18n/navigation';
import { getTranslations } from 'next-intl/server';
export const dynamic = 'force-dynamic';
export default async function Tasks({ params, searchParams }: { params: Promise<{locale: string}>; searchParams: Promise<{ view?: string; page?: string; assignee?: string }> }) {
  const [{ locale }, query, t] = await Promise.all([params, searchParams, getTranslations('workTasks')]);
  const staff = await getStaff();
  if (!staff) redirect(`/${locale}/admin`);
  const today = dhakaDay();
  if (staff.role !== 'admin' && staff.role !== 'superadmin') {
    const board = await myTaskBoard(staff.id,staff.role);
    return <div className="task-page"><MyTaskBoard {...board} allHref="/admin/tasks" role={staff.role}/></div>;
  }
  await requireAdminPage();
  const view = query.view === 'reported' || query.view === 'verified' || query.view === 'blocked' ? query.view : 'active';
  const assignee = query.assignee && mongoose.isValidObjectId(query.assignee) ? query.assignee : '';
  const tabHref = (next: string, nextPage?: number) => { const params = new URLSearchParams(); if (next !== 'active') params.set('view', next); if (assignee) params.set('assignee', assignee); if (nextPage) params.set('page', String(nextPage)); return `/admin/tasks${params.size ? `?${params}` : ''}`; };
  const page = Math.max(1, Math.min(10000, Number.isSafeInteger(Number(query.page)) ? Number(query.page) : 1));
  const [pulse, board, users, settings] = await Promise.all([
    adminTaskPulse(), adminTaskBoard(view, page, assignee),
    User.find({ active: true, deletedAt: null, mustChangePassword: false,
      role: { $in: ['teacher','staff','content_editor','exam_manager'] } })
      .select('name role').sort({ name: 1 }).limit(500).lean(),
    CenterSettings.findOne({}).select('disabledRoles').lean<{disabledRoles?:string[]}>(),
  ]);
  const assignees = users.filter(u => !(settings?.disabledRoles || []).includes(u.role)).map(u => ({id:String(u._id),name:u.name,role:u.role}));
  return <div className="task-page" data-admin-tasks>
    <header className="admin-heading"><div><h1>{t('adminTitle')}</h1><p>{t('adminIntro')}</p></div></header>
    <div className="task-summary"><strong>{t('overdueCount', {count:pulse.overdue})}</strong><strong>{t('dueCount', {count:pulse.due})}</strong><strong>{t('reportedCount', {count:pulse.reported})}</strong><strong>{t('blockedCount', {count:pulse.blocked})}</strong></div>
    <TaskCreate today={today} assignees={assignees}/>
    <form method="get" className="task-filter"><input type="hidden" name="view" value={view}/><label>{t('filterPerson')}<select name="assignee" defaultValue={assignee}><option value="">{t('everyone')}</option>{assignees.map(user => <option key={user.id} value={user.id}>{user.name} · {user.role}</option>)}</select></label><button className="admin-mini-button" type="submit">{t('apply')}</button></form>
    <nav className="task-tabs" aria-label={t('filters')}>
      {(['active','blocked','reported','verified'] as const).map(value => <Link key={value} className={`admin-mini-button${view === value ? ' task-selected' : ''}`} href={tabHref(value)}>{t(value === 'active' ? 'openTab' : value === 'blocked' ? 'blockedTab' : value === 'reported' ? 'reportedTab' : 'verifiedTab')}</Link>)}
    </nav>
    <section className="task-board"><h2>{t(view === 'active' ? 'openTab' : view === 'blocked' ? 'blockedTab' : view === 'reported' ? 'reportedTab' : 'verifiedTab')} · {board.total}</h2>
      <AdminTaskList rows={board.rows} today={today} assignees={assignees}/>
      <div className="task-tabs">{page > 1 && <Link className="admin-mini-button" href={tabHref(view, page-1)}>{t('previous')}</Link>}
      {page * 50 < board.total && <Link className="admin-mini-button" href={tabHref(view, page+1)}>{t('next')}</Link>}</div>
    </section>
  </div>;
}
