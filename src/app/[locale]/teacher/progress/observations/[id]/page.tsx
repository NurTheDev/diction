import {redirect,notFound} from 'next/navigation';
import mongoose from 'mongoose';
import {getTranslations} from 'next-intl/server';
import {PortalHero} from '@/components/portal/learner';
import {getPortalUser} from '@/lib/portal-guard';
import {progressScope,currentMonth,covers} from '@/lib/progress/data';
import {classDuring} from '@/lib/progress/membership';
import {validMonth} from '@/lib/progress/rules';
import {CenterStudent} from '@/models/CenterRecords';
import {ObservationJournal} from '@/components/progress/observation-journal';
export const dynamic='force-dynamic';
export default async function TeacherJournal({params,searchParams}:{params:Promise<{locale:string;id:string}>;searchParams:Promise<{month?:string;error?:string;notice?:string}>}){
  const {locale,id}=await params,q=await searchParams,user=await getPortalUser('teacher'),scope=await progressScope();
  if(!user||!scope||scope.role!=='teacher')redirect(`/${locale}/teacher`);
  const month=q.month||currentMonth();
  if(!mongoose.isValidObjectId(id)||!validMonth(month)||month>currentMonth())notFound();
  const student=await CenterStudent.findOne({_id:id,status:{$ne:'removed'}})
    .select('name classGroup startMonth classHistory').lean<{name:{bn:string;en?:string};classGroup:unknown;startMonth:{year:number;month:number};classHistory:{classGroup:unknown;effectiveFrom:{year:number;month:number}}[]} | null>();
  const classId=student?classDuring(student,month):null;
  if(!student||!classId||String(student.classGroup)!==classId||!covers(scope,classId))notFound();
  const t=await getTranslations('progress');
  return <><PortalHero title={t('observationTitle')} name={user.name} showAnchors={false}/><section className="portal-area"><div className="wrap portal-container">
    <ObservationJournal scope={scope} student={{id,name:(locale==='en'?student.name.en:student.name.bn)||student.name.bn}} month={month} classId={classId} locale={locale} section="teacher" error={q.error} notice={q.notice}/>
  </div></section></>;
}
