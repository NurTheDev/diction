import {redirect} from 'next/navigation';
import {getPortalUser} from '@/lib/portal-guard';
import {teacherCan} from '@/lib/portal/teacher-record-access';
import {teacherClassGroups} from '@/lib/exams/exam-scope';
import {CenterClassGroup} from '@/models/CenterRecords';
import {liveThisMonthUnpaid} from '@/lib/center/this-month-unpaid';
import {MonthUnpaidList} from '@/components/admin/month-unpaid-list';
import {dashboardDigits} from '@/lib/admin/digits';
export const dynamic='force-dynamic';
type Group={_id:unknown;name:{bn:string;en?:string};academicYear:number;shift?:string};
export default async function TeacherMonthUnpaid({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<{class?:string}>}){
  const [{locale},query]=await Promise.all([params,searchParams]);
  const user=await getPortalUser('teacher');
  if(!user)redirect(`/${locale}/login?callbackUrl=/${locale}/teacher/monthly-unpaid`);
  if(!teacherCan('payments',user.featurePermissions))redirect(`/${locale}/teacher`);
  const now=new Date();
  const ids=await teacherClassGroups(user.id);
  const groups=await CenterClassGroup.find({_id:{$in:ids},active:true}).select('name academicYear shift')
    .sort({academicYear:-1,'name.bn':1,_id:1}).limit(201).lean<Group[]>();
  const selected=groups.find(g=>String(g._id)===query.class);
  let rows:Awaited<ReturnType<typeof liveThisMonthUnpaid>>=[],failed=groups.length>200;
  if(selected&&!failed)try{rows=await liveThisMonthUnpaid(String(selected._id),now)}catch{failed=true}
  return <section className="portal-area"><div className="wrap portal-container"><MonthUnpaidList groups={groups} selected={selected} rows={rows} failed={failed} locale={locale} digits={await dashboardDigits(user.id)} now={now} teacher/></div></section>;
}
