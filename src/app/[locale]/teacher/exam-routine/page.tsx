import {redirect} from 'next/navigation';
import {getTranslations} from 'next-intl/server';
import {getPortalUser} from '@/lib/portal-guard';
import {operatorScope} from '@/lib/exam-routine/data';
import {ExamRoutineEditor} from '@/components/exams/monthly-routine';
import {PortalHero} from '@/components/portal/learner';
export const dynamic='force-dynamic';
export default async function Page({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<{class?:string;shift?:string;month?:string;error?:string;notice?:string}>}){
 const {locale}=await params,user=await getPortalUser('teacher'),scope=await operatorScope();if(!user||!scope||scope.role!=='teacher')redirect(`/${locale}/teacher`);
 const t=await getTranslations('examRoutine');return <><PortalHero title={t('title')} name={user.name} showAnchors={false}/><section className="portal-area"><div className="wrap portal-container"><ExamRoutineEditor locale={locale} section="teacher" query={await searchParams}/></div></section></>;
}
