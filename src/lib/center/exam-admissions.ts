import 'server-only';
import mongoose from 'mongoose';
import {CenterExamAdmission,CenterExamFeePayment,CenterExamParticipant} from '@/models/CenterRecords';
import {examOnlyFees,type ExamOnlyAdmission,type ExamOnlyPayment} from '@/lib/exams/exam-only-fees';
import {dhakaCalendar} from './month-status';

export interface ExamAdmissionRow{
  id:string;name:string;guardianPhone:string;classGroup:string;examShift:string;group:string;smsOptOut:boolean;plan:'one_time'|'monthly';amount:number;startMonth:string;
  status:'active'|'closed';endMonth?:string;paid:number;due:number;charged:number;
  months:{month:string;charge:number;paid:number;due:number}[];
  payments:{id:string;month:string;amount:number;paidOn:string;receiptNo:string;status:string}[];
}
export const currentExamMonth=(now=new Date())=>{const {year,month}=dhakaCalendar(now);return `${year}-${String(month).padStart(2,'0')}`};

/** Admin-only call sites. Never import this reader into the shared teacher exam view. */
export function examAdmissionFilter(ids?:string[],search=''){
  if(ids)return {_id:{$in:ids.filter(id=>mongoose.isValidObjectId(id))}};
  const escaped=search.trim().slice(0,80).replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  return escaped?{$or:[{name:{$regex:escaped,$options:'i'}},{guardianPhone:{$regex:escaped}}]}:{};
}
export async function examAdmissionCount(search=''):Promise<number>{return CenterExamAdmission.countDocuments(examAdmissionFilter(undefined,search))}
export async function examAdmissionRows(ids?:string[],page=1,search=''):Promise<ExamAdmissionRow[]>{
  const filter=examAdmissionFilter(ids,search);
  const safePage=Number.isSafeInteger(page)&&page>0?Math.min(page,10000):1;
  const admissions=await CenterExamAdmission.find(filter).sort({createdAt:-1})
    .skip(ids?0:(safePage-1)*30).limit(ids?500:30).lean<(ExamOnlyAdmission&{
      _id:mongoose.Types.ObjectId;name:string;guardianPhone:string;classGroup?:mongoose.Types.ObjectId;examShift?:string;group?:string;smsOptOut?:boolean;status:'active'|'closed';startMonth:string;endMonth?:string
    })[]>();
  const payments=await CenterExamFeePayment.find({admission:{$in:admissions.map(a=>a._id)}})
    .select('_id admission month amount paidOn receiptNo status').sort({createdAt:-1}).limit(10001).lean<{
      _id:mongoose.Types.ObjectId;admission:mongoose.Types.ObjectId;month:string;amount:number;paidOn:string;receiptNo:string;status:'valid'|'void'
    }[]>();
  if(payments.length>10000)throw Error('TOO_MANY_EXAM_PAYMENTS');
  const current=currentExamMonth();
  return admissions.map(row=>{
    const own=payments.filter(payment=>String(payment.admission)===String(row._id));
    const summary=examOnlyFees(row,own as ExamOnlyPayment[],current);
    return {id:String(row._id),name:row.name,guardianPhone:row.guardianPhone,classGroup:String(row.classGroup||''),examShift:row.examShift||'',group:row.group||'',smsOptOut:!!row.smsOptOut,plan:row.plan,amount:row.amount,
      startMonth:row.startMonth,status:row.status,endMonth:row.endMonth,paid:summary.paid,due:summary.due,charged:summary.charged,
      months:summary.rows,payments:own.map(payment=>({id:String(payment._id),month:payment.month,amount:payment.amount,paidOn:payment.paidOn,receiptNo:payment.receiptNo,status:payment.status}))};
  });
}

export async function examAdmissionsForExam(examId:string):Promise<ExamAdmissionRow[]>{
  const registrations=await CenterExamParticipant.find({exam:examId,admission:{$exists:true}}).select('admission').lean<{admission:mongoose.Types.ObjectId}[]>();
  return examAdmissionRows([...new Set(registrations.map(row=>String(row.admission)))]);
}
