import {redirect} from 'next/navigation';
import {getTranslations} from 'next-intl/server';
import {Link} from '@/i18n/navigation';
import {dayHeaders,type Language} from '@/components/admin/list-dates';
import {AdminSectionTabs} from '@/components/admin/section-tabs';
import {ExamMonthMaker} from '@/components/exams/month-maker';
import {dashboardDigits} from '@/lib/admin/digits';
import {dhakaDay} from '@/lib/admin/today';
import {currentMonth,operatorScope} from '@/lib/exam-routine/data';
import {monthBoard} from '@/lib/exam-routine/month-data';
import {validMonth} from '@/lib/exam-routine/rules';

export const dynamic='force-dynamic';
export const maxDuration=60;

const following=(month:string)=>{const [year,number]=month.split('-').map(Number);return number===12?`${year+1}-01`:`${year}-${String(number+1).padStart(2,'0')}`};

/** The exam routine of a month for every class: check it, add what is known of the syllabus, save once. */
export default async function Page({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<{month?:string}>}){
  const {locale}=await params,scope=await operatorScope();
  if(!scope||scope.role==='teacher'||!scope.write)redirect(`/${locale}/admin`);
  const language:Language=locale==='en'?'en':'bn',today=dhakaDay(),asked=(await searchParams).month,now=currentMonth();
  // From the 20th on the office is busy with the next month.
  const month=asked&&validMonth(asked)&&asked>=now?asked:Number(today.slice(8))>=20?following(now):now;
  const [t,digits,board]=await Promise.all([getTranslations('examRoutine'),dashboardDigits(scope.userId),monthBoard(month,language,scope.classGroups)]);
  const shiftNames={morning:t('shift.morning'),day:t('shift.day'),evening:t('shift.evening'),night:t('shift.night'),general:''};
  return <><AdminSectionTabs section="exams" role={scope.role} pathname="/admin/students/exam-routine"/>
    <div className="admin-heading"><div><Link href="/admin/students/exam-routine" className="text-link">← {t('title')}</Link><h1>{t('auto.title')}</h1><p className="admin-help">{t('auto.sub')}</p></div></div>
    <form className="admin-filter" method="get"><label><span>{t('month')}</span><input type="month" name="month" className="admin-input" min={now} defaultValue={month}/></label><button className="button button-navy">{t('auto.showMonth')}</button></form>
    {board.length?<ExamMonthMaker key={month} board={board} month={month} today={today} weekdays={dayHeaders(language)} digits={digits} language={language} shiftNames={shiftNames}/>:<p className="admin-empty">{t('noClasses')}</p>}</>;
}
