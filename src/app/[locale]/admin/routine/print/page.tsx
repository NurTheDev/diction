import {getTranslations} from 'next-intl/server';
import {Link} from '@/i18n/navigation';
import {CenterPrintButton} from '@/components/admin/center-print-button';
import {DepartmentBadge} from '@/components/admin/department-badge';
import {dayHeaders,type Language} from '@/components/admin/list-dates';
import {dashboardDigits} from '@/lib/admin/digits';
import {requireFeaturePage} from '@/lib/admin/guard';
import {shiftIn,shiftLabelsOf} from '@/lib/classes/class-shared';
import {WEEK_ORDER} from '@/lib/routine/centre-plan';
import {routineSheets} from '@/lib/routine/centre-week';
import {clock12Word} from '@/lib/routine/time';

export const dynamic='force-dynamic';

/** The weekly routine on paper, one small sheet for each shift and department, four on an A4 page. */
export default async function RoutinePrint({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<{class?:string}>}){
  const admin=await requireFeaturePage('schedule'),{locale}=await params,query=await searchParams,language:Language=locale==='en'?'en':'bn';
  const [t,r,tc,common,digits,all]=await Promise.all([getTranslations('routine.centre'),getTranslations('routine'),getTranslations('classAdmin'),getTranslations('common'),dashboardDigits(admin.id),routineSheets(language)]);
  const classes=[...new Map(all.map(sheet=>[sheet.classId,sheet.className]))],labels=shiftLabelsOf(tc),names=dayHeaders(language);
  const sheets=all.filter(sheet=>!classes.some(([id])=>id===query.class)||sheet.classId===query.class);
  return <>
    <div className="admin-heading no-print"><div><Link href="/admin/routine/master" className="text-link">← {t('back')}</Link><h1>{t('printTitle')}</h1><p>{t('printHelp')}</p></div>{!!sheets.length&&<CenterPrintButton/>}</div>
    {classes.length>1&&<form className="admin-filter no-print" method="get"><label><span>{r('master.classLabel')}</span><select className="admin-select" name="class" defaultValue={query.class||''}>
      <option value="">{t('allClasses')}</option>{classes.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label><button className="button button-navy">{r('master.show')}</button></form>}
    {sheets.length?<div className="rp-sheets theme-keep">{sheets.map(sheet=><article key={`${sheet.classId}${sheet.shift}${sheet.group}`} data-routine-sheet>
      <header><p>{common('brand')}</p><h2>{sheet.className}{shiftIn(sheet.shift,labels)&&` · ${shiftIn(sheet.shift,labels)}`} <DepartmentBadge group={sheet.group}/></h2>{sheet.room&&<span>{r('master.roomWord',{room:sheet.room})}</span>}</header>
      <table><tbody>{WEEK_ORDER.map(weekday=>{const day=sheet.days[weekday];return <tr key={weekday}><th scope="row">{names[weekday]}</th>
        {day.periods.length?day.periods.map((period,index)=><td key={index} colSpan={index===day.periods.length-1?Math.max(1,sheet.columns-index):1}><small>{clock12Word(period.start,digits)}</small><strong>{(language==='en'&&period.subjectEn)||period.subjectBn}</strong><span>{period.teacherName}</span></td>)
          :<td colSpan={sheet.columns} className="rp-none">{r(day.type==='exam'?'day.type.exam':'day.type.off')}</td>}</tr>})}</tbody></table>
      <footer>{t('printNote')}</footer></article>)}</div>:<p className="admin-empty">{t('noSheets')}</p>}
  </>;
}
