import {DayInput} from '@/components/admin/popover';
import {getTranslations} from 'next-intl/server';
import {Link} from '@/i18n/navigation';
import {writeProgressObservation} from '@/actions/center-progress';
import {observationsFor,todayDhaka,type ProgressScope} from '@/lib/progress/data';
import {formatDate,formatMonth,formatNumber} from '@/lib/admin/format';
import {dashboardDigits} from '@/lib/admin/digits';
import {monthDays} from '@/lib/progress/rules';

const kinds=['homework','focus','behavior','writing','positive','other'] as const;
const label=(key:typeof kinds[number])=>key==='positive'?'observationPositive':key==='other'?'observationOther':key;
export async function ObservationJournal({scope,student,month,classId,locale,section,error,notice}:{
  scope:ProgressScope;student:{id:string;name:string};month:string;classId:string;locale:string;section:'admin'|'teacher';error?:string;notice?:string}){
  const t=await getTranslations('progress'),digits=await dashboardDigits(scope.userId);
  const notes=await observationsFor(scope,student.id,month);
  const prefix=section==='teacher'?'/teacher/progress':'/admin/students/progress';
  const back=`${prefix}?class=${classId}&month=${month}`;
  const last=`${month}-${String(monthDays(month)).padStart(2,'0')}`;
  const max=todayDhaka()<last?todayDhaka():last;
  const language=locale==='en'?'en':'bn';
  const shared=<><input type="hidden" name="locale" value={locale}/><input type="hidden" name="section" value={section}/>
    <input type="hidden" name="student" value={student.id}/><input type="hidden" name="classId" value={classId}/>
    <input type="hidden" name="month" value={month}/></>;
  return <div className="progress-entry progress-journal"><header className="progress-heading"><div><span className="progress-eyebrow">{formatMonth(month,digits,language)} · {student.name}</span>
    {section==='admin'&&<h1>{t('observationTitle')}</h1>}<p>{t('observationIntro')}</p></div><Link href={back} className="admin-mini-button">{t('back')}</Link></header>
    <div className="progress-journal-guide"><div><strong>{t('observationWhy')}</strong><p>{t('observationExample')}</p></div>
      <div><strong>{t('observationVisibility')}</strong><p>{t('observationPrivacyGuide')}</p></div></div>
    {error && ['INVALID_DATE','INVALID_INPUT','STALE','UNAUTHORIZED','STUDENT_UNAVAILABLE','FAILED'].includes(error) && <p role="alert" className="progress-callout progress-error">{t(error)}</p>}
    {notice==='saved' && <p role="status" className="progress-callout progress-success">{t('saved')}</p>}
    <section className="progress-row progress-journal-new"><div className="progress-section-heading"><h2>{t('observationNew')}</h2><p>{t('observationNoteHint')}</p></div>
      <form action={writeProgressObservation} className="progress-observation-form">{shared}
        <div className="progress-fields progress-observation-fields"><label>{t('observationDate')}<DayInput name="day" required min={`${month}-01`} max={max} defaultValue={max}/></label>
          <label>{t('observationKind')}<select name="kind" className="admin-input" defaultValue="homework">{kinds.map(kind=><option key={kind} value={kind}>{t(label(kind))}</option>)}</select></label>
          <label>{t('observationVisibility')}<select name="visibility" className="admin-input" defaultValue="staff"><option value="staff">{t('observationStaff')}</option><option value="family">{t('observationFamily')}</option></select></label></div>
        <label className="progress-observation-note">{t('observationNote')}<textarea name="note" maxLength={500} required rows={4} className="admin-input" placeholder={t('observationExample')}/></label>
        <div className="progress-journal-submit"><p>{t('observationPrivacy')}</p><button type="submit" className="button button-navy">{t('observationNew')}</button></div>
      </form></section>
    <div className="progress-list-heading"><h2>{t('observationHistory')} <span>({formatNumber(notes.length,digits)})</span></h2></div>
    {!notes.length && <p className="progress-journal-empty">{t('observationEmpty')}</p>}
    {notes.map(note=><section className="progress-row progress-journal-history" key={note.id}><div className="progress-row-head"><div><strong>{formatDate(note.day,digits,language)} · {t(label(note.kind as typeof kinds[number]))}</strong>
        <p>{note.note}</p></div><span className="progress-status">{t(note.visibility==='staff'?'observationStaff':'observationFamily')}</span></div>
      {(note.recordedBy===scope.userId||scope.publish) && <details className="progress-journal-edit"><summary>{t('observationEditTitle')}</summary>
        <form action={writeProgressObservation} className="progress-observation-form">{shared}
          <input type="hidden" name="observationId" value={note.id}/><input type="hidden" name="revision" value={note.revision}/>
          <div className="progress-fields progress-observation-fields"><label>{t('observationDate')}<DayInput name="day" min={`${month}-01`} max={max} defaultValue={note.day}/></label>
            <label>{t('observationKind')}<select name="kind" className="admin-input" defaultValue={note.kind}>{kinds.map(kind=><option key={kind} value={kind}>{t(label(kind))}</option>)}</select></label>
            <label>{t('observationVisibility')}<select name="visibility" className="admin-input" defaultValue={note.visibility}><option value="staff">{t('observationStaff')}</option><option value="family">{t('observationFamily')}</option></select></label></div>
          <label className="progress-observation-note">{t('observationNote')}<textarea name="note" maxLength={500} rows={3} className="admin-input" defaultValue={note.note}/></label>
          <button type="submit" className="admin-mini-button">{t('observationEdit')}</button>
        </form></details>}
    </section>)}
  </div>;
}
