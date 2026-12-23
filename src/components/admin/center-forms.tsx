'use client';

import {classNameYear,classShiftText} from '@/lib/classes/class-shared';
import {SuggestInput} from '@/components/admin/suggest-input';
import {SCHOOLS} from '@/lib/suggest/reference-lists';
import {loadSavedNames} from '@/components/admin/saved-name-loader';
import { startTransition, useActionState, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { BanglaDate } from './bangla-date';
import { createCenterStudent, updateCenterStudent, type CenterActionState } from '@/actions/center-students';
import { ClassEditorForm, newClassDraft, type TeacherOption } from './class-management';
import { StudentGroupFields } from './student-group-fields';
import type { GroupChoice, SubjectPlan } from '@/lib/exams/subject-groups';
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
  shifts?: string[];
  monthlyFee: number;
  feeFree: boolean;
  /** Class 9 and up: the form asks Science, Commerce or Arts. */
  splits?: boolean;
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
  dob?: string;
  guardianName: string;
  guardianPhone: string;
  studentPhone: string;
  altPhone: string;
  address: string;
  admissionDate: string;
  examShift?: string;
  notes: string;
  groups?: GroupChoice;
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

/** F-07: the price a class advertises ('' when unpriced, '0' when explicitly free). */
function classFee(classes: ClassChoice[], id: string): string {
  const chosen = classes.find((entry) => entry.id === id);
  if (!chosen) return '';
  return chosen.monthlyFee > 0 ? String(chosen.monthlyFee) : chosen.feeFree ? '0' : '';
}

/** A visitor being admitted. `batches` names the teaching batch each class will put the student in. */
export type LeadPrefill = {
  id: string;
  trial: boolean;
  /** The student this visitor already became, or ''. */
  student: string;
  name: string;
  guardianName: string;
  guardianPhone: string;
  school: string;
  shift: string;
  group: string;
  classGroup: string;
  batches: Record<string, string>;
};

type EnrolCarry = {
  classGroup: string;
  monthlyFee: string;
  admissionDate: string;
  startYear: string;
  startMonth: string;
  examShift?: string;
};

export function CenterStudentForm(props: {
  classes: ClassChoice[];
  year: number;
  month: number;
  today: string;
  digits: Digits;
  item?: StudentValue;
  /** Group 3: the class the form is standing in, already chosen when it opens. */
  presetClassId?: string;
  /** UX-D: pre-fill the student's name when arriving from an empty workspace search. */
  initialName?: string;
  sourceLead?:LeadPrefill;
  sourceAdmission?:{id:string;name:string;guardianName:string;guardianPhone:string;school:string;dob?:string;grade:string;suggestedClassIds:string[];status:string};
  shiftChoices?: string[];
  /** The subject list of each group. Left out for a class that has no groups. */
  plan?: SubjectPlan;
}) {
  /* UX-D · "Add another student" remounts the action state while keeping class, fee and start date,
     so enrolling siblings or a queue of new admissions only re-types who the child is. */
  const [epoch, setEpoch] = useState(0);
  const [carry, setCarry] = useState<EnrolCarry | null>(null);
  return (
    <CenterStudentFormBody
      key={epoch}
      {...props}
      carry={carry}
      onAddAnother={(keep) => {
        setCarry(keep);
        setEpoch((n) => n + 1);
      }}
    />
  );
}

function CenterStudentFormBody({
  classes,
  year,
  month,
  today,
  digits,
  item,
  presetClassId,
  initialName,
  sourceLead,
  sourceAdmission,
  shiftChoices,
  plan,
  carry,
  onAddAnother,
}: {
  classes: ClassChoice[];
  year: number;
  month: number;
  today: string;
  digits: Digits;
  item?: StudentValue;
  presetClassId?: string;
  initialName?: string;
  sourceLead?:LeadPrefill;
  sourceAdmission?:{id:string;name:string;guardianName:string;guardianPhone:string;school:string;dob?:string;grade:string;suggestedClassIds:string[];status:string};
  shiftChoices?: string[];
  plan?: SubjectPlan;
  carry: EnrolCarry | null;
  onAddAnother: (keep: EnrolCarry) => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const onlyClass = !item && !sourceAdmission && classes.length === 1 ? classes[0].id : '';
  const firstClass = carry?.classGroup || presetClassId || onlyClass;
  /* A class of a later year starts in its own January, as the year-end move does. Otherwise a class that
     begins next January would be billed for this December. */
  const startOf = (id: string) => {
    const classYear = classes.find((entry) => entry.id === id)?.year || 0;
    return classYear > year ? { startYear: String(classYear), startMonth: '1' } : { startYear: String(year), startMonth: String(month) };
  };
  /* The only shift a class runs, or the one the visitor asked for when the class runs it. */
  const shiftOf = (id: string): string => {
    const shifts = classes.find((entry) => entry.id === id)?.shifts || [];
    if (shifts.length === 1) return shifts[0] === 'general' ? '' : shifts[0];
    return sourceLead && shifts.includes(sourceLead.shift) ? sourceLead.shift : '';
  };
  const t = useTranslations('center'),classAdmin=useTranslations('classAdmin'),
    [state, action, pending] = useActionState(item ? updateCenterStudent : createCenterStudent, initial),
    [values, setValues] = useState<Record<string, string>>({
      nameBn: item?.nameBn || sourceLead?.name || sourceAdmission?.name || initialName || '',
      // The Bangla name is required, so a name typed in English goes in both boxes.
      nameEn: item?.nameEn || (sourceLead && !/[\u0980-\u09ff]/.test(sourceLead.name) ? sourceLead.name : ''),
      email: item?.email || '',
      classGroup: firstClass,
      examShift:item?.examShift||carry?.examShift||shiftOf(firstClass),
      guardianName: item?.guardianName || sourceLead?.guardianName || sourceAdmission?.guardianName || '',
      guardianPhone: item?.guardianPhone || sourceLead?.guardianPhone || sourceAdmission?.guardianPhone || '',
      studentPhone: item?.studentPhone || '',
      altPhone: item?.altPhone || '',
      school: item?.school || sourceLead?.school || sourceAdmission?.school || '',
      dob: item?.dob || sourceAdmission?.dob || '',
      roll: item?.roll || '',
      address: item?.address || '',
      admissionDate: item?.admissionDate || carry?.admissionDate || today,
      startYear: carry?.startYear || startOf(firstClass).startYear,
      startMonth: carry?.startMonth || startOf(firstClass).startMonth,
      monthlyFee: item ? '' : carry?.monthlyFee ?? classFee(classes, firstClass),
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
  const feeOf = (id: string): string => classFee(classes, id);
  const pickClass = (id: string): void =>
    setValues((current) => ({
      ...current,
      classGroup: id,
      examShift: shiftOf(id),
      monthlyFee: feeOf(id),
      // A start month typed by hand stays, unless the new class begins in another year.
      ...(startOf(current.classGroup).startYear === startOf(id).startYear ? {} : startOf(id)),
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

  useEffect(() => {
    if (state.status === 'ok') formRef.current?.dispatchEvent(new Event('admin:form-saved', {bubbles: true}));
  }, [state]);

  let feedback = '';
  if (state.status !== 'idle') {
    if (state.status === 'ok') feedback = item ? t('editSaved') : t('saved');
    else if (state.status === 'duplicate') feedback = t('duplicate');
    else if (state.status === 'conflict')
      feedback = state.fields?.includes('sourceLead') ? t('trialChanged') : state.fields?.includes('sourceAdmission') ? t('admissionChanged') : state.fields?.includes('email') ? t('account.emailTaken') : t('conflict');
    else if (state.status === 'invalid') feedback = t('invalid');
    else feedback = t('failure');
  }

  /* These same boxes stand in the sections below, or fold under "More details" when a visitor is admitted. */
  const loginFields = (
    <>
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
      <label>
        {t('roll')}
        <input className="admin-input" {...bind('roll')} maxLength={40} autoComplete="off" />
      </label>
    </>
  );
  const otherPhones = (
    <>
      <label>
        <span className="csf-label-row">
          <span>{t('studentPhone')}</span>
          {values.guardianPhone.trim() && values.studentPhone !== values.guardianPhone && (
            <button
              type="button"
              className="csf-inline-chip"
              onClick={() => setValues((v) => ({ ...v, studentPhone: v.guardianPhone }))}>
              {t('sameAsGuardian')}
            </button>
          )}
        </span>
        <input className="admin-input" {...bind('studentPhone')} inputMode="tel" maxLength={30} autoComplete="off" aria-invalid={bad('studentPhone')} />
      </label>
      <label>
        {t('altPhone')}
        <input className="admin-input" {...bind('altPhone')} inputMode="tel" maxLength={30} autoComplete="off" aria-invalid={bad('altPhone')} />
      </label>
    </>
  );
  const admissionDay = (
    <>
      <label>
        {t('admissionDate')} *
        <BanglaDate
          name="admissionDate"
          value={values.admissionDate}
          onChange={(v) => setValues((x) => ({ ...x, admissionDate: v }))}
          required
        />
      </label>
    </>
  );
  const aboutFields = (
    <>
      <label>
        {t('dob')}
        <BanglaDate name="dob" value={values.dob} onChange={(v) => setValues((x) => ({ ...x, dob: v }))} />
      </label>
      <label>
        {t('address')}
        <textarea className="admin-textarea" rows={2} {...bind('address')} maxLength={500} />
      </label>
      <label className="csf-full">
        {t('notes')}
        <textarea className="admin-textarea" rows={2} {...bind('notes')} maxLength={3000} />
      </label>
    </>
  );
  const moreBad = ['email', 'roll', 'studentPhone', 'altPhone', 'admissionDate', 'dob', 'address', 'notes'].some(bad);
  const joining = sourceLead && classes.find((entry) => entry.id === values.classGroup);

  return (
    <form
      ref={formRef}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
      className="admin-edit center-student-form"
      data-enroll-class={presetClassId || undefined}>
      <p className="admin-help csf-full">{t('required')}</p>
      {sourceLead&&!item&&<><input type="hidden" name="sourceLead" value={sourceLead.id}/><p className="notice-box csf-full">{t(sourceLead.trial?'trialPrefill':'visitorPrefill')}</p>
        {sourceLead.student&&state.status!=='ok'&&<p className="notice-box csf-full" data-lead-already-student>{t('leadAlreadyStudent')} <Link href={`/admin/students/${sourceLead.student}`}>{t('view')} →</Link></p>}
        {joining&&<p className="csf-full csf-joining" data-joining>{t('joining',{
          place:[classNameYear(joining.name,joining.year,formatNumber(joining.year,digits)),sourceLead.batches[joining.id]].filter(Boolean).join(' - '),
          month:`${names[Number(values.startMonth)-1]||''}${values.startYear===String(year)?'':` ${formatNumber(Number(values.startYear)||0,digits)}`}`,
        })}</p>}</>}
      {sourceAdmission&&!sourceLead&&!item&&<><input type="hidden" name="sourceAdmission" value={sourceAdmission.id}/><p className="notice-box csf-full" data-admission-prefill>{t('admissionPrefill')}</p>
        {sourceAdmission.status==='enrolled'&&state.status!=='ok'&&<p className="notice-box csf-full" data-admission-already-enrolled>{t('admissionAlreadyEnrolled')}</p>}
        <div className="csf-full csf-admission-class" data-admission-class-suggestions>
          <strong>{t('admissionClassTitle',{grade:formatNumber(Number(sourceAdmission.grade),digits)})}</strong>
          <p className="admin-help">{t('admissionClassHelp')}</p>
          {sourceAdmission.suggestedClassIds.length?<div className="csf-admission-options">
            {classes.filter(c=>sourceAdmission.suggestedClassIds.includes(c.id)).map(c=><button type="button" key={c.id}
              className="admin-mini-button" data-suggested-class={c.id} aria-pressed={values.classGroup===c.id}
              onClick={()=>pickClass(c.id)}>{c.name} {classShiftText(c,{morning:classAdmin('shiftMorning'),day:classAdmin('shiftDay'),evening:classAdmin('shiftEvening')})} · {formatNumber(c.year,digits)} · {classFee(classes,c.id)?`${t('monthlyFee')}: ${formatNumber(Number(classFee(classes,c.id)),digits)}`:t('feeNotSet')}</button>)}
          </div>:<p className="admin-help" data-admission-no-class>{t('admissionNoMatch')}</p>}
        </div>
      </>}
      {item && (
        <>
          <input type="hidden" name="id" value={item.id} />
          <input type="hidden" name="revision" value={item.revision} />
          <input type="hidden" name="version" value={item.version} />
          <p className="admin-help csf-full">{t('editHint')}</p>
        </>
      )}

      <p className="csf-section">{t('sectionStudent')}</p>
      <label>
        {t('nameBn')} *
        <input className="admin-input" {...bind('nameBn')} aria-invalid={bad('nameBn')} required maxLength={120} autoComplete="off" />
      </label>
      <label>
        {t('nameEn')}
        <input className="admin-input" {...bind('nameEn')} maxLength={120} autoComplete="off" />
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
                {c.name} {classShiftText(c,{morning:classAdmin('shiftMorning'),day:classAdmin('shiftDay'),evening:classAdmin('shiftEvening')})} · {formatNumber(c.year, digits)}
              </option>
            ))}
          </select>
        </label>
      )}
      {(() => { const shifts=item?(shiftChoices||[]):(classes.find(c=>c.id===values.classGroup)?.shifts||[]);
        const options=shifts.length?shifts:['general'];
        if(!item&&options.length===1&&options[0]==='general')return null; // the class has no shift to choose
        return <label>{t('examShift')} {options.length>1?'*':''}
          <select className="admin-select" {...bind('examShift')} required={options.length>1} aria-invalid={bad('examShift')}>
            <option value="">{t('examShiftChoose')}</option>
            {options.map(value=><option key={value} value={value}>{value==='morning'?t('examShiftMorning'):value==='day'?t('examShiftDay'):value==='evening'?t('examShiftEvening'):value==='general'?t('examShiftGeneral'):value}</option>)}
          </select><small className="admin-help">{t('examShiftHelp')}</small>
        </label>;
      })()}
      {plan && (item || classes.find((entry) => entry.id === values.classGroup)?.splits) && (
        <StudentGroupFields plan={plan} saved={item ? item.groups : { group: sourceLead?.group }} />
      )}
      {!sourceLead&&loginFields}

      <p className="csf-section">{t('sectionGuardian')}</p>
      <label>
        {t('guardian')} *
        <input className="admin-input" {...bind('guardianName')} required maxLength={120} aria-invalid={bad('guardianName')} autoComplete="off" />
      </label>
      <label>
        {t('guardianPhone')} *
        <input
          className="admin-input"
          {...bind('guardianPhone')}
          required
          inputMode="tel"
          autoComplete="tel"
          maxLength={30}
          aria-describedby="center-phone-help"
          aria-invalid={bad('guardianPhone')}
        />
      </label>
      <small id="center-phone-help" className="csf-full">{t('phoneHelp')}</small>
      {!sourceLead&&otherPhones}

      <p className="csf-section">{t('sectionBilling')}</p>
      {!sourceLead&&admissionDay}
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
        {t('school')}
        <SuggestInput items={SCHOOLS} loadSaved={()=>loadSavedNames('school')} className="admin-input" {...bind('school')} maxLength={160} autoComplete="off" />
      </label>
      {sourceLead ? (
        <details className="csf-full csf-more" open={moreBad || undefined} data-more-details>
          <summary>{t('moreDetails')}</summary>
          <div className="csf-more-body">
            {loginFields}
            {otherPhones}
            {admissionDay}
            {aboutFields}
          </div>
        </details>
      ) : (
        <>
          <p className="csf-section">{t('sectionMore')}</p>
          {aboutFields}
        </>
      )}
      {!item && <p className="admin-help center-account-hint csf-full">{t('account.autoCreateHint')}</p>}
      {state.status === 'duplicate' && (
        <label className="admin-check csf-full">
          <input type="checkbox" name="acceptDuplicate" /> {t('acceptDuplicate')}
        </label>
      )}
      {state.status !== 'ok' && (
        <div className="csf-full csf-submit-row">
          <button className="button button-navy" disabled={pending || (!item && !classes.length) || sourceAdmission?.status==='enrolled' || !!sourceLead?.student}>
            {pending ? t('saving') : item ? t('saveChanges') : t('save')}
          </button>
        </div>
      )}
      {state.status !== 'idle' && (
        <div role={state.status === 'ok' ? 'status' : 'alert'} className={`admin-feedback csf-full ${state.status === 'ok' ? '' : 'error'}`}>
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
        <div className="csf-full">
          <StudentCredentialsCard
            credentials={state.credentials}
            studentName={values.nameEn || values.nameBn}
            profileHref={state.studentId ? `/admin/students/${state.studentId}` : undefined}
          />
        </div>
      )}
      {state.status === 'ok' && !item && (
        <div className="csf-next csf-full">
          <div className="csf-next-actions">
            {state.studentId && (
              <Link
                className="button button-navy"
                href={`/admin/students/collect?student=${state.studentId}&fee=admission`}>
                {t('collectFirstFee')} →
              </Link>
            )}
            {sourceAdmission&&state.studentId&&<Link className="admin-mini-button" data-print-enrolled-id-card
              href={`/admin/students/${state.studentId}/id-card`}>{t('admissionPrintCard')} →</Link>}
            {!sourceLead&&!sourceAdmission&&<button
              type="button"
              className="admin-mini-button"
              onClick={() =>
                onAddAnother({
                  classGroup: values.classGroup,
                  examShift:values.examShift,
                  monthlyFee: values.monthlyFee,
                  admissionDate: values.admissionDate,
                  startYear: values.startYear,
                  startMonth: values.startMonth,
                })
              }>
              + {t('addAnother')}
            </button>}
          </div>
          {!sourceLead&&!sourceAdmission&&<small className="admin-help">{t('addAnotherHint')}</small>}
        </div>
      )}
    </form>
  );
}
