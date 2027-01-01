import {getTranslations} from 'next-intl/server';
import {Link} from '@/i18n/navigation';
import {AdminSectionTabs} from '@/components/admin/section-tabs';
import {DepartmentBadge} from '@/components/admin/department-badge';
import {RoutineSheetSetup,RoutineSheetUse} from '@/components/admin/routine/routine-sheet';
import {dayHeaders,type Language} from '@/components/admin/list-dates';
import {dashboardDigits} from '@/lib/admin/digits';
import {formatDigits,formatNumber} from '@/lib/admin/format';
import {formatDate} from '@/lib/admin/helpers';
import {requireFeaturePage} from '@/lib/admin/guard';
import {shiftIn,shiftLabelsOf} from '@/lib/classes/class-shared';
import {WEEK_ORDER} from '@/lib/routine/centre-plan';
import {sheetState} from '@/lib/routine/sheet';
import type {DayChange,SheetLesson,SheetMark} from '@/lib/routine/sheet-grid';
import {clock12Word} from '@/lib/routine/time';

export const dynamic='force-dynamic';
export const maxDuration=60;

/** "B7" from a row and a column counted from zero. */
const cellName=({row,col}:SheetMark):string=>{let name='',left=col+1;for(;left>0;left=Math.floor((left-1)/26))name=String.fromCharCode(65+(left-1)%26)+name;return `${name}${row+1}`};

/** The weekly routine from the office's own spreadsheet: what it sent, what that changes, and one button to start it. */
export default async function RoutineSheetPage({params}:{params:Promise<{locale:string}>}){
  const admin=await requireFeaturePage('schedule','write'),{locale}=await params,language:Language=locale==='en'?'en':'bn';
  const [t,tc,digits,state]=await Promise.all([getTranslations('routine.sheet'),getTranslations('classAdmin'),dashboardDigits(admin.id),sheetState()]);
  const when=(date:Date)=>formatDigits(formatDate(date,language),digits),number=(value:number)=>formatNumber(value,digits),days=dayHeaders(language),labels=shiftLabelsOf(tc);
  const check=state.draft?.check,errors=check?.marks.filter(mark=>mark.kind==='error')||[],clashes=check?.marks.filter(mark=>mark.kind==='clash')||[];
  const byClass=new Map<string,DayChange[]>();
  for(const change of check?.changes||[]){const key=`${change.classId}|${change.shift}`;byClass.set(key,[...(byClass.get(key)||[]),change])}
  const teacherOf=(id:string)=>check?.names.teachers.find(row=>row.id===id)?.name||'';
  const marks=(list:SheetMark[])=><ul className="rs-marks">{list.map((mark,index)=><li key={index}><strong>{t('cell',{cell:cellName(mark)})}</strong> {t(`marks.${mark.code}`,mark.params)}</li>)}</ul>;
  const lesson=(row:SheetLesson)=><>{clock12Word(row.start,digits)} {(language==='en'&&row.subjectEn)||row.subjectBn}{teacherOf(row.teacher)&&` · ${teacherOf(row.teacher)}`}{row.room&&` · ${row.room}`} <DepartmentBadge group={row.group}/></>;
  return <><AdminSectionTabs section="classes" role={admin.role} pathname="/admin/routine/master" search={{}}/>
    <div className="admin-heading"><div><Link href="/admin/routine/master" className="text-link">← {t('back')}</Link><h1>{t('title')}</h1><p className="admin-help">{t('sub')}</p></div></div>
    {state.draft&&check?<section className="admin-panel rs-panel" data-sheet-draft={errors.length?'errors':check.changes.length?'ready':'same'}>
      <h2>{t('waitingTitle')}</h2><p className="admin-help">{t('sentAt',{when:when(state.draft.sentAt)})}</p>
      {!!errors.length&&<div role="alert" className="admin-feedback error" data-sheet-errors><strong>{t('errorsTitle',{count:number(errors.length)})}</strong><p>{t('errorsHelp')}</p>{marks(errors)}</div>}
      {!!clashes.length&&<details className="rs-clashes" data-sheet-clashes open={!errors.length}><summary>{t('clashTitle',{count:number(clashes.length)})}</summary><p className="admin-help">{t('clashHelp')}</p>{marks(clashes)}</details>}
      {check.changes.length?<><h3>{t('changesTitle',{classes:number(new Set(check.changes.map(change=>change.classId)).size),days:number(check.changes.length)})}</h3>
        {!!check.noTeacher&&<p className="admin-help">{t('noTeacher',{count:number(check.noTeacher)})}</p>}
        {[...byClass].map(([key,list])=>{const [classId,shift]=key.split('|');return <details key={key} className="rs-class" data-sheet-class={classId} open={byClass.size<=3}>
          <summary><strong>{[check.classTitles.get(classId)?.[language],shiftIn(shift,labels)].filter(Boolean).join(' · ')}</strong><span>{t('classDays',{count:number(list.length)})}</span></summary>
          <dl>{WEEK_ORDER.flatMap(weekday=>list.filter(change=>change.weekday===weekday)).map(change=><div key={change.weekday}><dt>{days[change.weekday]}</dt><dd>
            {change.type!==change.before&&<p>{t(change.type==='off'?'toOff':change.type==='exam'?'toExam':'toClass')}</p>}
            {!!change.removed.length&&<ul className="rs-out" aria-label={t('goes')}>{change.removed.map((row,index)=><li key={index}><del>{lesson(row)}</del></li>)}</ul>}
            {!!change.added.length&&<ul className="rs-in" aria-label={t('comes')}>{change.added.map((row,index)=><li key={index}><ins>{lesson(row)}</ins></li>)}</ul>}
          </dd></div>)}</dl></details>})}</>:!errors.length&&<p>{t('noChange')}</p>}
    </section>:<section className="admin-panel rs-panel" data-sheet-draft="none"><p>{t('none')}</p>{state.usedAt&&<p className="admin-help">{t('usedAt',{when:when(state.usedAt)})}</p>}</section>}
    {/* Outside the panel, so its answer stays on the screen when the draft is gone. */}
    <RoutineSheetUse sign={state.draft?.sign||''} ready={!!check&&!errors.length&&!!check.changes.length}/>
    <section className="admin-panel rs-panel">
      {state.linked&&<p role="status">{state.seenAt?t('setup.linked',{when:when(state.seenAt)}):t('setup.waiting')}</p>}
      <RoutineSheetSetup linked={state.linked}/>
      <h2>{t('howTitle')}</h2><ul className="cloud-steps rs-how">{(t.raw('how') as string[]).map(line=><li key={line}>{line}</li>)}</ul>
      <p><Link href="/admin/routine/print" className="text-link">{t('print')}</Link></p>
    </section></>;
}
