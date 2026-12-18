import mongoose from 'mongoose';
import {notFound,redirect} from 'next/navigation';
import {getTranslations} from 'next-intl/server';
import {Link} from '@/i18n/navigation';
import {progressScope,currentMonth,todayDhaka} from '@/lib/progress/data';
import {validMonth} from '@/lib/progress/rules';
import {CenterStudent} from '@/models/CenterRecords';
import {CenterProgress,CenterProgressMeeting} from '@/models/CenterProgress';
import {writeProgressMeeting} from '@/actions/center-progress';
import {formatDate} from '@/lib/admin/format';
import {dashboardDigits} from '@/lib/admin/digits';
export const dynamic='force-dynamic';
export default async function Meetings({params,searchParams}:{params:Promise<{locale:string;id:string}>;searchParams:Promise<{month?:string;error?:string;notice?:string}>}){
  const {locale,id}=await params,q=await searchParams,scope=await progressScope();
  if(!scope?.publish)redirect(`/${locale}/admin`);
  const month=q.month||currentMonth();
  if(!mongoose.isValidObjectId(id)||!validMonth(month)||month>currentMonth())notFound();
  const student=await CenterStudent.findOne({_id:id,status:{$ne:'removed'}}).select('name studentId').lean<{name:{bn:string;en?:string};studentId:string}|null>();
  if(!student)notFound();
  const [report,meetings]=await Promise.all([
    CenterProgress.findOne({student:id,month,published:{$ne:null}}).select('_id').lean(),
    CenterProgressMeeting.find({student:id,month}).select('day mode internalSummary studentAction teacherAction guardianAction nextReview shared revision acknowledgedAt')
      .sort({day:-1,createdAt:-1}).limit(30).lean(),
  ]);
  const t=await getTranslations('progress'),digits=await dashboardDigits(scope.userId);
  const name=(locale==='en'?student.name.en:student.name.bn)||student.name.bn;
  const base=`/admin/students/progress?month=${month}`;
  const fields=<><input type="hidden" name="student" value={id}/><input type="hidden" name="month" value={month}/>
    <input type="hidden" name="locale" value={locale}/></>;
  const inputs=(entry?:Record<string,any>)=><>
    <div className="progress-fields"><label>{t('meetingDate')}<input type="date" required name="day" className="admin-input" max={todayDhaka()} defaultValue={entry?.day||todayDhaka()}/></label>
      <label>{t('meetingMode')}<select name="mode" className="admin-input" defaultValue={entry?.mode||'in_person'}><option value="in_person">{t('meetingInPerson')}</option><option value="phone">{t('meetingPhone')}</option><option value="online">{t('meetingOnline')}</option></select></label>
      <label>{t('meetingNextReview')}<input type="date" name="nextReview" className="admin-input" defaultValue={entry?.nextReview||''}/></label></div>
    <div className="progress-note-grid"><label>{t('meetingInternal')}<textarea name="internalSummary" className="admin-input" rows={2} maxLength={1000} defaultValue={entry?.internalSummary||''}/></label>
      {(['studentAction','teacherAction','guardianAction'] as const).map(key=><label key={key}>{t(`meeting${key[0].toUpperCase()}${key.slice(1)}` as 'meetingStudentAction'|'meetingTeacherAction'|'meetingGuardianAction')}<textarea name={key} className="admin-input" rows={2} maxLength={500} defaultValue={entry?.[key]||''}/></label>)}</div>
    <label className="progress-check"><input type="checkbox" name="shared" value="yes" defaultChecked={!!entry?.shared}/>{t('meetingShare')}</label>
  </>;
  return <div className="progress-entry"><div className="progress-heading"><div><h1>{t('meetingTitle')}</h1><p>{name} · {student.studentId} · {month}</p></div><Link href={base} className="admin-mini-button">{t('back')}</Link></div>
    {q.error && ['INVALID_DATE','TOO_LONG','STALE','UNAUTHORIZED','STUDENT_UNAVAILABLE','FAILED'].includes(q.error)&&<p role="alert" className="notice-box">{t(q.error)}</p>}
    {q.notice==='saved'&&<p role="status" className="notice-box">{t('saved')}</p>}
    {!report?<p className="notice-box">{t('meetingNoReport')}</p>:<section className="progress-row"><h2>{t('meetingSave')}</h2><form action={writeProgressMeeting}>{fields}{inputs()}<button className="button button-navy" type="submit">{t('meetingSave')}</button></form></section>}
    <h2>{t('meetingHistory')}</h2>{meetings.map(entry=><section className="progress-row" key={String(entry._id)}><div className="progress-row-head"><strong>{formatDate(entry.day,digits,locale==='en'?'en':'bn')}</strong>
      <span className="progress-status">{t(entry.shared?'meetingShared':'meetingPrivate')}{entry.acknowledgedAt?' · ✓':''}</span></div>
      <form action={writeProgressMeeting}>{fields}<input type="hidden" name="meetingId" value={String(entry._id)}/><input type="hidden" name="revision" value={entry.revision}/>
        {inputs(entry)}<button className="admin-mini-button" type="submit">{t('meetingSave')}</button></form>
    </section>)}
  </div>;
}
