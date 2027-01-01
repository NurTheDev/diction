import {redirect} from 'next/navigation';
import {getTranslations} from 'next-intl/server';
import {Link} from '@/i18n/navigation';
import {DepartmentBadge} from '@/components/admin/department-badge';
import {RoutineSheetSetup,RoutineSheetUse} from '@/components/admin/routine/routine-sheet';
import {AdminSectionTabs} from '@/components/admin/section-tabs';
import type {Language} from '@/components/admin/list-dates';
import {dashboardDigits} from '@/lib/admin/digits';
import {formatDate as dayOf,formatDigits,formatMonth,formatNumber} from '@/lib/admin/format';
import {formatDate} from '@/lib/admin/helpers';
import {CLASS_SHIFT_KEYS,shownShift} from '@/lib/classes/class-shared';
import {examSheetScope} from '@/lib/exam-routine/data';
import {examSheetState} from '@/lib/exam-routine/sheet';
import {USUAL_MARKS,type ExamLine,type ExamMark} from '@/lib/exam-routine/sheet-grid';
import {isStudentGroup} from '@/lib/exams/subject-groups';
import {cellName} from '@/lib/routine/sheet-grid';

export const dynamic='force-dynamic';
export const maxDuration=60;

/** The exam routine of a month from the office's own spreadsheet: what it sent, what that changes, one button to start it. */
export default async function ExamSheetPage({params}:{params:Promise<{locale:string}>}){
  const {locale}=await params,scope=await examSheetScope();
  if(!scope)redirect(`/${locale}/admin`);
  const language:Language=locale==='en'?'en':'bn';
  const [t,own,groups,exam,digits,state]=await Promise.all([getTranslations('routine.sheet'),getTranslations('examRoutine.sheet'),getTranslations('exams.groups'),getTranslations('examRoutine'),dashboardDigits(scope.userId),examSheetState()]);
  const when=(date:Date)=>formatDigits(formatDate(date,language),digits),number=(value:number)=>formatNumber(value,digits),shiftName=(shift:string)=>{const key=[...CLASS_SHIFT_KEYS,'general' as const].find(one=>one===shift);return key?exam(`shift.${key}`):shownShift(shift)};
  const check=state.draft?.check,errors=check?.marks.filter(mark=>mark.kind==='error')||[],warnings=check?.marks.filter(mark=>mark.kind==='clash')||[];
  const note=({code,params:{group='',...rest}}:ExamMark)=>own(`marks.${code}`,{...rest,group:isStudentGroup(group)?groups(group):''});
  const marks=(list:ExamMark[])=><ul className="rs-marks">{list.map((mark,index)=><li key={index}><strong>{t('cell',{cell:cellName(mark)})}</strong> {note(mark)}</li>)}</ul>;
  const line=(row:ExamLine)=><>{dayOf(row.date,digits,language)} · {row.subject}{(row.fullMarks!==USUAL_MARKS.full||row.passMarks!==USUAL_MARKS.pass)&&` · ${own('marksLine',{full:number(row.fullMarks),pass:number(row.passMarks)})}`}{row.syllabus&&` · ${row.syllabus}`} {row.groups.map(group=><DepartmentBadge key={group} group={group}/>)}</>;
  const title=(classId:string,shift:string)=>[check?.titles.get(classId)?.[language],shiftName(shift)].filter(Boolean).join(' · ');
  const many=check?.changes.reduce((sum,row)=>sum+row.added.length+row.edited.length+row.removed.length,0)||0;
  return <><AdminSectionTabs section="exams" role={scope.role} pathname="/admin/students/exam-routine"/>
    <div className="admin-heading"><div><Link href="/admin/students/exam-routine" className="text-link">← {exam('title')}</Link><h1>{own('title')}</h1><p className="admin-help">{own('sub')}</p></div></div>
    {state.draft&&check?<section className="admin-panel rs-panel" data-sheet-draft={errors.length?'errors':many?'ready':'same'}>
      <h2>{check.month?own('waitingTitle',{month:formatMonth(check.month,digits,language)}):t('waitingTitle')}</h2><p className="admin-help">{t('sentAt',{when:when(state.draft.sentAt)})} {own('read',{tables:number(check.tables),lines:number(check.lines)})}</p>
      {!!errors.length&&<div role="alert" className="admin-feedback error" data-sheet-errors><strong>{t('errorsTitle',{count:number(errors.length)})}</strong><p>{t('errorsHelp')}</p>{marks(errors)}</div>}
      {!!warnings.length&&<details className="rs-clashes" data-sheet-clashes open={!errors.length}><summary>{own('clashTitle',{count:number(warnings.length)})}</summary><p className="admin-help">{own('clashHelp')}</p>{marks(warnings)}</details>}
      {many?<><h3>{own('changesTitle',{classes:number(new Set(check.changes.map(row=>row.classId)).size),count:number(many)})}</h3>
        {!!check.noSyllabus&&<p className="admin-help">{own('noSyllabus',{count:number(check.noSyllabus)})}</p>}
        {check.changes.map(({classId,shift,added,edited,removed})=><details key={`${classId}|${shift}`} className="rs-class" data-sheet-class={classId} open={check.changes.length<=3}>
          <summary><strong>{title(classId,shift)}</strong><span>{own('classExams',{count:number(added.length+edited.length+removed.length)})}</span></summary>
          <dl>{!!added.length&&<div><dt>{own('added')}</dt><dd><ul className="rs-in">{added.map((row,index)=><li key={index}><ins>{line(row)}</ins></li>)}</ul></dd></div>}
            {!!edited.length&&<div><dt>{own('edited')}</dt><dd>{edited.map(({id,before,after})=><div key={id}><ul className="rs-out"><li><del>{line(before)}</del></li></ul><ul className="rs-in"><li><ins>{line(after)}</ins></li></ul></div>)}</dd></div>}
            {!!removed.length&&<div><dt>{own('removed')}</dt><dd><ul className="rs-out">{removed.map(row=><li key={row.id}><del>{line(row.line)}</del></li>)}</ul></dd></div>}</dl></details>)}</>:!errors.length&&<p>{t('noChange')}</p>}
      {!!check.kept.length&&<details className="rs-class" data-sheet-kept><summary><strong>{own('kept')}</strong><span>{own('classExams',{count:number(check.kept.length)})}</span></summary><p className="admin-help">{own('keptHelp')}</p>
        <ul>{check.kept.map((row,index)=><li key={index}>{title(row.classId,row.shift)}: {line(row.line)}</li>)}</ul></details>}
    </section>:<section className="admin-panel rs-panel" data-sheet-draft="none"><p>{t('none')}</p>{state.usedAt&&<p className="admin-help">{t('usedAt',{when:when(state.usedAt)})}</p>}</section>}
    {/* Outside the panel, so its answer stays on the screen when the draft is gone. */}
    <RoutineSheetUse exams sign={state.draft?.sign||''} ready={!!check&&!errors.length&&!!many}/>
    <section className="admin-panel rs-panel">
      {state.linked&&<p role="status">{state.seenAt?t('setup.linked',{when:when(state.seenAt)}):t('setup.waiting')}</p>}
      <RoutineSheetSetup exams linked={state.linked}/>
      <h2>{own('howTitle')}</h2><ul className="cloud-steps rs-how">{(own.raw('how') as string[]).map(row=><li key={row}>{row}</li>)}</ul>
      <p><Link href="/admin/students/exam-routine/print" className="text-link">{t('print')}</Link></p>
    </section></>;
}
