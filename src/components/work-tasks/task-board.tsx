'use client';

import { useActionState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useFormStatus } from 'react-dom';
import { Link } from '@/i18n/navigation';
import { createWorkTask, reportWorkTask, manageWorkTask, type TaskActionState } from '@/actions/work-tasks';
import { taskBucket, taskKinds, taskLinks, type TaskView } from '@/lib/work-tasks';

const initial: TaskActionState = { status: 'idle' };
function Submit({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return <button type="submit" className="admin-mini-button" disabled={pending}>{pending ? '…' : label}</button>;
}
function Feedback({ state }: { state: TaskActionState }) {
  const t = useTranslations('workTasks');
  return state.status === 'idle' ? null : <span role="status" className={state.status === 'ok' ? 'task-ok' : 'task-error'}>
    {state.status === 'ok' ? t('saved') : state.status === 'conflict' ? t('changed') : t(`errors.${state.message || 'save'}`)}
  </span>;
}
function TaskCard({ task, today, admin, role = "teacher" }: { task: TaskView; today: string; admin: boolean; role?: string }) {
  const t = useTranslations('workTasks');
  const locale = useLocale();
  const [reported, report, reportPending] = useActionState(reportWorkTask, initial);
  const [managed, manage, managePending] = useActionState(manageWorkTask, initial);
  const bucket = taskBucket(task.status, task.dueDay, today);
  const path = taskLinks[task.kind];
  const canLink = admin && path;
  const ownPath = role === 'teacher' && task.kind === 'routine' ? '/teacher/routine'
    : role === 'teacher' && (task.kind === 'marks' || task.kind === 'exam') ? '/teacher/exams'
    : role === 'staff' && task.kind === 'visitor' ? '/admin/leads'
    : role === 'exam_manager' && (task.kind === 'marks' || task.kind === 'exam') ? '/admin/center-exams' : '';
  // Staff and teachers see only their existing work screens; a task never grants new permissions.
  return <article className={`task-card task-card--${bucket}${task.status === 'blocked' ? ' task-card--blocked' : ''}`} data-task-id={task.id}>
    <div className="task-card-head"><strong>{task.title}</strong><span className="task-badge">{task.status === 'blocked' ? t('blocked') + ' · ' : ''}{t(bucket)}</span></div>
    <p className="task-meta">{t('due')}: {task.dueDay} · {t('assignedTo')}: {task.assigneeName}</p>
    <p className="task-meta">{t('assignedAt')}: {new Intl.DateTimeFormat(locale === 'bn' ? 'bn-BD' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Dhaka' }).format(new Date(task.createdAt))}</p>
    {task.instructions && <p>{task.instructions}</p>}
    {task.note && <p className="task-note">{t('note')}: {task.note}</p>}
    {task.reportedAt && <small>{t('reportedAt')}: {new Intl.DateTimeFormat(locale === 'bn' ? 'bn-BD' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Dhaka' }).format(new Date(task.reportedAt))}</small>}
    {admin && task.status === 'verified' && task.verifiedAt && <small> · {t('verifiedAt')}: {new Intl.DateTimeFormat(locale === 'bn' ? 'bn-BD' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Dhaka' }).format(new Date(task.verifiedAt))}</small>}
    <div className="task-actions">
      {admin ? <>
        {canLink && <Link className="admin-mini-button" href={path}>{t(`kinds.${task.kind}`)} ↗</Link>}
        <form action={manage}><input type="hidden" name="id" value={task.id}/>
          {task.status === 'reported' && <button className="admin-mini-button" name="action" value="verify" disabled={managePending}>{t('verify')}</button>}
          {task.status !== 'open' && <button className="admin-mini-button" name="action" value="reopen" disabled={managePending}>{t('reopen')}</button>}
          <button className="admin-mini-button" name="action" value="archive" disabled={managePending} onClick={e => { if (!window.confirm(t('archiveConfirm'))) e.preventDefault(); }}>{t('remove')}</button>
        </form><Feedback state={managed}/>
      </> : <>
        {ownPath && <Link className="admin-mini-button" href={ownPath}>{t(`kinds.${task.kind}`)} ↗</Link>}
        {/* The checkbox is a completion report, not a substitute for a saved receipt or marks grid. */}
        {task.status !== 'verified' && <form action={report} className="task-report">
          <input type="hidden" name="id" value={task.id}/>
          <label className="task-note-label">{t('noteOptional')}<input name="note" maxLength={500} placeholder={t('notePlaceholder')} defaultValue={task.note}/></label>
          {task.status !== 'reported' && <button className="admin-mini-button" name="status" value="reported" disabled={reportPending}>✓ {t('markDone')}</button>}
          {task.status !== 'blocked' && <button className="admin-mini-button" name="status" value="blocked" disabled={reportPending} onClick={e => { const note = e.currentTarget.form?.elements.namedItem('note') as HTMLInputElement | null; if (!note?.value.trim()) { e.preventDefault(); note?.focus(); } }}>{t('blockedAction')}</button>}
          {task.status !== 'open' && <button className="admin-mini-button" name="status" value="open" disabled={reportPending}>{t('undo')}</button>}
        </form>}
        <Feedback state={reported}/>
      </>}
    </div>
  </article>;
}
export function MyTaskBoard({ active, recent, today, remaining, compact = false, allHref = "/teacher/tasks", role = "teacher" }: { active: TaskView[]; recent: TaskView[]; today: string; remaining: number; compact?: boolean; allHref?: "/teacher/tasks" | "/admin/tasks"; role?: string }) {
  const t = useTranslations('workTasks');
  const due = active.filter(task => task.dueDay <= today);
  const upcoming = active.filter(task => task.dueDay > today);
  return <section className="task-board" data-my-tasks>
    <div className="task-board-heading"><div><h2>{t('myTitle')}</h2><p>{t('myIntro')}</p></div><strong>{t('remaining', { count: remaining })}</strong></div>
    <h3>{t('dueNow')}</h3>{due.length ? due.slice(0, compact ? 5 : undefined).map(task => <TaskCard key={task.id} task={task} today={today} admin={false} role={role}/>) : <p>{t('noneDue')}</p>}
    {compact ? <><h3>{t('upcoming')}</h3>{upcoming.length ? upcoming.slice(0, 3).map(task => <TaskCard key={task.id} task={task} today={today} admin={false} role={role}/>) : <p>{t('noneUpcoming')}</p>}<Link className="admin-mini-button" href={allHref}>{t('allMyTasks')} →</Link></> : <>
      <h3>{t('upcoming')}</h3>{upcoming.length ? upcoming.map(task => <TaskCard key={task.id} task={task} today={today} admin={false} role={role}/>) : <p>{t('noneUpcoming')}</p>}
      <h3>{t('recent')}</h3>{recent.length ? recent.map(task => <TaskCard key={task.id} task={task} today={today} admin={false} role={role}/>) : <p>{t('noneRecent')}</p>}
      {(active.filter(task => task.dueDay === today).length === 50 || active.filter(task => task.dueDay < today).length === 40 || upcoming.length === 20) && <p>{t('limit')}</p>}
    </>}
  </section>;
}
export function AdminTaskList({ rows, today }: { rows: TaskView[]; today: string }) {
  const t = useTranslations('workTasks');
  return <div className="task-list">{rows.length ? rows.map(task => <TaskCard key={task.id} task={task} today={today} admin/>) : <p>{t('none')}</p>}</div>;
}
export function TaskCreate({ assignees, today }: { assignees: { id: string; name: string; role: string }[]; today: string }) {
  const t = useTranslations('workTasks');
  const [state, action] = useActionState(createWorkTask, initial);
  return <section className="task-board" data-task-create><h2>{t('create')}</h2><p>{t('createHint')}</p>
    <form action={action} className="task-create-form">
      <label>{t('title')}<input name="title" required maxLength={160}/></label>
      <label>{t('assignee')}<select name="assignee" required defaultValue=""><option value="">{t('selectPerson')}</option>
        {assignees.map(user => <option value={user.id} key={user.id}>{user.name} · {user.role}</option>)}
      </select></label>
      <label>{t('due')}<input type="date" name="dueDay" required defaultValue={today}/></label>
      <label>{t('kind')}<select name="kind" defaultValue="other">{taskKinds.map(kind => <option key={kind} value={kind}>{t(`kinds.${kind}`)}</option>)}</select></label>
      <label className="task-wide">{t('instructions')}<textarea name="instructions" maxLength={1000} rows={3}/></label>
      <Submit label={t('assign')}/><Feedback state={state}/>
    </form>
  </section>;
}
