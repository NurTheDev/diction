import type {Metadata} from 'next';
import {WeeklyReportScreen} from '@/components/portal/weekly-report-screen';
export const metadata:Metadata={robots:{index:false,follow:false}};
export const dynamic='force-dynamic';
export default async function Weekly({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<{student?:string;week?:string}>}){
  const [{locale},query]=await Promise.all([params,searchParams]);
  return <WeeklyReportScreen role="student" locale={locale} query={query}/>;
}
