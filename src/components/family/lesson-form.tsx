'use client';
import { useState, useTransition } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Check } from 'lucide-react';
import { useRouter } from '@/i18n/navigation';
import { saveLesson } from '@/actions/family-class';
import { shortDate } from '@/components/admin/list-dates';
import { formatDigits } from '@/lib/admin/format';
import type { LessonSlot } from '@/lib/lessons/data';

function OneLesson({ slot, classId, day }: { slot: LessonSlot; classId: string; day: string }) {
  const t = useTranslations('familyClass'), router = useRouter(), language = useLocale() === 'en' ? 'en' : 'bn';
  const [text, setText] = useState(slot.text), [saved, setSaved] = useState(slot.text), [subject, setSubject] = useState(''), [failed, setFailed] = useState(false), [busy, start] = useTransition();
  const name = (language === 'en' && slot.subjectEn) || slot.subjectBn, done = !!saved && saved === text.trim();
  return <form className="lesson-form" data-lesson-slot={slot.slot} onSubmit={(event) => { event.preventDefault(); start(async () => {
    const ok = await saveLesson({ classGroup: classId, day, slot: slot.slot, subject, text }).catch(() => false);
    setFailed(!ok); if (ok) { setSaved(text.trim()); if (!slot.slot) { setText(''); setSubject(''); setSaved(''); } router.refresh(); } }); }}>
    {slot.slot ? <strong>{name}{slot.start && <small>{formatDigits(`${slot.start}–${slot.end}`, language)}</small>}</strong>
      : <label>{t('subject')}<input className="admin-input" value={subject} maxLength={80} required onChange={(event) => setSubject(event.target.value)} /></label>}
    <label>{t('taughtWhat')}<textarea className="admin-input" rows={2} maxLength={500} required value={text} placeholder={t('taughtHint')} onChange={(event) => setText(event.target.value)} data-lesson-text /></label>
    {slot.last && <p className="lesson-last">{t('lastTime', { day: shortDate(slot.last.day, language, language), text: slot.last.text })}
      {!text && <button type="button" className="admin-mini-button" onClick={() => setText(slot.last!.text)}>{t('useAgain')}</button>}</p>}
    <div className="leave-chips"><button type="submit" className="button button-navy" disabled={busy || !text.trim() || done} data-lesson-save>{t(saved ? 'saveChange' : 'save')}</button>
      {done && <span className="leave-ok" role="status"><Check size={16} aria-hidden="true" />{t('familiesSee')}</span>}{failed && <span className="leave-bad" role="alert">{t('failed')}</span>}</div>
  </form>;
}

export function LessonForms({ slots, classId, day }: { slots: LessonSlot[]; classId: string; day: string }) {
  const rows = slots.length ? slots : [{ slot: '', start: '', end: '', subjectBn: '', subjectEn: '', text: '', last: null }];
  // A class without a routine: what is written stays, and one empty line waits for the next subject.
  return <>{(slots.length && slots.every((row) => !row.start) ? [...rows, { slot: '', start: '', end: '', subjectBn: '', subjectEn: '', text: '', last: null }] : rows)
    .map((slot) => <OneLesson key={`${classId}:${day}:${slot.slot}`} slot={slot} classId={classId} day={day} />)}</>;
}
