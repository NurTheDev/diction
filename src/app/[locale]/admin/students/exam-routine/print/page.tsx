import {redirect} from 'next/navigation';
import {getTranslations} from 'next-intl/server';
import {Link} from '@/i18n/navigation';
import {CenterPrintButton} from '@/components/admin/center-print-button';
import {DepartmentBadge} from '@/components/admin/department-badge';
import {dayHeaders,type Language} from '@/components/admin/list-dates';
import {dashboardDigits} from '@/lib/admin/digits';
import {formatDate,formatMonth,formatNumber} from '@/lib/admin/format';
import {currentMonth,operatorScope} from '@/lib/exam-routine/data';
import {monthPapers} from '@/lib/exam-routine/month-data';
import {validMonth} from '@/lib/exam-routine/rules';
import {shownShift} from '@/lib/classes/class-shared';

export const dynamic='force-dynamic';

/** The month's exams of every class and shift, one small sheet each, four on an A4 page. */
export default async function Page({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<{month?:string}>}){
  const {locale}=await params,scope=await operatorScope();
  if(!scope||scope.role==='teacher')redirect(`/${locale}/admin`);
  const language:Language=locale==='en'?'en':'bn',asked=(await searchParams).month,month=asked&&validMonth(asked)?asked:currentMonth();
  const [t,digits,papers]=await Promise.all([getTranslations('examRoutine'),dashboardDigits(scope.userId),monthPapers(month,language,scope.classGroups)]);
  const names=dayHeaders(language),shiftOf=(shift:string)=>['morning','day','evening','night'].includes(shift)?t(`shift.${shift as 'morning'}`):shownShift(shift);
  return <>
    <div className="admin-heading no-print"><div><Link href="/admin/students/exam-routine" className="text-link">← {t('title')}</Link><h1>{t('auto.printTitle')}</h1><p>{t('auto.printHelp')}</p></div>{!!papers.length&&<CenterPrintButton/>}</div>
    <form className="admin-filter no-print" method="get"><label><span>{t('month')}</span><input type="month" name="month" className="admin-input" defaultValue={month}/></label><button className="button button-navy">{t('auto.showMonth')}</button></form>
    {papers.length?<div className="rp-sheets rp-exams theme-keep">{papers.map(paper=><article key={`${paper.classId}${paper.shift}`} data-exam-sheet>
      <header><p>{t('centerName')}</p><h2>{paper.className}{shiftOf(paper.shift)&&` · ${shiftOf(paper.shift)}`}</h2><span>{t('sheetTitle')} · {formatMonth(month,digits,language)} · {t('auto.marksLine',{full:formatNumber(paper.fullMarks,digits),pass:formatNumber(paper.passMarks,digits)})}</span></header>
      <table><tbody>{paper.days.map(day=><tr key={day.date}><th scope="row">{formatDate(day.date,digits,language)}<small>{names[new Date(`${day.date}T00:00:00Z`).getUTCDay()]}</small></th>
        <td>{day.exams.map(exam=><p key={exam.subject}><strong>{exam.subject}</strong>{exam.groups.map(group=><DepartmentBadge key={group} group={group}/>)}{exam.syllabus&&<>: {exam.syllabus}</>}</p>)}</td></tr>)}</tbody></table>
      <footer>{t('auto.printNote')}</footer></article>)}</div>:<p className="admin-empty">{t('empty')}</p>}
  </>;
}
