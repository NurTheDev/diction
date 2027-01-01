'use client';
import { startTransition, useActionState, useState, useEffect } from 'react';
import {useRouter} from '@/i18n/navigation';
import { useTranslations } from 'next-intl';
import { saveRollAction, type RollState } from '@/actions/center-attendance';
import { formatNumber } from '@/lib/admin/format';
import type { RollSheet } from '@/lib/attendance/data';
import type { RollStatus } from '@/lib/attendance/rules';
import {initialRollMarks} from '@/lib/attendance/roll-draft';
import {StudentQuickPreview} from '@/components/admin/students/student-quick-preview';

const STATUSES: RollStatus[] = ['present', 'absent', 'late'];
const idle: RollState = { status: 'idle' };

/**
 * One class, one day. Each student is three real radio buttons (works with a keyboard and a screen reader,
 * and posts as an ordinary form). A new editable roll starts present for eligible students; on a saved
 * roll every recorded mark stays unchanged. "Mark all present" only fills unmarked additions.
 */
export function RollCallForm({ sheet, section, editable, locale }: { sheet: RollSheet; section: 'admin' | 'teacher'; editable: boolean; locale: string }) {
  const t = useTranslations('attendance');
  const router=useRouter();
  const [state, action, pending] = useActionState(saveRollAction, idle);
  useEffect(()=>{if(state.status==='ok')router.refresh()},[state,router]);
  const [marks, setMarks] = useState<Record<string, RollStatus | null>>(() => initialRollMarks(sheet.students,sheet.revision,editable));
  const markable = sheet.students.filter((s) => !s.onHold);
  const digits = (value: number) => formatNumber(value, locale === 'en' ? 'en' : 'bn');
  const count = (status: RollStatus) => markable.filter((s) => marks[s.id] === status).length;
  const unmarked = markable.filter((s) => !marks[s.id]).length;
  const revision = state.status === 'ok' && state.revision !== undefined ? state.revision : sheet.revision;
  const name = (s: RollSheet['students'][number]) => (locale === 'en' && s.name.en) || s.name.bn;

  if (!sheet.students.length) return <p className="portal-empty" data-roll-empty>{t('noStudents')}</p>;
  return (
    // Submitted by hand, not as `action={...}`: React resets a form after its action, which would clear the radios
    // the state still shows, so a second save in a row would post no marks.
    <form className="roll-form" data-roll-form
      onSubmit={(e) => { e.preventDefault(); const data = new FormData(e.currentTarget); startTransition(() => action(data)); }}>
      <input type="hidden" name="classId" value={sheet.classId} />
      <input type="hidden" name="day" value={sheet.day} />
      <input type="hidden" name="revision" value={revision} />
      <input type="hidden" name="section" value={section} />
      {editable&&sheet.revision<0&&<p className="roll-note" data-roll-exception-help>{t('exceptionHelp')}</p>}
      {editable&&sheet.revision<0&&markable.some(s=>s.leave)&&<p className="roll-note">{t('toldHelp')}</p>}
      <div className="roll-head">
        <p className="roll-summary" aria-live="polite">
          {t('summary', { present: digits(count('present')), absent: digits(count('absent')), late: digits(count('late')), unmarked: digits(unmarked) })}
        </p>
        {editable && <button type="button" className="admin-mini-button" data-roll-all-present
          onClick={() => setMarks((m) => Object.fromEntries(Object.entries(m).map(([id, v]) => [id, v ?? (markable.some((s) => s.id === id) ? 'present' : null)])))}>
          {t('allPresent')}
        </button>}
      </div>
      <ol className="roll-list">
        {sheet.students.map((s) => (
          <li key={s.id} className={`roll-row${s.onHold ? ' is-hold' : ''}`} data-roll-row={s.id}>
            <span className="roll-name">{s.roll && <small>{s.roll}</small>}<StudentQuickPreview kind="student" id={s.id} language={locale==='en'?'en':'bn'} digits={locale==='en'?'en':'bn'}>{name(s)}</StudentQuickPreview>{s.leave && <small className="roll-told" data-roll-told={s.leave.reason}>{t('toldLeave', { reason: t(`reason.${s.leave.reason}`) })}{s.leave.note && `, ${s.leave.note}`}</small>}</span>
            {s.onHold ? <span className="roll-hold">{t('onHold')}</span> : (
              <fieldset className="roll-choices" disabled={!editable}>
                <legend className="sr-only">{name(s)}</legend>
                {STATUSES.map((status) => (
                  <label key={status} className={`roll-choice roll-${status}`}>
                    <input type="radio" name={`mark:${s.id}`} value={status} checked={marks[s.id] === status}
                      onChange={() => setMarks((m) => ({ ...m, [s.id]: status }))} />
                    <span>{t(status)}</span>
                  </label>
                ))}
              </fieldset>
            )}
          </li>
        ))}
      </ol>
      {editable ? (
        <div className="roll-foot">
          <button className="button button-navy" disabled={pending} data-roll-save>{pending ? t('saving') : t('save')}</button>
          {state.status === 'ok' && <p role="status" className="roll-ok">{t('saved', { count: state.marked ?? 0 })}</p>}
          {state.status === 'error' && <p role="alert" className="roll-error">{t(`errors.${state.code || 'FAILED'}` as 'errors.FAILED')}</p>}
        </div>
      ) : <p className="roll-note">{t('readOnly')}</p>}
    </form>
  );
}
