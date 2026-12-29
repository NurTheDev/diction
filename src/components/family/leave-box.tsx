'use client';
import { useState, useTransition } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { CalendarX, Check } from 'lucide-react';
import { useRouter } from '@/i18n/navigation';
import { sendLeave, takeBackLeave } from '@/actions/family-class';
import { DayField } from '@/components/admin/popover';
import { shortDate } from '@/components/admin/list-dates';
import { LEAVE_AHEAD, LEAVE_LONGEST, LEAVE_REASONS, type LeaveReason } from '@/lib/family/leave-rules';
import type { FamilyLeave } from '@/lib/family/leave';

const plus = (day: string, by: number) => new Date(Date.parse(`${day}T00:00:00Z`) + by * 86_400_000).toISOString().slice(0, 10);

/** One tap for the usual case: today, and why. Another day or a longer time is one more tap. */
export function LeaveBox({ student, name, today, leaves }: { student: string; name: string; today: string; leaves: FamilyLeave[] }) {
  const t = useTranslations('familyClass'), router = useRouter(), language = useLocale() === 'en' ? 'en' : 'bn';
  const [open, setOpen] = useState(false), [when, setWhen] = useState<'today' | 'tomorrow' | 'days'>('today'), [from, setFrom] = useState(today), [to, setTo] = useState(today);
  const [reason, setReason] = useState<LeaveReason | ''>(''), [note, setNote] = useState(''), [answer, setAnswer] = useState<'sent' | 'failed' | ''>(''), [busy, start] = useTransition();
  const days: [string, string] = when === 'today' ? [today, today] : when === 'tomorrow' ? [plus(today, 1), plus(today, 1)] : [from, to < from ? from : to];
  const date = (day: string) => day === today ? t('today') : shortDate(day, language, language);
  const send = () => start(async () => {
    const ok = !!reason && await sendLeave({ student, from: days[0], to: days[1], reason, note }).catch(() => false);
    setAnswer(ok ? 'sent' : 'failed');
    if (ok) { setOpen(false); setReason(''); setNote(''); setWhen('today'); router.refresh(); }
  });
  return <div className="leave-box" data-leave-box={student}>
    {leaves.map((leave) => <p key={leave.id} className="leave-said" data-leave={leave.id}>
      <CalendarX size={17} aria-hidden="true" /><span><strong>{t('leaveSaid', { days: leave.from === leave.to ? date(leave.from) : `${date(leave.from)} – ${date(leave.to)}` })}</strong> {t(`reason.${leave.reason}`)}{leave.note && `, ${leave.note}`}</span>
      <button type="button" className="admin-mini-button" disabled={busy} onClick={() => start(async () => { const ok = await takeBackLeave(leave.id).catch(() => false); setAnswer(ok ? '' : 'failed'); if (ok) router.refresh(); })} data-leave-cancel>{t('willCome')}</button></p>)}
    {!open ? <button type="button" className="admin-mini-button" onClick={() => { setOpen(true); setAnswer(''); }} data-leave-open><CalendarX size={17} aria-hidden="true" />{t('leaveAsk')}</button>
      : <form className="leave-form" onSubmit={(event) => { event.preventDefault(); send(); }}>
        <strong>{t('leaveTitle', { name })}</strong>
        <div className="leave-chips" role="group" aria-label={t('when')}>{(['today', 'tomorrow', 'days'] as const).map((key) => <button key={key} type="button" aria-pressed={when === key} onClick={() => setWhen(key)} data-leave-when={key}>{t(key === 'days' ? 'otherDays' : key)}</button>)}</div>
        {when === 'days' && <div className="leave-days">
          <label>{t('from')}<DayField name="from" value={from} min={today} max={plus(today, LEAVE_AHEAD)} placeholder={t('from')} clearLabel="" digits={language} language={language} required onChange={(day) => { if (day) { setFrom(day); if (to < day) setTo(day); } }} /></label>
          <label>{t('to')}<DayField key={from} name="to" value={to} min={from} max={plus(from, LEAVE_LONGEST - 1)} placeholder={t('to')} clearLabel="" digits={language} language={language} required onChange={(day) => { if (day) setTo(day); }} /></label></div>}
        <div className="leave-chips" role="group" aria-label={t('why')}>{LEAVE_REASONS.map((key) => <button key={key} type="button" aria-pressed={reason === key} onClick={() => setReason(key)} data-leave-reason={key}>{t(`reason.${key}`)}</button>)}</div>
        <label>{t('note')}<input className="admin-input" value={note} maxLength={200} onChange={(event) => setNote(event.target.value)} /></label>
        <div className="leave-chips"><button type="submit" className="button button-navy" disabled={busy || !reason} data-leave-send>{t('send')}</button>
          <button type="button" className="admin-mini-button" onClick={() => setOpen(false)}>{t('close')}</button></div>
      </form>}
    {answer && <p role="status" className={answer === 'sent' ? 'leave-ok' : 'leave-bad'}>{answer === 'sent' && <Check size={16} aria-hidden="true" />}{t(answer === 'sent' ? 'leaveSent' : 'failed')}</p>}
  </div>;
}
