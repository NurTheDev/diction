import {redirect} from 'next/navigation';
import {ExamRoutineEditor} from '@/components/exams/monthly-routine';
import {AdminSectionTabs} from '@/components/admin/section-tabs';
import {operatorScope} from '@/lib/exam-routine/data';
export const dynamic='force-dynamic';
export default async function Page({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<{class?:string;shift?:string;month?:string;error?:string;notice?:string}>}){
 const {locale}=await params,scope=await operatorScope();if(!scope||scope.role==='teacher')redirect(`/${locale}/admin`);
 return <><AdminSectionTabs section="academics" role={scope.role} pathname="/admin/students/exam-routine"/><ExamRoutineEditor locale={locale} section="admin" query={await searchParams}/></>;
}
