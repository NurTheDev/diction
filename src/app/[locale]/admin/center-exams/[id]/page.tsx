import {Link} from '@/i18n/navigation';
import {notFound} from 'next/navigation';
import {getTranslations} from 'next-intl/server';
import {dashboardDigits} from '@/lib/admin/digits';
import {formatDate,formatNumber} from '@/lib/admin/format';
import {getExamScope} from '@/lib/exams/exam-actor';
import {modelTestSubjectName} from '@/lib/exams/exam-defaults';
import {examDetailView,gradingScales} from '@/lib/exams/exam-view';
import {resultSmsAudience} from '@/lib/center/exam-result-audience';
import {EXAM_TYPE_LABEL_KEYS,EXAM_STATUS_LABEL_KEYS,type ExamType,type ExamStatus} from '@/lib/exams/vocab';
import {ExamShapeForm,PublishCenterExam} from '@/components/admin/exams/center-exam-forms';
import {ExamMarksPanel} from '@/components/exams/marks-grid';
import {ExamParticipationButton} from '@/components/exams/exam-participation';
import {SendExamResults} from '@/components/admin/exams/exam-result-send';
import {ExamGuestForm,SyncExamOnlyRoster,IndividualResultSend} from '@/components/admin/exams/exam-participants';
import {CenterExamAdmission,CenterExamParticipant} from '@/models/CenterRecords';
import {currentExamMonth} from '@/lib/center/exam-admissions';
import {examOnlyClasses} from '@/lib/exams/exam-only-roster';
import {getFeaturePermission} from '@/lib/admin/guard';
import {smsTemplateBody} from '@/lib/center/sms-send';
import {resultsReadiness} from '@/lib/exams/results-ready';
import {pushConfigured} from '@/lib/push/send';
import {ExamResultsTable,ExamSummaryPanel} from '@/components/exams/exam-result-table';

export const dynamic='force-dynamic';

/**
 * R5 · One exam: its shape, its marks grid, its stored results and the class summary.
 *
 * The screen is built from the actor's scope, so the same address shows an admin the whole centre and a
 * teacher (who reaches their own copy of this screen at `/teacher/exams/[id]`) only the classes they take.
 * Three things are deliberate:
 *
 *   • **The grid is the only way in.** Marks are entered by typing, pasting or uploading into one grid, and
 *     every route through it is checked by the same engine, so there is no side door that skips validation.
 *   • **A published exam is read-only here too.** The publish form becomes an unpublish form, and the grid
 *     stops accepting keys — correcting a result somebody has already been told about is a separate,
 *     logged decision rather than a keystroke.
 *   • **The summary is the stored results' own**, not the grid's live guess: what the owner reads beside
 *     the publish button is what was written, so publishing is a decision made on real numbers.
 */
export default async function ExamDetail({params,searchParams}:{params:Promise<{locale:string;id:string}>;searchParams:Promise<{student?:string}>}){
  const t=await getTranslations('exams');
  const scope=await getExamScope();
  if(!scope)notFound();
  const {locale,id}=await params;
  const {student:requestedStudent}=await searchParams;
  const view=await examDetailView(id,scope,locale);
  if(!view)notFound();
  const [digits,scales]=await Promise.all([dashboardDigits(scope.userId),gradingScales()]);
  const published=view.status==='published';
  const readiness=resultsReadiness(view);
  /* Before publication, preview the draft values that would be sent. Afterwards, read only stored
     published values for the separate send action. Both use the same effective SMS template. */
  const sms=scope.publish?await resultSmsAudience(view.id,new Date(),published):undefined;
  const canManageSms=scope.publish&&!!await getFeaturePermission('sms','write');
  const canSms=published&&canManageSms;
  const canGroup=!!await getFeaturePermission('students','write');
  const canSeeFees=scope.publish&&!!await getFeaturePermission('payments','read');
  const canCollect=canSeeFees&&!!await getFeaturePermission('payments','write');
  const [availableAdmissions,unlinked]=canCollect?await Promise.all([
    CenterExamAdmission.find({status:'active'}).select('_id name guardianPhone plan classGroup examShift').sort({createdAt:-1}).limit(300).lean<{_id:unknown;name:string;guardianPhone:string;plan:string;classGroup?:unknown;examShift?:string}[]>(),
    CenterExamParticipant.countDocuments({exam:view.id,admission:{$exists:false}}),
  ]):[[],0];
  const availableClasses=canCollect?(await examOnlyClasses(locale)).filter(item=>view.classes.some(group=>group.id===item.id)&&(!view.examShift||item.shifts.includes(view.examShift))):[];
  const currentMonth=currentExamMonth();
  const resultTemplate=canSms?await smsTemplateBody('exam_result'):null;
  return <main className="exam-detail-page">
    <div className="admin-heading"><div>
      <Link href="/admin/center-exams" className="text-link">← {t('detail.crumbExams')}</Link>
      <h1 data-exam-name>{modelTestSubjectName(view.name,view.type,view.subjects.map(subject=>subject.name))}</h1>
      <p className="exam-detail-meta" data-exam-meta>
        <span>{formatDate(view.date,digits,locale==='en'?'en':'bn')}</span>
        <span>{t(EXAM_TYPE_LABEL_KEYS[view.type as ExamType]||'typeLabels.other')}</span>
        <span data-exam-status={view.status}>{t(EXAM_STATUS_LABEL_KEYS[view.status as ExamStatus]||'status.draft')}</span>
        <span>{view.classes.map(entry=>entry.name).join(', ')}</span>
      </p>
      {view.scaleName&&<p className="admin-help" data-exam-scale-name>{t('detail.scaleUsed',{scale:view.scaleName==='default'?t('form.scaleDefault'):view.scaleName})}</p>}
    </div></div>
    {view.tooMany&&<p role="alert" className="admin-feedback error">{t('detail.tooManyRecords')}</p>}
    <div className="exam-detail-setup">
    <section className="admin-panel exam-detail-subjects">
      <div className="admin-panel-head"><h2>{t('detail.subjectsHeading')}</h2></div>
      <div className="admin-panel-body">
        <table className="admin-table" data-exam-subjects><thead><tr>
          <th>{t('col.subject')}</th><th>{t('col.fullMarks')}</th><th>{t('col.passMarks')}</th>
        </tr></thead><tbody>{view.subjects.map(subject=><tr key={subject.id}>
          <td>{subject.name}</td><td>{formatNumber(subject.full,digits)}</td><td>{formatNumber(subject.pass,digits)}</td>
        </tr>)}</tbody></table>
        <p className="admin-help" data-exam-bands>{t('detail.bandsHeading')}: {view.bands.map(band=>`${formatNumber(band.min,digits)}% ${band.label} (${formatNumber(band.point,digits)})`).join(' · ')}</p>
      </div>
    </section>
    {scope.manage&&<section className="admin-panel exam-detail-edit">
      <div className="admin-panel-head"><h2>{published?t('detail.editLockedHeading'):t('detail.editHeading')}</h2></div>
      <div className="admin-panel-body">
        {published
          ? <p className="admin-help" data-edit-locked>{t('detail.editLocked')}</p>
          : <details className="center-exam-edit" data-exam-edit><summary>{t('detail.editSummary')}</summary>
              <ExamShapeForm digits={digits} mode="edit"
                groups={view.classes}
                scales={scales}
                value={{id:view.id,name:view.name,type:view.type,date:view.date,scaleName:view.scaleName,
                  classIds:view.classes.map(entry=>entry.id),
                  subjects:view.subjects.map(subject=>({name:subject.name,full:subject.full,pass:subject.pass,parts:subject.parts})),
                  bands:view.bands}}/>
            </details>}
      </div>
    </section>}
    </div>
    <section className="admin-panel exam-detail-marks">
      <div className="admin-panel-head"><h2>{t('detail.enterMarksHeading')}</h2><span data-exam-progress>{formatNumber(view.students.length-readiness.missing,digits)} / {formatNumber(view.students.length,digits)}</span></div>
      <p className="admin-help exam-detail-section-help">{t('detail.marksHelp')}</p>
      <div className="admin-panel-body">
        {canCollect&&!published&&<SyncExamOnlyRoster exam={view.id} digits={digits}/>}
        {canCollect&&(!published||unlinked>0)&&<ExamGuestForm exam={view.id} classes={availableClasses} examShift={view.examShift} admissions={availableAdmissions.map(row=>({id:String(row._id),name:row.name,guardianPhone:row.guardianPhone,plan:row.plan,classGroup:String(row.classGroup||''),examShift:row.examShift||''}))} currentMonth={currentMonth}/>}
        <ExamMarksPanel examId={view.id} subjects={view.subjects} students={view.students} excluded={view.excluded} notSitting={view.notSitting} unlisted={view.unlisted}
          groupsHref={canGroup?`/admin/students/groups${view.classes.length===1?`?class=${view.classes[0].id}`:''}`:undefined} bands={view.bands}
          canWrite={scope.write===true} digits={digits} published={published}/>
      </div>
    </section>
    {/* Keep the publish component mounted across the draft→published transition: its action outcome
        remains visible, including queued or failed SMS, rather than disappearing on a section swap. */}
    {scope.publish&&<section className="admin-panel exam-detail-publish" data-exam-publish-step>
      <div className="admin-panel-head"><h2>{published?t('detail.publishedHeading'):t('detail.publishHeading')}</h2></div>
      {!published&&<p className="admin-help exam-detail-section-help">{t('results.publishStepHelp')}</p>}
      {!published&&readiness.ready&&<p className="notice-box" data-results-ready>
        {t('publish.readyBanner',{classes:view.classes.map(group=>group.name).join(', ')})}
      </p>}
      {!published&&!readiness.ready&&<div className="admin-help exam-detail-section-help" data-results-incomplete>
        <p>{!view.students.length?t('publish.noStudents'):view.strictReadiness?t('publish.mixedIncomplete',{count:formatNumber(readiness.missing,digits)}):t('publish.incompleteBanner',{count:formatNumber(readiness.missing,digits)})}</p>
        {readiness.blockers.length>0&&<ul data-results-blockers>
          {readiness.blockers.slice(0,5).map(student=><li key={student.id}>
            <a href={`#exam-row-${student.id}`}>{student.name}</a> — {t(student.reason==='subjects'?'publish.chooseSubjectsPrompt':'publish.finishMarksPrompt')}
            {scope.write===true&&<> <ExamParticipationButton examId={view.id} studentId={student.id} name={student.name} takesPart={false}/></>}
          </li>)}
        </ul>}
      </div>}
      <div className="admin-panel-body"><PublishCenterExam exam={view.id} published={published} sms={sms} digits={digits}
        ready={readiness.ready} blockIncomplete={view.strictReadiness&&!readiness.ready} pushAvailable={pushConfigured()} smsAllowed={canManageSms&&['admin','superadmin'].includes(scope.role)}/></div>
    </section>}
    {/* Only published results have a separate send-again action. The initial SMS decision is made
        in the publish prompt above, not in a disabled form for an unfinished draft. */}
    {scope.publish&&published&&<section className="admin-panel" data-exam-results-sms>
      <div className="admin-panel-head"><h2>{t('results.heading')}</h2></div>
      <p className="admin-help exam-detail-section-help">{t('results.panelHelp')}</p>
      <div className="admin-panel-body">
        {view.results.some(row=>row.grade==='ABSENT'&&Object.values(row.marks).some(mark=>!mark.absent&&mark.obtained!==null))&&<p role="alert" className="admin-feedback error" data-old-partial-absence>{t('individual.oldPartial')}</p>}
        <SendExamResults exam={view.id} published digits={digits} sample={sms?.sample} classes={view.classes} template={resultTemplate?.body} canSms={!!canSms}/>
        {canSms&&resultTemplate&&<IndividualResultSend exam={view.id} students={view.results.filter(row=>row.grade!=='ABSENT'&&!!row.position).map(row=>({id:row.studentId,name:row.name}))} body={resultTemplate.body} selectedStudent={view.results.some(row=>row.studentId===requestedStudent)?requestedStudent:undefined}/>}</div>
    </section>}
    <section className="admin-panel exam-detail-results">
      <div className="admin-panel-head"><h2>{t('detail.savedResultsHeading')}</h2><span>{formatNumber(view.results.length,digits)}</span></div>
      <p className="admin-help exam-detail-section-help">{t('detail.rankHelp')}</p>
      <div className="admin-panel-body"><ExamSummaryPanel summary={view.summary} digits={digits}/></div>
      <ExamResultsTable results={view.results} subjects={view.subjects} digits={digits} showClass={view.classes.length>1}/>
    </section>
  </main>;
}
