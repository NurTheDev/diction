import mongoose from 'mongoose';
import {requireFeaturePage} from '@/lib/admin/guard';
import {loadCashStudent,todayCenterCash} from '@/actions/center-daily';
import {DailyCollection} from '@/components/admin/money/center-daily-collection';
import {smsDialogData} from '@/lib/center/sms-dialog-data';
import { AdminSectionTabs } from "@/components/admin/section-tabs";
export const dynamic='force-dynamic';
export default async function Daily({searchParams}:{searchParams:Promise<{student?:string;year?:string;month?:string;fee?:string}>}){const user=await requireFeaturePage('payments','write');const q=await searchParams,today=await todayCenterCash(),year=Number(q.year)||Number(today.today.slice(0,4)),month=Number(q.month)||0;let initial=null;if(q.student&&mongoose.isValidObjectId(q.student))try{initial=await loadCashStudent(q.student,year)}catch{}
 // The payment success screen offers "Send receipt SMS": the same dialog, pre-filled with this receipt.
 const sms=await smsDialogData();
 return (
    <>
      <AdminSectionTabs section="finance" role={user.role} pathname="/admin/students/collect" />
      <DailyCollection initial={initial} initialMonth={month>=1&&month<=12?month:0} initialExtra={q.fee==='admission'?'admission':''} initialToday={today} sms={sms}/>
    </>
  );}
