import {redirect} from 'next/navigation';
import {getTranslations} from 'next-intl/server';
import {getPortalUser} from '@/lib/portal-guard';
import {studentSchedule,currentMonth} from '@/lib/exam-routine/data';
import {validMonth} from '@/lib/exam-routine/rules';
import {dashboardDigits} from '@/lib/admin/digits';
import {ExamRoutineSheet} from '@/components/exams/monthly-routine';
import {PortalHero} from '@/components/portal/learner';
import {PrintProgressButton} from '@/components/progress/print-button';
export const dynamic='force-dynamic';
export default async function Page({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<{month?:string}>}){
 const {locale}=await params,user=await getPortalUser('student');if(!user)redirect(`/${locale}/login?callbackUrl=/${locale}/dashboard/exam-routine`);
 const query=await searchParams,month=query.month&&validMonth(query.month)?query.month:currentMonth();
 const [t,digits,data]=await Promise.all([getTranslations('examRoutine'),dashboardDigits(user.id),studentSchedule(user.id,month)]);
 const name=(locale==='en'?data?.className.en:data?.className.bn)||data?.className.bn||'';
 return <><PortalHero title={t('title')} name={user.name} showAnchors={false}/><section className="portal-area"><div className="wrap portal-container exam-routine-editor"><div className="exam-routine-toolbar"><div><h1>{t('title')}</h1><p>{t('studentHelp')}</p></div>{data?.shift&&<PrintProgressButton label={t('print')}/>}</div>
  <form method="get" className="exam-routine-filter"><label>{t('month')}<input type="month" name="month" className="admin-input" defaultValue={month}/></label><button className="admin-mini-button">{t('choose')}</button></form>
  {data?.needsShift?<p className="progress-callout">{t('needsShift')}</p>:data?.shift?<ExamRoutineSheet entries={data.entries} month={month} shift={data.shift} className={name} locale={locale} digits={digits}/>:<p className="exam-routine-empty">{t('unavailable')}</p>}
 </div></section></>;
}
