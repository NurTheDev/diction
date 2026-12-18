import {redirect} from 'next/navigation';
import {getTranslations} from 'next-intl/server';
import {Link} from '@/i18n/navigation';
import {getPortalUser} from '@/lib/portal-guard';
import {familySchedule,currentMonth} from '@/lib/exam-routine/data';
import {validMonth} from '@/lib/exam-routine/rules';
import {dashboardDigits} from '@/lib/admin/digits';
import {ExamRoutineSheet} from '@/components/exams/monthly-routine';
import {PortalHero} from '@/components/portal/learner';
import {PrintProgressButton} from '@/components/progress/print-button';
export const dynamic='force-dynamic';
export default async function Page({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<{student?:string;month?:string}>}){
 const {locale}=await params,user=await getPortalUser('parent');if(!user)redirect(`/${locale}/login?callbackUrl=/${locale}/parent/exam-routine`);
 const query=await searchParams,month=query.month&&validMonth(query.month)?query.month:currentMonth();
 const [t,digits,{linked,data}]=await Promise.all([getTranslations('examRoutine'),dashboardDigits(user.id),familySchedule(user.id,'parent',month,query.student)]);
 const name=(locale==='en'?data?.className.en:data?.className.bn)||data?.className.bn||'';
 return <><PortalHero title={t('title')} name={user.name} showAnchors={false}/><section className="portal-area"><div className="wrap portal-container exam-routine-editor"><div className="exam-routine-toolbar"><div><h1>{t('title')}</h1><p>{t('studentHelp')}</p></div>{data?.shift&&<PrintProgressButton label={t('print')}/>}</div>
  {linked.length>1&&<nav className="history-tabs" aria-label={t('student')}>{linked.map(item=><Link key={item.id} href={`/parent/exam-routine?student=${item.id}&month=${month}`} aria-current={query.student===item.id?'page':undefined}>{item.name}</Link>)}</nav>}
  <form method="get" className="exam-routine-filter">{linked.length>0&&<input type="hidden" name="student" value={linked.find(item=>item.id===query.student)?.id||linked[0].id}/>}<label>{t('month')}<input type="month" name="month" className="admin-input" defaultValue={month}/></label><button className="admin-mini-button">{t('choose')}</button></form>
  {data?.needsShift?<p className="progress-callout">{t('needsShift')}</p>:data?.shift?<ExamRoutineSheet entries={data.entries} month={month} shift={data.shift} className={name} locale={locale} digits={digits}/>:<p className="exam-routine-empty">{t('unavailable')}</p>}
 </div></section></>;
}
