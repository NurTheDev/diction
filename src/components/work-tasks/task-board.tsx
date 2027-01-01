'use client';

import {DayInput} from '@/components/admin/popover';
import { useActionState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useFormStatus } from 'react-dom';
import { Link } from '@/i18n/navigation';
import { formatNumber } from '@/lib/admin/format';
import { createWorkTask, editWorkTask, reportWorkTask, startWorkTask, toggleWorkStep,
  manageWorkTask, linkWorkRecord, type TaskActionState } from '@/actions/work-tasks';
import { taskBucket, taskKinds, taskLinks, taskPriorities, taskRepeats, type TaskStepView, type TaskView } from '@/lib/work-tasks';

const initial: TaskActionState = { status: 'idle' };
type Person = { id: string; name: string; role: string };
function Submit({ label, primary }: { label: string; primary?: boolean }) {
  const { pending } = useFormStatus();
  return <button type="submit" className={primary ? 'button button-navy task-submit' : 'admin-mini-button'} disabled={pending}>{pending ? '…' : label}</button>;
}
function Feedback({ state }: { state: TaskActionState }) {
  const t = useTranslations('workTasks');
  return state.status === 'idle' ? null : <span role="status" className={state.status === 'ok' ? 'task-ok' : 'task-error'}>
    {state.status === 'ok' ? t('saved') : state.status === 'conflict' ? t('changed') : t(`errors.${state.message || 'save'}`)}
  </span>;
}
function StepRow({ step, task, readOnly }: { step: TaskStepView; task: TaskView; readOnly: boolean }) {
  const t = useTranslations('workTasks');
  const [state, toggle] = useActionState(toggleWorkStep, initial);
  return <li className="task-step"><span>{step.label}</span>
    {readOnly || task.status === 'verified' || task.status === 'reported' || task.status === 'open' ? <strong aria-label={step.doneAt ? t('stepDone') : t('stepPending')}>{step.doneAt ? '✓' : '○'}</strong> :
      <form action={toggle}><input type="hidden" name="id" value={task.id}/><input type="hidden" name="stepId" value={step.id}/>
        <input type="hidden" name="done" value={step.doneAt ? 'false' : 'true'}/>
        <Submit label={step.doneAt ? `✓ ${t('stepDone')}` : `○ ${t('stepPending')}`}/><Feedback state={state}/>
      </form>}</li>;
}
function TaskCard({ task, today, admin, role = 'teacher', assignees = [] }: { task: TaskView; today: string; admin: boolean; role?: string; assignees?: Person[] }) {
  const t = useTranslations('workTasks');
  const locale = useLocale();
  const [reported, report, reportPending] = useActionState(reportWorkTask, initial);
  const [started, start] = useActionState(startWorkTask, initial);
  const [managed, manage, managePending] = useActionState(manageWorkTask, initial);
  const [edited, edit] = useActionState(editWorkTask, initial);
  const [linked, link] = useActionState(linkWorkRecord, initial);
  const bucket = taskBucket(task.status, task.dueDay, today);
  const path = taskLinks[task.kind];
  const ownPath = role === 'teacher' && task.kind === 'routine' ? '/teacher/routine'
    : role === 'teacher' && (task.kind === 'marks' || task.kind === 'exam') ? '/teacher/exams'
    : role === 'staff' && task.kind === 'visitor' ? '/admin/leads'
    : role === 'teacher' && task.kind === 'visitor' ? '/teacher/visitors'
    : role === 'exam_manager' && (task.kind === 'marks' || task.kind === 'exam') ? '/admin/center-exams' : '';
  const dateTime = (value: string) => new Intl.DateTimeFormat(locale === 'bn' ? 'bn-BD' : 'en-GB',
    { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Dhaka' }).format(new Date(value));
  const canAttach = admin || role === 'staff' && task.kind === 'visitor' ||
    role === 'exam_manager' && ['exam','marks'].includes(task.kind) || role === 'teacher' && task.kind === 'marks';
  const complete = task.steps.every(step => !!step.doneAt);
  const unfinished = task.status !== 'reported' && task.status !== 'verified';
  return <article className={`task-card task-card--${bucket}${task.status === 'blocked' ? ' task-card--blocked' : ''}`} data-task-id={task.id}>
    <div className="task-card-head"><strong>{task.title}</strong><span className="task-badge">{task.status === 'blocked' ? `${t('blocked')} · ` : ''}{t(bucket)}</span></div>
    <p className="task-meta">{t('due')}: {task.dueDay} · {t('assignedTo')}: {task.assigneeName} · {t('assignedAt')}: {dateTime(task.createdAt)}</p>
    <p className="task-meta"><span className={`task-priority task-priority--${task.priority}`}>{t(`priorities.${task.priority}`)}</span> · {t(`statuses.${task.status}`)} · {t('assignedBy')}: {task.assignedByName}{task.repeat && <> · <span data-task-repeat={task.repeat}>↻ {t(`repeats.${task.repeat}`)}</span></>}</p>
    {task.instructions && <p>{task.instructions}</p>}
    {!!task.steps.length && <div className="task-steps"><strong>{t('checklist')} ({task.steps.filter(step => step.doneAt).length}/{task.steps.length})</strong>{task.status === 'open' && !admin && <small>{t('startFirst')}</small>}<ul>{task.steps.map(step => <StepRow key={step.id} task={task} step={step} readOnly={admin}/>)}</ul></div>}
    {task.reviewNote && <p className="task-review" role="status">{t('adminFeedback')}: {task.reviewNote}</p>}
    {task.note && <p className="task-note">{t('note')}: {task.note}</p>}
    {task.evidence && <p className="task-note">{t('evidence')}: {task.evidence}</p>}
    {task.verificationNote && <p className="task-review">{t('verificationNote')}: {task.verificationNote}</p>}
    {task.linkedRecord && <div className="task-linked" data-linked-record>
      <strong>{t(task.linkedRecord.match === 'performed' ? 'recordPerformed' : 'recordSaved')}</strong>
      {task.linkedRecord.key && <span> · {task.linkedRecord.key}</span>}
      {task.linkedRecord.href && <Link className="text-link" href={task.linkedRecord.href}>{t('openRecord')} ↗</Link>}
      <small>{t('checkedAtLink')}</small>
    </div>}
    {task.kind !== 'other' && task.status !== 'verified' && <div className="task-record-control"><details><summary>{t(`recordActions.${task.kind}`)} {task.linkedRecord ? '✓' : '→'}</summary>
      <div className="task-record-guide"><span>1</span><p>{t(`recordHints.${task.kind}`)}</p><span>2</span><p>{t(canAttach ? 'recordStepTwo' : 'adminMustLink')}</p></div>
      {canAttach ? <><form action={link}>
        <input type="hidden" name="id" value={task.id}/><input type="hidden" name="version" value={task.updatedAt}/>
        <label>{t(`recordLabels.${task.kind}`)}<input name="recordKey" maxLength={300} defaultValue={task.linkedRecord?.key || ''} placeholder={t(`recordPlaceholders.${task.kind}`)} required/></label>
        <Submit label={task.linkedRecord ? t('replaceRecord') : t('checkRecord')}/>
      </form>
      {admin && task.linkedRecord && <form action={link}><input type="hidden" name="id" value={task.id}/><input type="hidden" name="version" value={task.updatedAt}/><input type="hidden" name="recordKey" value=""/><Submit label={t('unlinkRecord')}/></form>}
      </> : null}
    </details><Feedback state={linked}/></div>}
    {task.reportedAt && <small>{t('reportedAt')}: {dateTime(task.reportedAt)}</small>}
    {admin && task.status === 'verified' && task.verifiedAt && <small> · {t('verifiedAt')}: {dateTime(task.verifiedAt)}</small>}
    <div className="task-actions">
      {admin ? <>
        {path && <Link className="admin-mini-button" href={path}>{t(`kinds.${task.kind}`)} ↗</Link>}
        <form action={manage} className="task-manage"><input type="hidden" name="id" value={task.id}/><input type="hidden" name="version" value={task.updatedAt}/>
          {task.status === 'reported' && <button className="admin-mini-button" name="action" value="verify" disabled={managePending}>{t('verify')}</button>}
          {task.status !== 'open' && <><label>{task.status === 'reported' ? t('verifyOrReturnNote') : t('reviewNote')}<input name="reviewNote" maxLength={500} placeholder={t('reviewPlaceholder')}/></label>
            <button className="admin-mini-button" name="action" value="reopen" disabled={managePending} onClick={e => { if (task.status !== 'blocked' && !((e.currentTarget.form?.elements.namedItem('reviewNote') as HTMLInputElement | null)?.value.trim())) { e.preventDefault(); (e.currentTarget.form?.elements.namedItem('reviewNote') as HTMLInputElement | null)?.focus(); } }}>{t('reopen')}</button></>}
          {task.repeat && <button className="admin-mini-button" name="action" value="stopRepeat" formNoValidate disabled={managePending}>{t('stopRepeat')}</button>}
          <button className="admin-mini-button" name="action" value="archive" formNoValidate disabled={managePending} onClick={e => { if (!window.confirm(t('archiveConfirm'))) e.preventDefault(); }}>{t('remove')}</button>
        </form><Feedback state={managed}/>
        {unfinished && <details className="task-edit"><summary>{t('edit')}</summary><p>{t('reassignWarning')}</p><form action={edit} className="task-create-form">
          <input type="hidden" name="id" value={task.id}/><input type="hidden" name="version" value={task.updatedAt}/>
          <label>{t('title')}<input name="title" required maxLength={160} defaultValue={task.title}/></label>
          <label>{t('assignee')}<select name="assignee" required defaultValue={task.assignee}>
            {assignees.some(user => user.id === task.assignee) ? null : <option value={task.assignee}>{task.assigneeName}</option>}
            {assignees.map(user => <option key={user.id} value={user.id}>{user.name} · {user.role}</option>)}
          </select></label>
          <label>{t('due')}<DayInput name="dueDay" required defaultValue={task.dueDay}/></label>
          <label>{t('priority')}<select name="priority" defaultValue={task.priority}>{taskPriorities.map(priority => <option key={priority} value={priority}>{t(`priorities.${priority}`)}</option>)}</select></label>
          <label className="task-wide">{t('instructions')}<textarea name="instructions" maxLength={1000} rows={2} defaultValue={task.instructions}/></label>
          <Submit label={t('saveChanges')}/><Feedback state={edited}/>
        </form></details>}
      </> : <>
        {ownPath && <Link className="admin-mini-button" href={ownPath}>{t(`kinds.${task.kind}`)} ↗</Link>}
        {['open','blocked'].includes(task.status) && <form action={start}><input type="hidden" name="id" value={task.id}/><input type="hidden" name="version" value={task.updatedAt}/><Submit label={t('start')}/><Feedback state={started}/></form>}
        {task.status === 'reported' && <form action={report}><input type="hidden" name="id" value={task.id}/><input type="hidden" name="version" value={task.updatedAt}/><button className="admin-mini-button" name="status" value="open" disabled={reportPending}>{t('undo')}</button></form>}
        {unfinished && <form action={report} className="task-report">
          <input type="hidden" name="id" value={task.id}/><input type="hidden" name="version" value={task.updatedAt}/>
          <label className="task-note-label">{t('noteOptional')}<input name="note" maxLength={500} placeholder={t('notePlaceholder')} defaultValue={task.note}/></label>
          <label className="task-note-label">{t('evidence')}{task.requiresEvidence && !task.linkedRecord ? ' *' : ''}<input name="evidence" maxLength={300} placeholder={t('evidencePlaceholder')} defaultValue={task.evidence}/></label>
          <button className="admin-mini-button" name="status" value="reported" disabled={reportPending || !complete} title={!complete ? t('finishSteps') : undefined}>✓ {t('markDone')}</button>
          {task.status !== 'blocked' && <button className="admin-mini-button" name="status" value="blocked" formNoValidate disabled={reportPending} onClick={e => { const note = e.currentTarget.form?.elements.namedItem('note') as HTMLInputElement | null; if (!note?.value.trim()) { e.preventDefault(); note?.focus(); } }}>{t('blockedAction')}</button>}
          {task.status !== 'open' && <button className="admin-mini-button" name="status" value="open" formNoValidate disabled={reportPending}>{t('undo')}</button>}
        </form>}
        <Feedback state={reported}/>
      </>}
    </div>
  </article>;
}
export function MyTaskBoard({ active, recent, today, remaining, compact = false, allHref = '/teacher/tasks', role = 'teacher' }: { active: TaskView[]; recent: TaskView[]; today: string; remaining: number; compact?: boolean; allHref?: '/teacher/tasks' | '/admin/tasks'; role?: string }) {
  const t = useTranslations('workTasks'), locale = useLocale();
  const due = active.filter(task => task.dueDay <= today);
  const upcoming = active.filter(task => task.dueDay > today);
  return <section className="task-board" data-my-tasks>
    <div className="task-board-heading"><div><h2>{t('myTitle')}</h2><p>{t('myIntro')}</p></div><strong>{t('remaining', { count: formatNumber(remaining, locale === 'en' ? 'en' : 'bn') })}</strong></div>
    <h3>{t('dueNow')}</h3>{due.length ? due.slice(0, compact ? 5 : undefined).map(task => <TaskCard key={task.id} task={task} today={today} admin={false} role={role}/>) : <p>{t('noneDue')}</p>}
    {compact ? <><h3>{t('upcoming')}</h3>{upcoming.length ? upcoming.slice(0, 3).map(task => <TaskCard key={task.id} task={task} today={today} admin={false} role={role}/>) : <p>{t('noneUpcoming')}</p>}<Link className="admin-mini-button" href={allHref}>{t('allMyTasks')} →</Link></> : <>
      <h3>{t('upcoming')}</h3>{upcoming.length ? upcoming.map(task => <TaskCard key={task.id} task={task} today={today} admin={false} role={role}/>) : <p>{t('noneUpcoming')}</p>}
      <h3>{t('recent')}</h3>{recent.length ? recent.map(task => <TaskCard key={task.id} task={task} today={today} admin={false} role={role}/>) : <p>{t('noneRecent')}</p>}
      {(active.filter(task => task.dueDay === today).length === 50 || active.filter(task => task.dueDay < today).length === 40 || upcoming.length === 20) && <p>{t('limit')}</p>}
    </>}
  </section>;
}
export function AdminTaskList({ rows, today, assignees }: { rows: TaskView[]; today: string; assignees: Person[] }) {
  const t = useTranslations('workTasks');
  return <div className="task-list">{rows.length ? rows.map(task => <TaskCard key={task.id} task={task} today={today} admin assignees={assignees}/>) : <p>{t('none')}</p>}</div>;
}
export function TaskCreate({ assignees, today }: { assignees: Person[]; today: string }) {
  const t = useTranslations('workTasks');
  const [state, action] = useActionState(createWorkTask, initial);
  return <section className="task-board" data-task-create><h2>{t('create')}</h2><p>{t('createHint')}</p>
    <form action={action} className="task-create-form">
      <label>{t('title')}<input name="title" required maxLength={160}/></label>
      <label>{t('assignee')}<select name="assignee" required defaultValue=""><option value="">{t('selectPerson')}</option>
        {assignees.map(user => <option value={user.id} key={user.id}>{user.name} · {user.role}</option>)}
      </select></label>
      <label>{t('due')}<DayInput name="dueDay" required defaultValue={today}/></label>
      <label>{t('priority')}<select name="priority" defaultValue="normal">{taskPriorities.map(priority => <option key={priority} value={priority}>{t(`priorities.${priority}`)}</option>)}</select></label>
      <label>{t('repeat')}<select name="repeat" defaultValue="">{taskRepeats.map(repeat => <option key={repeat} value={repeat}>{t(`repeats.${repeat || 'none'}`)}</option>)}</select><small>{t('repeatHint')}</small></label>
      <label>{t('kind')}<select name="kind" defaultValue="other">{taskKinds.map(kind => <option key={kind} value={kind}>{t(`kinds.${kind}`)}</option>)}</select></label>
      <label className="task-check"><input type="checkbox" name="requiresEvidence" defaultChecked/>{t('requireEvidence')}</label>
      <label className="task-wide">{t('instructions')}<textarea name="instructions" maxLength={1000} rows={3}/></label>
      <label className="task-wide">{t('checklistLines')}<textarea name="steps" maxLength={1000} rows={3} placeholder={t('checklistPlaceholder')}/></label>
      <Submit label={t('assign')} primary/><Feedback state={state}/>
    </form>
  </section>;
}
