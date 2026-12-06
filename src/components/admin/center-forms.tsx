'use client';

import { startTransition, useActionState, useEffect, useState, type ChangeEvent } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { BanglaDate } from './bangla-date';
import { createCenterStudent, updateCenterStudent, type CenterActionState } from '@/actions/center-students';
import { ClassEditorForm, newClassDraft, type TeacherOption } from './class-management';
import { StudentCredentialsCard } from './student-credentials';
import { formatNumber, type Digits } from '@/lib/admin/format';

const initial: CenterActionState = { status: 'idle' };

/* F-07 · the price a class advertises travels with the class, so an enrolment that picks a class picks
   up its fee instead of asking the operator to remember it. `feeFree` is the other half of a zero (F-16):
   a class the centre runs for free starts its students at zero taka, and a class nobody has priced leaves
   the box to the operator. */
export type ClassChoice = {
  id: string;
  name: string;
  year: number;
  shift: string;
  monthlyFee: number;
  feeFree: boolean;
};
export type StudentValue = {
  id: string;
  revision: string;
  version: number;
  nameBn: string;
  nameEn: string;
  email?: string;
  roll: string;
  school: string;
  guardianName: string;
  guardianPhone: string;
  studentPhone: string;
  altPhone: string;
  address: string;
  admissionDate: string;
  notes: string;
};

/**
 * S2 · F-04 — "create a class" is the one class editor opened on an empty class.
 * Kept as the same `ClassEditorForm` the board's sheet and the list's fold render, posting to the same
 * action: a class made from this page is a class made whole.
 */
export function CenterClassForm({
  year,
  digits,
  teacherOptions,
}: {
  year: number;
  digits: Digits;
  teacherOptions?: TeacherOption[];
}) {
  const t = useTranslations('center');
  return (
    <details className="admin-panel center-class-box" data-class-create>
      <summary>
        <strong>{t('createClass')}</strong>
      </summary>
      <p className="admin-help">{t('newClassHelp')}</p>
      <ClassEditorForm
        draft={newClassDraft(year)}
        isNew
        year={year}
        digits={digits}
        teacherOptions={teacherOptions || []}
        variant="inline"
      />
    </details>
  );
}

export function CenterStudentForm({
  classes,
  year,
  month,
  today,
  digits,
  item,
  presetClassId,
}: {
  classes: ClassChoice[];
  year: number;
  month: number;
  today: string;
  digits: Digits;
  item?: StudentValue;
  /** Group 3: the class the form is standing in, already chosen when it opens. */
  presetClassId?: string;
}) {
  const t = useTranslations('center'),
    [state, action, pending] = useActionState(item ? updateCenterStudent : createCenterStudent, initial),
    [values, setValues] = useState<Record<string, string>>({
      nameBn: item?.nameBn || '',
      nameEn: item?.nameEn || '',
      email: item?.email || '',
      classGroup: presetClassId || '',
      guardianName: item?.guardianName || '',
      guardianPhone: item?.guardianPhone || '',
      studentPhone: item?.studentPhone || '',
      altPhone: item?.altPhone || '',
      school: item?.school || '',
      roll: item?.roll || '',
      address: item?.address || '',
      admissionDate: item?.admissionDate || today,
      startYear: String(year),
      startMonth: String(month),
      monthlyFee: '',
      notes: item?.notes || '',
    });
  const bind = (key: string) => ({
    name: key,
    value: values[key],
    onChange: (
      e: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>,
    ) => setValues((v) => ({ ...v, [key]: e.target.value })),
  });
  const names = t.raw('monthNames') as string[];
  const bad = (name: string) => state.fields?.includes(name) || undefined;

  /* F-07 · picking a class fills the fee box with that class's advertised price; the operator may still
     change it, because one student's fee is theirs and not the class's. */
  const feeOf = (id: string): string => {
    const chosen = classes.find((entry) => entry.id === id);
    if (!chosen) return '';
    return chosen.monthlyFee > 0 ? String(chosen.monthlyFee) : chosen.feeFree ? '0' : '';
  };
  const pickClass = (id: string): void =>
    setValues((current) => ({
      ...current,
      classGroup: id,
      monthlyFee: feeOf(id) || current.monthlyFee,
    }));

  /* The hub's own enrolment form opens with its class already chosen, so the price is in the box before
     anybody touches it — which is a mount, not a pick, and runs once. */
  const [priced, setPriced] = useState(!presetClassId);
  useEffect(() => {
    if (priced || !presetClassId) return;
    setPriced(true);
    const fee = feeOf(presetClassId);
    if (fee) setValues((current) => (current.monthlyFee ? current : { ...current, monthlyFee: fee }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [priced, presetClassId]);

  let feedback = '';
  if (state.status !== 'idle') {
    if (state.status === 'ok') feedback = item ? t('editSaved') : t('saved');
    else if (state.status === 'duplicate') feedback = t('duplicate');
    else if (state.status === 'conflict')
      feedback = state.fields?.includes('email') ? t('account.emailTaken') : t('conflict');
    else if (state.status === 'invalid') feedback = t('invalid');
    else feedback = t('failure');
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
      className="admin-edit center-student-form"
      data-enroll-class={presetClassId || undefined}>
      <p className="admin-help">{t('required')}</p>
      {item && (
        <>
          <input type="hidden" name="id" value={item.id} />
          <input type="hidden" name="revision" value={item.revision} />
          <input type="hidden" name="version" value={item.version} />
          <p className="admin-help">{t('editHint')}</p>
        </>
      )}

      <label>
        {t('nameBn')} *
        <input className="admin-input" {...bind('nameBn')} aria-invalid={bad('nameBn')} required maxLength={120} />
      </label>
      <label>
        {t('nameEn')}
        <input className="admin-input" {...bind('nameEn')} maxLength={120} />
      </label>
      <label>
        {t('account.emailLabel')}
        <input
          className="admin-input"
          type="email"
          {...bind('email')}
          maxLength={254}
          autoComplete="off"
          placeholder="student@example.com"
          aria-describedby="center-email-help"
          aria-invalid={bad('email')}
        />
        <small id="center-email-help" className="admin-help">
          {t('account.emailHelp')}
        </small>
      </label>
      {!item && (
        <label>
          {t('class')} *
          <select
            className="admin-select"
            {...bind('classGroup')}
            onChange={(event) => pickClass(event.target.value)}
            required
            aria-invalid={bad('classGroup')}
            data-enroll-class-select>
            <option value="" disabled>
              {t('classRequired')}
            </option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} {c.shift} · {formatNumber(c.year, digits)}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        {t('guardian')} *
        <input className="admin-input" {...bind('guardianName')} required maxLength={120} aria-invalid={bad('guardianName')} />
      </label>
      <label>
        {t('guardianPhone')} *
        <input
          className="admin-input"
          {...bind('guardianPhone')}
          required
          inputMode="tel"
          maxLength={30}
          aria-describedby="center-phone-help"
          aria-invalid={bad('guardianPhone')}
        />
      </label>
      <small id="center-phone-help">{t('phoneHelp')}</small>
      <label>
        {t('studentPhone')}
        <input className="admin-input" {...bind('studentPhone')} inputMode="tel" maxLength={30} aria-invalid={bad('studentPhone')} />
      </label>
      <label>
        {t('altPhone')}
        <input className="admin-input" {...bind('altPhone')} inputMode="tel" maxLength={30} aria-invalid={bad('altPhone')} />
      </label>
      <label>
        {t('school')}
        <input className="admin-input" {...bind('school')} maxLength={160} />
      </label>
      <label>
        {t('roll')}
        <input className="admin-input" {...bind('roll')} maxLength={40} />
      </label>
      <label>
        {t('address')}
        <textarea className="admin-textarea" {...bind('address')} maxLength={500} />
      </label>
      <label>
        {t('admissionDate')} *
        <BanglaDate
          name="admissionDate"
          value={values.admissionDate}
          onChange={(v) => setValues((x) => ({ ...x, admissionDate: v }))}
          required
        />
      </label>
      {!item && (
        <>
          <label>
            {t('startYear')} *
            <input className="admin-input" {...bind('startYear')} inputMode="numeric" required aria-invalid={bad('startYear')} />
          </label>
          <label>
            {t('startMonth')} *
            <select className="admin-select" {...bind('startMonth')} required>
              {names.map((n, i) => (
                <option key={n} value={i + 1}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('monthlyFee')} *
            <input
              className="admin-input"
              {...bind('monthlyFee')}
              inputMode="numeric"
              required
              data-enroll-fee
              placeholder={t('feeNotSet')}
              aria-invalid={bad('monthlyFee')}
            />
            <small className="admin-help">
              {t('feeFromClass')} {t('feeFreeHint')}
            </small>
          </label>
        </>
      )}
      <label>
        {t('notes')}
        <textarea className="admin-textarea" {...bind('notes')} maxLength={3000} />
      </label>
      {!item && <p className="admin-help center-account-hint">{t('account.autoCreateHint')}</p>}
      {state.status === 'duplicate' && (
        <label className="admin-check">
          <input type="checkbox" name="acceptDuplicate" /> {t('acceptDuplicate')}
        </label>
      )}
      <button className="button button-navy" disabled={pending || state.status === 'ok' || (!item && !classes.length)}>
        {pending ? t('saving') : item ? t('saveChanges') : t('save')}
      </button>
      {state.status !== 'idle' && (
        <div role={state.status === 'ok' ? 'status' : 'alert'} className={`admin-feedback ${state.status === 'ok' ? '' : 'error'}`}>
          {feedback}
          {state.status === 'invalid' && state.fields?.length
            ? ` (${state.fields.map((f) => t(f === 'guardianName' ? 'guardian' : f === 'classGroup' ? 'class' : f === 'email' ? 'account.emailLabel' : f)).join(', ')})`
            : ''}
          {state.status === 'ok' && state.studentId && !state.credentials && (
            <>
              {' '}
              <Link className="text-link" href={`/admin/students/${state.studentId}`}>
                {t('view')} →
              </Link>
            </>
          )}
        </div>
      )}
      {state.status === 'ok' && state.credentials && (
        <StudentCredentialsCard
          credentials={state.credentials}
          studentName={values.nameEn || values.nameBn}
          profileHref={state.studentId ? `/admin/students/${state.studentId}` : undefined}
        />
      )}
    </form>
  );
}
