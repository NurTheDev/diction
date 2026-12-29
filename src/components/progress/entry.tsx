import { ReadyComments } from './ready-comments';
import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { writeProgress } from '@/actions/center-progress';
import { classList, currentMonth, roster, todayDhaka, type ProgressScope } from '@/lib/progress/data';
import { liveMonths, monthsUpTo } from '@/lib/progress/live';
import { liveChange } from '@/lib/progress/live-rules';
import { ChangeMark } from './live';
import { QuickReview, type QuickRow } from './quick-review';
import { classMonthRollTotals } from '@/lib/attendance/data';
import { AREA_KEYS, blankAssessment, concerns, previousMonth, validMonth } from '@/lib/progress/rules';
import { dashboardDigits } from '@/lib/admin/digits';
import { formatDigits, formatMonth, formatNumber } from '@/lib/admin/format';

export type ProgressQuery = { class?: string; month?: string; student?: string; error?: string; notice?: string; saved?: string; published?: string; left?: string };

const ratingPrompts = {
  homework: 'rateHomeworkHelp', focus: 'rateFocusHelp', behavior: 'rateBehaviorHelp', writing: 'rateWritingHelp',
} as const;

export async function ProgressEntry({ scope, locale, section, query }:{ scope: ProgressScope; locale: string;
  section: 'teacher' | 'admin'; query: ProgressQuery }) {
  const t = await getTranslations('progress');
  const ratingDescriptions = [t('ratingNeedsSupport'),t('ratingDeveloping'),t('ratingMakingProgress'),t('ratingDoingWell'),t('ratingConsistentlyStrong')];
  const digits = await dashboardDigits(scope.userId);
  const classes = await classList(scope, query.class);
  const chosen = classes.find(group => group.id === query.class) || classes[0];
  const month = query.month && validMonth(query.month) && query.month <= currentMonth() ? query.month : currentMonth();
  const students = chosen ? await roster(scope, chosen.id, month) : [];
  /* Roll-call totals fill the attendance pair only when nothing was saved yet; the reviewer still checks and saves. */
  const rollTotals = chosen ? await classMonthRollTotals(chosen.id, month) : new Map();
  const rollT = await getTranslations('attendance');
  const [live, q, lt] = await Promise.all([liveMonths(students.map(row => row.id), monthsUpTo(month, 3), todayDhaka(), true),
    getTranslations('progress.quick'), getTranslations('progress.live')]);
  const here = `/${locale}/${section === 'teacher' ? 'teacher' : 'admin/students'}/progress?class=${chosen?.id}&month=${month}`;
  const quick = students.map((student): QuickRow => {
    const months = live.get(student.id) || [], { now, change, parts, verdict } = liveChange(months), current = months[0];
    const share = (key: 'attendance' | 'exams') => current?.parts[key] === undefined ? [] : [`${t(key)} ${formatNumber(Math.round(current.parts[key]!), digits)}%`];
    return { id: student.id, name: (locale === 'en' && student.name.en) || student.name.bn, roll: formatDigits(student.roll, digits),
      revision: student.report?.revision || 0, ratings: (student.report?.draft || blankAssessment()).ratings, last: student.previous?.assessment.ratings || null,
      status: student.report?.published ? 'published' : student.report ? 'draft' : 'notStarted', care: (now === current && verdict === 'care') || (current?.parts.attendance ?? 100) < 75
        || (!!student.report?.published && concerns(student.report.published.assessment, student.report.published.index, student.previous?.index).length > 0),
      facts: current?.value == null ? [q('noFacts')] : [...share('attendance'), ...share('exams'), ...(current.counts.given ? [`${t('homework')} ${formatNumber(current.counts.done, digits)}/${formatNumber(current.counts.given, digits)}`] : [])],
      change: now === current && Object.keys(parts).length ? <ChangeMark points={change} digits={digits} label={lt('thanBefore')}/> : null,
      detail: `${here}&student=${student.id}#student-${student.id}` };
  });
  const care = quick.filter(row => row.care).length;
  const count = (value?: string) => formatNumber(Number(/^\d{1,3}$/.exec(value || '')?.[0] || 0), digits);
  const error = query.error && ['INVALID_INPUT','INVALID_MONTH','INVALID_ATTENDANCE','INVALID_HOMEWORK','INVALID_DATE','TARGET_OUTCOME_REQUIRED','INVALID_RATING','TOO_LONG','STUDENT_UNAVAILABLE','STALE','NO_DRAFT','INCOMPLETE','REASON_REQUIRED','UNAUTHORIZED','FAILED'].includes(query.error) ? query.error : null;
  const submitted = students.filter(row => !!row.report).length;
  const published = students.filter(row => !!row.report?.published).length;
  return <div className="progress-entry">
    <div className="progress-heading"><div><span className="progress-eyebrow">{t('entryProgress')}</span><h1>{t('entry')}</h1>
      <p>{t('overviewGuide')}</p></div><div className="progress-counter"><strong>{formatNumber(published,digits)} / {formatNumber(students.length,digits)}</strong><span>{t('published')}</span></div></div>
    {section === 'teacher' && <p className="progress-callout">{t('teacherNote')}</p>}
    {month === previousMonth(currentMonth()) && published < students.length &&
      <p className="progress-callout" role="status">{t('overdue')}: {formatNumber(students.length-published,digits)}</p>}
    {error && <p className="progress-callout progress-error" role="alert">{t(error)}</p>}
    {!error && query.notice === 'saved' && <p className="progress-callout progress-success" role="status">{t('saved')}</p>}
    {!error && query.notice === 'class' && <p className="progress-callout progress-success" role="status" data-quick-answer>{q('answer', { saved: count(query.saved) })}
      {scope.publish && ` ${q('answerPublished', { published: count(query.published) })}`}{Number(query.left) > 0 && ` ${q('answerLeft', { left: count(query.left) })}`}</p>}
    <form method="get" className="progress-filters"><label>{t('class')}
      <select name="class" className="admin-input" defaultValue={chosen?.id || ''}>{classes.map(group => <option key={group.id} value={group.id}>{(locale === 'en' ? group.name.en : group.name.bn) || group.name.bn}</option>)}</select>
      </label><label>{t('month')}<input className="admin-input" type="month" name="month" max={currentMonth()} defaultValue={month}/></label><button className="admin-mini-button" type="submit">{t('choose')}</button>
    </form>
    {!chosen && <p className="admin-empty">{t('prompt')}</p>}
    {chosen && !students.length && <p className="admin-empty">{t('empty')}</p>}
    {chosen && students.length > 0 && <div className="progress-list-heading"><div><h2>{formatMonth(month,section === 'admin' ? (locale === 'en' ? 'en' : 'bn') : digits,locale === 'en' ? 'en' : 'bn')}</h2>
      <p>{formatNumber(submitted,digits)} {t('reviewsSaved')} · {t('noReminders')}</p></div></div>}
    {quick.length > 0 && <><p className="qr-help">{q('help')}{care > 0 && <> <strong data-quick-care={care}>{q('care', { count: formatNumber(care, digits) })}</strong></>}</p>
      <QuickReview key={`${chosen?.id}:${month}:${quick.map(row => row.revision).join('.')}`} rows={quick} labels={ratingDescriptions} publish={scope.publish} digits={digits}
        hidden={{ locale, section, classId: chosen!.id, month }}/>
      <h2 className="qr-more">{q('detailTitle')}</h2></>}
    <div className="progress-roster">{students.map((student,position) => {
      const draft = student.report?.draft || blankAssessment();
      const roll = rollTotals.get(student.id);
      const fromRoll = roll && roll.daysHeld !== null && draft.daysHeld == null && draft.daysAttended == null ? roll : null;
      const flags = student.report?.published ? concerns(student.report.published.assessment,
        student.report.published.index,student.previous?.index) : [];
      const name = (locale === 'en' ? student.name.en : student.name.bn) || student.name.bn;
      return <section className="progress-row" key={student.id} id={`student-${student.id}`}>
        <details className="progress-student" open={query.student ? query.student === student.id : position === 0}>
          <summary className="progress-row-head"><span className="progress-student-name"><span className="progress-avatar" aria-hidden="true">{name.slice(0,1)}</span>
            <span><strong>{name}</strong><small>{student.label}{student.roll ? ` · ${student.roll}` : ''}</small></span></span>
            <span className="progress-row-meta"><span className="progress-status">{t(student.report?.published ? 'published' : student.report ? 'draft' : 'notStarted')}</span>
              <span className="progress-toggle-text">{t('reviewStudent')} <span aria-hidden="true">⌄</span></span></span></summary>
          <div className="progress-row-body">
            {student.report?.draftDirty && student.report.published && <p className="progress-callout">{t('pendingChanges')}</p>}
            {(student.examNeedsReview || student.notesNeedReview || flags.length>0) && <div className="progress-alerts">
              {student.examNeedsReview && <strong>{t('reviewExam')}</strong>}{student.notesNeedReview && <strong>{t('reviewNotes')}</strong>}
              {flags.map(flag => <span key={flag}>{t(flag === 'attendance' ? 'concernAttendance' : flag === 'homework' ? 'concernHomework' : flag === 'examDrop' ? 'concernExamDrop' : 'concernInterruptions')}</span>)}
            </div>}
            <form action={writeProgress} className="progress-form">
              <input type="hidden" name="locale" value={locale}/><input type="hidden" name="section" value={section}/><input type="hidden" name="student" value={student.id}/>
              <input type="hidden" name="classId" value={chosen.id}/><input type="hidden" name="month" value={month}/>
              <input type="hidden" name="revision" value={student.report?.revision || 0}/>
              <div className="progress-form-section"><div className="progress-section-heading"><h3>{t('sectionAttendance')}</h3><p>{t('attendanceHelp')}</p></div>
                <div className="progress-count-pairs"><div className="progress-count-group"><span className="progress-group-label">{t('attendance')}</span><div className="progress-fields progress-fields-two">
                  {([['held','daysHeld'],['attended','daysAttended']] as const).map(([label,key]) => <label key={key}>{t(label)}<input className="admin-input" name={label} inputMode="numeric" type="text" defaultValue={draft[key] ?? fromRoll?.[key] ?? ''} placeholder="—"/></label>)}</div>
                  {roll && roll.daysHeld !== null && <p className="progress-roll-hint" data-roll-hint>{rollT('progressHint',{held:formatNumber(roll.daysHeld,digits),attended:formatNumber(roll.daysAttended ?? 0,digits)})}</p>}</div>
                  <div className="progress-count-group"><span className="progress-group-label">{t('homework')}</span><p>{t('homeworkCountHelp')}</p><div className="progress-fields progress-fields-two">
                  {(['homeworkAssigned','homeworkCompleted'] as const).map(key => <label key={key}>{t(key)}<input className="admin-input" name={key} inputMode="numeric" type="text" defaultValue={draft[key] ?? ''} placeholder="—"/></label>)}</div></div>
                </div>
              </div>
              <div className="progress-form-section"><div className="progress-section-heading"><h3>{t('sectionRatings')}</h3><p>{t('ratingsHelp')}</p></div>
                <div className="progress-rating-grid">{AREA_KEYS.map(key => <fieldset className="progress-rating-card" key={key}>
                  <legend>{t(key)}</legend><p>{t(ratingPrompts[key])}</p>
                  <div className="progress-rating-options">{ratingDescriptions.map((description,index) => {
                    const value=index+1;
                    return <label className="progress-rating-choice" key={value}><input type="radio" name={key} value={value} defaultChecked={draft.ratings[key]===value}/>
                      <span className="progress-rating-number">{formatNumber(value,digits)}</span><span className="progress-rating-label">{description}</span></label>;
                  })}</div>
                  <label className="progress-rating-clear"><input type="radio" name={key} value="" defaultChecked={draft.ratings[key] == null}/>{t('notObserved')}</label>
                </fieldset>)}</div>
              </div>
              <div className="progress-form-section"><div className="progress-section-heading"><h3>{t('sectionSupport')}</h3><p>{t('supportHelp')}</p></div>
                <div className="progress-fields progress-support-grid"><fieldset className="progress-interruption"><legend>{t('interruptsClass')}</legend><p>{t('interruptHelp')}</p>
                    {([['','interruptUnknown'],['no','interruptNone'],['yes','interruptYes']] as const).map(([value,label])=><label key={value} className="progress-interruption-option">
                      <input type="radio" name="interruptsClass" value={value} defaultChecked={value===''?draft.interruptsClass==null:value==='yes'?draft.interruptsClass===true:draft.interruptsClass===false}/><span>{t(label)}</span></label>)}
                  </fieldset><label>{t('behaviorEvidence')}<textarea name="behaviorEvidence" className="admin-input" maxLength={500} rows={3} defaultValue={draft.behaviorEvidence}/></label></div>
              </div>
              {student.previous?.assessment.targets ? <div className="progress-form-section"><div className="progress-section-heading"><h3>{t('sectionTarget')}</h3><p>{t('targetHelp')}</p></div>
                <blockquote className="progress-prior-target">{student.previous.assessment.targets}</blockquote><div className="progress-fields progress-fields-two"><label>{t('priorTargetStatus')}<select name="priorTargetStatus" className="admin-input" defaultValue={draft.priorTargetStatus||''}>
                  <option value="">{t('notObserved')}</option>{(['achieved','partly','not_yet'] as const).map(key=><option key={key} value={key}>{t(key)}</option>)}</select></label>
                  <label>{t('priorTargetNote')}<textarea name="priorTargetNote" className="admin-input" maxLength={500} rows={2} defaultValue={draft.priorTargetNote}/></label></div></div>
                : <><input type="hidden" name="priorTargetStatus" value={draft.priorTargetStatus||''}/><input type="hidden" name="priorTargetNote" value={draft.priorTargetNote}/></>}
              <div className="progress-form-section"><div className="progress-section-heading"><h3>{t('sectionNotes')}</h3><p>{t('notesHelp')}</p></div>
                <div className="progress-note-grid">{(['strengths','improvements','targets','support','familyNote'] as const).map(key => <div key={key}><label>{t(key)}<textarea name={key} className="admin-input" maxLength={500} rows={2} defaultValue={draft[key]}/></label><ReadyComments name={key} texts={t.raw(`ready.${key}`) as string[]} label={t('ready.label')}/></div>)}</div>
                <div className="progress-section-heading progress-feedback-heading"><h4>{t('sectionFeedback')}</h4><p>{t('feedbackHelp')}</p></div>
                <div className="progress-note-grid">{(['writingFeedback','focusFeedback'] as const).map(key => <div key={key}><label>{t(key)}<textarea name={key} className="admin-input" maxLength={500} rows={2} defaultValue={draft[key]}/></label><ReadyComments name={key} texts={t.raw(`ready.${key}`) as string[]} label={t('ready.label')}/></div>)}</div>
              </div>
              <div className="progress-action-panel"><div className="progress-save-action"><div><strong>{t('save')}</strong><p>{t('saveHelp')}</p></div>
                <button className="admin-mini-button" type="submit" name="operation" value="save">{t('save')}</button></div>
                {scope.publish && student.report && <div className="progress-publish"><div><strong>{t(student.report.published ? 'republish' : 'publish')}</strong><p>{t(student.report.published ? 'correctionHelp' : 'publishHelp')}</p></div>
                  {student.report.published && <label>{t('reason')}<input name="reason" maxLength={500} className="admin-input" placeholder={t('reasonHelp')}/></label>}
                  <button className="button button-navy" type="submit" name="operation" value="publish" formNoValidate>{t(student.report.published ? 'republish' : 'publish')}</button></div>}
              </div>
            </form>
            <nav className="progress-next" aria-label={t('nextSteps')}><strong>{t('nextSteps')}</strong>
              <Link className="text-link" href={section==='teacher' ? `/teacher/progress/observations/${student.id}?month=${month}` : `/admin/students/progress/observations/${student.id}?month=${month}`}>{t('observationTitle')} ({formatNumber(student.observationCount,digits)})</Link>
              {scope.publish && <Link className="text-link" href={`/admin/students/progress/meetings/${student.id}?month=${month}`}>{t('meetingTitle')}</Link>}
              {section === 'admin' && scope.role !== 'staff' && <Link className="text-link" href={`/admin/students/${student.id}?tab=progress`}>{t('viewHistory')}</Link>}
            </nav>
          </div>
        </details>
      </section>;
    })}</div>
  </div>;
}
