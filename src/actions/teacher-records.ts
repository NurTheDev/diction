'use server';
import {revalidatePath} from 'next/cache';
import {z} from 'zod';
import {requireTeacherStudent} from '@/lib/portal/teacher-record-access';
import {normalizePhone} from '@/lib/center/phone';
import {recordCenterCash} from '@/lib/center/cash-batch';
import {CenterStudent} from '@/models/CenterRecords';
import {audit} from '@/lib/admin/helpers';

export type TeacherRecordState={status:'idle'|'ok'|'invalid'|'denied'};
const contact=z.object({id:z.string().regex(/^[a-f\d]{24}$/i),revision:z.coerce.number().int().min(0),guardianName:z.string().trim().min(1).max(120),guardianPhone:z.string(),address:z.string().trim().max(500),notes:z.string().trim().max(3000)});
function refresh(){for(const lang of ['bn','en'])revalidatePath(`/${lang}/teacher/records`)}
export async function saveTeacherContact(_:TeacherRecordState,form:FormData):Promise<TeacherRecordState>{
  const parsed=contact.safeParse(Object.fromEntries(form));
  if(!parsed.success)return {status:'invalid'};
  const {id,revision,guardianName,address,notes}=parsed.data,guardianPhone=normalizePhone(parsed.data.guardianPhone);
  if(!guardianPhone)return {status:'invalid'};
  try{
    const {teacher,groups}=await requireTeacherStudent('students',id,'write');
    const changed=await CenterStudent.updateOne({_id:id,classGroup:{$in:groups},status:{$ne:'removed'},revision},{$set:{guardianName,guardianPhone,address,notes},$inc:{revision:1}},{runValidators:true});
    if(!changed.modifiedCount)return {status:'invalid'};
    await audit(teacher.id,'teacher.student.contact',id);refresh();return {status:'ok'};
  }catch{return {status:'denied'}}
}
const cash=z.object({id:z.string().regex(/^[a-f\d]{24}$/i),requestId:z.string().uuid(),year:z.coerce.number().int().min(1900).max(2200),month:z.coerce.number().int().min(1).max(12),amount:z.coerce.number().int().min(1).max(100000000),receiptNo:z.string().trim().regex(/^\d{1,120}$/),paidOn:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),note:z.string().trim().max(1000)});
export async function collectTeacherPayment(_:TeacherRecordState,form:FormData):Promise<TeacherRecordState>{
  const parsed=cash.safeParse(Object.fromEntries(form));
  if(!parsed.success)return {status:'invalid'};
  const p=parsed.data;
  try{
    const {teacher}=await requireTeacherStudent('payments',p.id,'write');
    await recordCenterCash({requestId:p.requestId,student:p.id,academicYear:p.year,receiptNo:p.receiptNo,paidOn:p.paidOn,note:p.note,allowSharedReceipt:false,lines:[{type:'monthly',month:p.month,amount:p.amount,otherLabel:''}]},teacher.id,teacher.id);
    refresh();return {status:'ok'};
  }catch{return {status:'denied'}}
}
