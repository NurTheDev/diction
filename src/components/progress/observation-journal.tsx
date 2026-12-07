import {getTranslations} from 'next-intl/server';
import {Link} from '@/i18n/navigation';
import {writeProgressObservation} from '@/actions/center-progress';
import {observationsFor,todayDhaka,type ProgressScope} from '@/lib/progress/data';
import {formatDate} from '@/lib/admin/format';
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
  const shared=<><input type="hidden" name="locale" value={locale}/><input type="hidden" name="section" value={section}/>
    <input type="hidden" name="student" value={student.id}/><input type="hidden" name="classId" value={classId}/>
    <input type="hidden" name="month" value={month}/></>;
  return <div className="progress-entry"><div className="progress-heading"><div><h1>{t('observationTitle')}</h1><p>{student.name} · {month}</p></div>
    <Link href={back} className="admin-mini-button">{t('back')}</Link></div>
    <p className="notice-box">{t('observationPrivacy')}</p>
    {error && ['INVALID_DATE','INVALID_INPUT','STALE','UNAUTHORIZED','STUDENT_UNAVAILABLE','FAILED'].includes(error) && <p role="alert" className="notice-box">{t(error)}</p>}
    {notice==='saved' && <p role="status" className="notice-box">{t('saved')}</p>}
    <section className="progress-row"><h2>{t('observationNew')}</h2><form action={writeProgressObservation} className="progress-form">{shared}
      <div className="progress-fields"><label>{t('observationDate')}<input name="day" type="date" className="admin-input" required min={`${month}-01`} max={max} defaultValue={max}/></label>
        <label>{t('observationKind')}<select name="kind" className="admin-input">{kinds.map(kind=><option key={kind} value={kind}>{t(label(kind))}</option>)}</select></label>
        <label>{t('observationVisibility')}<select name="visibility" className="admin-input" defaultValue="staff"><option value="staff">{t('observationStaff')}</option><option value="family">{t('observationFamily')}</option></select></label></div>
      <label>{t('observationNote')}<textarea name="note" maxLength={500} required rows={3} className="admin-input"/></label>
      <p><button type="submit" className="button button-navy">{t('observationNew')}</button></p>
    </form></section>
    {notes.map(note=><section className="progress-row" key={note.id}><form action={writeProgressObservation} className="progress-form">{shared}
      <input type="hidden" name="observationId" value={note.id}/><input type="hidden" name="revision" value={note.revision}/>
      <div className="progress-row-head"><strong>{formatDate(note.day,digits,locale==='en'?'en':'bn')} · {t(label(note.kind as typeof kinds[number]))}</strong>
        <span className="progress-status">{t(note.visibility==='staff'?'observationStaff':'observationFamily')}</span></div>
      <div className="progress-fields"><label>{t('observationDate')}<input name="day" type="date" className="admin-input" min={`${month}-01`} max={max} defaultValue={note.day}/></label>
        <label>{t('observationKind')}<select name="kind" className="admin-input" defaultValue={note.kind}>{kinds.map(kind=><option key={kind} value={kind}>{t(label(kind))}</option>)}</select></label>
        <label>{t('observationVisibility')}<select name="visibility" className="admin-input" defaultValue={note.visibility}><option value="staff">{t('observationStaff')}</option><option value="family">{t('observationFamily')}</option></select></label></div>
      <label>{t('observationNote')}<textarea name="note" maxLength={500} rows={3} className="admin-input" defaultValue={note.note}/></label>
      {(note.recordedBy===scope.userId||scope.publish) && <button type="submit" className="admin-mini-button">{t('observationEdit')}</button>}
    </form></section>)}
  </div>;
}
