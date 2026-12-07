import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { writeProgress } from '@/actions/center-progress';
import { classList, currentMonth, roster, type ProgressScope } from '@/lib/progress/data';
import { AREA_KEYS, blankAssessment, concerns, previousMonth, validMonth } from '@/lib/progress/rules';
import { dashboardDigits } from '@/lib/admin/digits';
import { formatMonth, formatNumber } from '@/lib/admin/format';

export async function ProgressEntry({ scope, locale, section, query }:{ scope: ProgressScope; locale: string;
  section: 'teacher' | 'admin'; query: { class?: string; month?: string; error?: string; notice?: string } }) {
  const t = await getTranslations('progress');
  const digits = await dashboardDigits(scope.userId);
  const classes = await classList(scope);
  const chosen = classes.find(group => group.id === query.class) || classes[0];
  const month = query.month && validMonth(query.month) && query.month <= currentMonth() ? query.month : currentMonth();
  const students = chosen ? await roster(scope, chosen.id, month) : [];
  const error = query.error && ['INVALID_INPUT','INVALID_MONTH','INVALID_ATTENDANCE','INVALID_HOMEWORK','INVALID_DATE','TARGET_OUTCOME_REQUIRED','INVALID_RATING','TOO_LONG','STUDENT_UNAVAILABLE','STALE','NO_DRAFT','INCOMPLETE','REASON_REQUIRED','UNAUTHORIZED','FAILED'].includes(query.error) ? query.error : null;
  const submitted = students.filter(row => !!row.report).length;
  const published = students.filter(row => !!row.report?.published).length;
  const attention = students.filter(row => row.report?.published &&
    concerns(row.report.published.assessment,row.report.published.index,row.previous?.index).length).length;
  return <div className="progress-entry">
    <div className="progress-heading"><div><h1>{t('entry')}</h1><p>{t('subtitle')}</p></div><strong>{formatNumber(published, digits)} / {formatNumber(students.length, digits)} {t('published')}</strong></div>
    {section === 'teacher' && <p className="notice-box">{t('teacherNote')}</p>}
    <p className="admin-help">{t('familyVisible')}</p>
    {section === 'admin' && <p className="admin-help">{t('reviewNote')}</p>}
    <p className="admin-help">{t('noReminders')}</p>
    {month === previousMonth(currentMonth()) && published < students.length &&
      <p className="notice-box" role="status">{t('overdue')}: {formatNumber(students.length-published,digits)}</p>}
    {attention > 0 && <p className="notice-box" role="status">{t('attentionTitle')}: {formatNumber(attention,digits)}</p>}
    {error && <p className="notice-box" role="alert">{t(error)}</p>}
    {!error && query.notice === 'saved' && <p className="notice-box" role="status">{t('saved')}</p>}
    <form method="get" className="progress-filters"><label>{t('class')}
      <select name="class" className="admin-input" defaultValue={chosen?.id || ''}>{classes.map(group => <option key={group.id} value={group.id}>{(locale === 'en' ? group.name.en : group.name.bn) || group.name.bn} · {formatNumber(group.year,digits)} {group.shift}</option>)}</select>
    </label><label>{t('month')}<input className="admin-input" type="month" name="month" max={currentMonth()} defaultValue={month}/></label><button className="admin-mini-button" type="submit">{t('choose')}</button></form>
    {!chosen && <p className="admin-empty">{t('prompt')}</p>}
    {chosen && !students.length && <p className="admin-empty">{t('empty')}</p>}
    {chosen && students.length > 0 && <p className="progress-footnote">{formatNumber(submitted,digits)} {t('draft')} · {formatMonth(month,digits,locale === 'en' ? 'en' : 'bn')} · {t('levels')}</p>}
    <div className="progress-roster">{students.map(student => {
      const draft = student.report?.draft || blankAssessment();
      const flags = student.report?.published ? concerns(student.report.published.assessment,
        student.report.published.index,student.previous?.index) : [];
      return <section className="progress-row" key={student.id} id={`student-${student.id}`}>
        <div className="progress-row-head"><div><strong>{(locale === 'en' ? student.name.en : student.name.bn) || student.name.bn}</strong><small>{student.label} · {student.roll}</small></div>
          <span className="progress-status">{t(student.report?.published ? 'published' : 'draft')}{student.report?.draftDirty && student.report.published ? ` · ${t('pendingChanges')}` : ''}</span></div>
        <div className="progress-alerts">{student.examNeedsReview && <strong>{t('reviewExam')}</strong>}{student.notesNeedReview && <strong>{t('reviewNotes')}</strong>}
          {flags.map(flag => <span key={flag}>{t(flag === 'attendance' ? 'concernAttendance' : flag === 'homework' ? 'concernHomework' : flag === 'examDrop' ? 'concernExamDrop' : 'concernInterruptions')}</span>)}
        </div>
        <form action={writeProgress} className="progress-form">
          <input type="hidden" name="locale" value={locale}/><input type="hidden" name="section" value={section}/><input type="hidden" name="student" value={student.id}/>
          <input type="hidden" name="classId" value={chosen.id}/><input type="hidden" name="month" value={month}/>
          <input type="hidden" name="revision" value={student.report?.revision || 0}/>
          <div className="progress-fields">
            {([['held','daysHeld'],['attended','daysAttended']] as const).map(([label,key]) => <label key={key}>{t(label)}<input className="admin-input" name={label} inputMode="numeric" type="text" defaultValue={draft[key] ?? ''} placeholder="—"/></label>)}
            {([['homeworkAssigned','homeworkAssigned'],['homeworkCompleted','homeworkCompleted']] as const).map(([label,key]) =>
              <label key={key}>{t(label)}<input className="admin-input" name={key} inputMode="numeric" type="text" defaultValue={draft[key] ?? ''} placeholder="—"/></label>)}
            <label>{t('interruptsClass')}<select name="interruptsClass" className="admin-input" defaultValue={draft.interruptsClass==null?'':draft.interruptsClass?'yes':'no'}>
              <option value="">{t('unknown')}</option><option value="no">{t('no')}</option><option value="yes">{t('yes')}</option></select></label>
            {AREA_KEYS.map(key => <label key={key}>{t(key)}<select name={key} className="admin-input" defaultValue={draft.ratings[key] ?? ''}><option value="">{t('notObserved')}</option>{[1,2,3,4,5].map(value => <option key={value} value={value}>{formatNumber(value,digits)}</option>)}</select></label>)}
          </div>
          {student.previous?.assessment.targets && <p className="notice-box">{t('priorTarget')}: {student.previous.assessment.targets}</p>}
          <div className="progress-fields"><label>{t('priorTargetStatus')}<select name="priorTargetStatus" className="admin-input" defaultValue={draft.priorTargetStatus||''}>
            <option value="">{t('notObserved')}</option>{(['achieved','partly','not_yet'] as const).map(key=><option key={key} value={key}>{t(key)}</option>)}
          </select></label></div>
          <div className="progress-note-grid">{(['behaviorEvidence','priorTargetNote','writingFeedback','focusFeedback','strengths','improvements','targets','support','familyNote'] as const).map(key => <label key={key}>{t(key)}<textarea name={key} className="admin-input" maxLength={500} rows={2} defaultValue={draft[key]}/></label>)}</div>
          <div className="progress-actions"><button className="admin-mini-button" type="submit" name="operation" value="save">{t('save')}</button>
            {scope.publish && student.report && <div className="progress-publish"><small>{t('saveBeforePublish')}</small><label>{t('reason')}<input name="reason" maxLength={500} className="admin-input" placeholder={student.report.published ? t('reasonHelp') : ''}/></label><button className="button button-navy" type="submit" name="operation" value="publish" formNoValidate>{t(student.report.published ? 'republish' : 'publish')}</button></div>}
            <Link className="text-link" href={section==='teacher' ? `/teacher/progress/observations/${student.id}?month=${month}` : `/admin/students/progress/observations/${student.id}?month=${month}`}>{t('observationTitle')} ({formatNumber(student.observationCount,digits)})</Link>
            {scope.publish && <Link className="text-link" href={`/admin/students/progress/meetings/${student.id}?month=${month}`}>{t('meetingTitle')}</Link>}
            {section === 'admin' && scope.role !== 'staff' && <Link className="text-link" href={`/admin/students/${student.id}?tab=progress`}>{t('viewHistory')}</Link>}
          </div>
        </form>
      </section>;
    })}</div>
  </div>;
}
