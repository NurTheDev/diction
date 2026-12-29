'use client';
import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { PartyPopper, Plus, Target } from 'lucide-react';
import { closeGoal, setGoal } from '@/actions/student-goals';
import { useRouter } from '@/i18n/navigation';
import { formatNumber, type Digits } from '@/lib/admin/format';
import { MAX_GOALS, type GoalState } from '@/lib/portal/goals';

type Shown = GoalState & { id: string; name: string; from: number; full: number; target: number };
type Choice = { subject: string; name: string; obtained: number; full: number };

/** Up to three marks a student wants to reach. Each new published exam moves the bar by itself. */
export function MyGoals({ goals, choices, digits }: { goals: Shown[]; choices: Choice[]; digits: Digits }) {
  const t = useTranslations('studentGoals'), router = useRouter(), number = (value: number) => formatNumber(value, digits);
  const [open, setOpen] = useState(false), [subject, setSubject] = useState(choices[0]?.subject || ''), [failed, setFailed] = useState(false), [busy, start] = useTransition();
  const chosen = choices.find((row) => row.subject === subject) || choices[0], usual = chosen ? Math.min(chosen.full, Math.floor(chosen.obtained) + Math.max(1, Math.round(chosen.full * 0.1))) : 0, [wish, setWish] = useState<number | null>(null), target = wish ?? usual;
  const run = (work: () => Promise<boolean>) => start(async () => { const ok = await work().catch(() => false); setFailed(!ok); if (ok) { setOpen(false); setWish(null); router.refresh(); } });
  return <section className="ph-panel" data-my-goals>
    <header className="ph-panel-head"><div className="ph-panel-title"><span className="ph-panel-icon" aria-hidden="true"><Target size={17} /></span><h2>{t('title')}</h2></div></header>
    {goals.map((goal) => <div key={goal.id} className="goal" data-goal={goal.reached ? 'reached' : 'open'}>
      <p><strong>{goal.name}</strong><span>{t(goal.reached ? 'reached' : 'line', { now: number(goal.now), target: number(goal.target), full: number(goal.full) })}</span>{goal.reached && <PartyPopper size={18} aria-hidden="true" />}</p>
      <span className="goal-bar" role="img" aria-label={t('line', { now: number(goal.now), target: number(goal.target), full: number(goal.full) })}><i style={{ width: `${Math.min(100, goal.now / goal.full * 100)}%` }} /><b style={{ left: `${goal.target / goal.full * 100}%` }} /></span>
      <small>{goal.best === null ? t('waiting', { from: number(goal.from) }) : t('since', { from: number(goal.from) })} <button type="button" disabled={busy} onClick={() => run(() => closeGoal(goal.id))}>{t(goal.reached ? 'finish' : 'drop')}</button></small></div>)}
    {!goals.length && !open && <p className="ph-help">{t('help')}</p>}
    {open && chosen ? <form className="leave-form" onSubmit={(event) => { event.preventDefault(); run(() => setGoal(chosen.subject, target)); }}>
      <label>{t('subject')}<select className="admin-input" value={chosen.subject} onChange={(event) => { setSubject(event.target.value); setWish(null); }}>{choices.map((row) => <option key={row.subject} value={row.subject}>{t('choice', { name: row.name, obtained: number(row.obtained), full: number(row.full) })}</option>)}</select></label>
      <label>{t('want', { mark: number(target), full: number(chosen.full) })}<input type="range" min={Math.floor(chosen.obtained) + 1} max={chosen.full} value={target} onChange={(event) => setWish(Number(event.target.value))} data-goal-wish /></label>
      <div className="leave-chips"><button type="submit" className="button button-navy" disabled={busy} data-goal-save>{t('save')}</button><button type="button" className="admin-mini-button" onClick={() => setOpen(false)}>{t('cancel')}</button></div></form>
      : goals.length < MAX_GOALS && choices.length > 0 && <button type="button" className="admin-mini-button" onClick={() => setOpen(true)} data-goal-new><Plus size={16} aria-hidden="true" />{t('add')}</button>}
    {failed && <p className="leave-bad" role="alert">{t('failed')}</p>}
  </section>;
}
