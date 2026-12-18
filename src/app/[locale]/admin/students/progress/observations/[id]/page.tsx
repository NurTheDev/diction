import {redirect,notFound} from 'next/navigation';
import mongoose from 'mongoose';
import {progressScope,currentMonth} from '@/lib/progress/data';
import {classDuring} from '@/lib/progress/membership';
import {validMonth} from '@/lib/progress/rules';
import {CenterProgress} from '@/models/CenterProgress';
import {CenterStudent} from '@/models/CenterRecords';
import {ObservationJournal} from '@/components/progress/observation-journal';
export const dynamic='force-dynamic';
export default async function AdminJournal({params,searchParams}:{params:Promise<{locale:string;id:string}>;searchParams:Promise<{month?:string;error?:string;notice?:string}>}){
  const {locale,id}=await params,q=await searchParams,scope=await progressScope();
  if(!scope||scope.role==='teacher')redirect(`/${locale}/admin`);
  const month=q.month||currentMonth();
  if(!mongoose.isValidObjectId(id)||!validMonth(month)||month>currentMonth())notFound();
  const student=await CenterStudent.findOne({_id:id,status:{$ne:'removed'}})
    .select('name classGroup startMonth classHistory').lean<{name:{bn:string;en?:string};classGroup:unknown;startMonth:{year:number;month:number};classHistory:{classGroup:unknown;effectiveFrom:{year:number;month:number}}[]} | null>();
  if(!student)notFound();
  const saved=await CenterProgress.findOne({student:id,month}).select('classGroup').lean<{classGroup:unknown}|null>();
  const classId=saved?String(saved.classGroup):classDuring(student,month);
  if(!classId)notFound();
  return <ObservationJournal scope={scope} student={{id,name:(locale==='en'?student.name.en:student.name.bn)||student.name.bn}} month={month} classId={classId} locale={locale} section="admin" error={q.error} notice={q.notice}/>;
}
