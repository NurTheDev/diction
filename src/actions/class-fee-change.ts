'use server';
import mongoose, {type ClientSession} from 'mongoose';
import {revalidatePath} from 'next/cache';
import {getFeaturePermission} from '@/lib/admin/guard';
import {acquireCenterLocks,studentLock} from '@/lib/center/import-locks';
import {dhakaCalendar} from '@/lib/center/month-status';
import {monthIndexOf,monthWordOf,readMonthWord,type FeeStepRow} from '@/lib/center/student-changes';
import {classFeeFingerprint,planClassFee,replacedClassHistory,type ClassFeeStudent,type PaymentMonth,type ClassFeeRow} from '@/lib/center/class-fee-change';
import {CenterActivityLog,CenterClassGroup,CenterPayment,CenterStudent} from '@/models/CenterRecords';

export type ClassFeeReply={status:'ok'|'invalid'|'blocked'|'stale'|'error';rows?:ClassFeeRow[];token?:string};
type Group={_id:mongoose.Types.ObjectId;active:boolean;monthlyFee?:number;feeFree?:boolean;revision?:number;updatedAt:Date};
type Student={_id:mongoose.Types.ObjectId;studentId:string;name:{bn:string;en?:string};startMonth:{year:number;month:number};
  revision?:number;feeHistory:(FeeStepRow&{changedBy?:mongoose.Types.ObjectId})[]};
const allowed=async()=>{
  const [classes,students,payments]=await Promise.all([
    getFeaturePermission('classes','write'),getFeaturePermission('students','write'),getFeaturePermission('payments','write')]);
  if(!classes||!students||!payments)throw Error('UNAUTHORIZED');
  return classes;
};
const valid=(classId:string,monthWord:string,raw:string,reason:string)=>{
  const month=readMonthWord(monthWord),current=dhakaCalendar(new Date());
  return mongoose.isValidObjectId(classId)&&!!month&&monthIndexOf(month)>=monthIndexOf(current)
    &&/^\d+$/.test(raw)&&Number.isSafeInteger(Number(raw))&&Number(raw)<=100000000
    &&reason.length>=3&&reason.length<=500;
};
async function load(classId:string,month:{year:number;month:number},amount:number,locale:string,session?:ClientSession){
  const group=await CenterClassGroup.findById(classId).select('active monthlyFee feeFree updatedAt revision').session(session||null).lean<Group|null>();
  if(!group||!group.active)throw Error('UNAVAILABLE');
  const found=await CenterStudent.find({classGroup:classId,status:'active'})
    .select('studentId name startMonth revision feeHistory').sort({_id:1}).session(session||null).lean<Student[]>();
  if(!found.length)throw Error('EMPTY');
  const students:ClassFeeStudent[]=found.map(s=>({id:String(s._id),studentId:s.studentId,
    name:(locale==='bn'?s.name.bn:s.name.en)||s.name.bn,startMonth:s.startMonth,
    revision:s.revision??0,feeHistory:s.feeHistory.map(step=>({effectiveFrom:step.effectiveFrom,amount:step.amount,
      reason:step.reason,changedBy:step.changedBy?String(step.changedBy):undefined,changedAt:step.changedAt}))}));
  const paid=await CenterPayment.find({student:{$in:found.map(s=>s._id)},type:'monthly',status:'valid',
    $or:[{academicYear:{$gt:month.year}},{academicYear:month.year,month:{$gte:month.month}}]})
    .select('student academicYear month').session(session||null).lean<{student:mongoose.Types.ObjectId;academicYear:number;month:number}[]>();
  const payments:PaymentMonth[]=paid.map(p=>({student:String(p.student),year:p.academicYear,month:p.month}));
  const state={active:group.active,monthlyFee:group.monthlyFee||0,feeFree:!!group.feeFree,updatedAt:group.updatedAt};
  return {group,found,students,payments,rows:planClassFee(students,payments,month,amount),
    token:classFeeFingerprint(state,students,payments,month,amount)};
}

/** Read-only preview. The payment blockers are displayed alongside every affected student. */
export async function previewClassFee(form:FormData):Promise<ClassFeeReply>{
  await allowed();
  const id=String(form.get('classId')||''),raw=String(form.get('amount')||'').trim(),reason=String(form.get('reason')||'').trim();
  const word=String(form.get('month')||''),month=readMonthWord(word);
  if(!valid(id,word,raw,reason)||!month)return {status:'invalid'};
  try{
    const plan=await load(id,month,Number(raw),String(form.get('locale')||'bn'));
    return {status:plan.rows.some(r=>r.paidMonth)?'blocked':'ok',rows:plan.rows,token:plan.token};
  }catch{return {status:'error'}}
}

/** Re-read the entire active roll and every later payment under the money locks. All or nothing. */
export async function saveClassFee(form:FormData):Promise<ClassFeeReply>{
  const actor=await allowed();
  const id=String(form.get('classId')||''),raw=String(form.get('amount')||'').trim(),reason=String(form.get('reason')||'').trim();
  const word=String(form.get('month')||''),month=readMonthWord(word),token=String(form.get('token')||'');
  if(!valid(id,word,raw,reason)||!month||!/^[a-f0-9]{64}$/.test(token))return {status:'invalid'};
  const session=await mongoose.startSession();
  try{
    await session.withTransaction(async()=>{
      // A class mutex serializes other bulk changes and new enrolments. Student money locks serialize
      // payments, fee edits and transfers; changes to any row invalidate the preview fingerprint.
      await acquireCenterLocks([`class:${id.toLowerCase()}`],session);
      const ids=await CenterStudent.find({classGroup:id,status:'active'}).select('_id').session(session).lean<{_id:mongoose.Types.ObjectId}[]>();
      await acquireCenterLocks(ids.map(s=>studentLock(String(s._id))),session);
      const plan=await load(id,month,Number(raw),String(form.get('locale')||'bn'),session);
      if(plan.rows.some(r=>r.paidMonth))throw Error('BLOCKED');
      if(plan.token!==token)throw Error('STALE');
      const now=new Date(),today=dhakaCalendar(now);
      // The Dhaka calendar could turn over while a preview sits open.
      if(monthIndexOf(month)<monthIndexOf(today))throw Error('STALE');
      for(const row of plan.rows){
        const student=plan.found.find(s=>String(s._id)===row.id)!;
        const history=plan.students.find(s=>s.id===row.id)!.feeHistory;
        const updated=await CenterStudent.updateOne({_id:student._id,classGroup:id,status:'active',
          ...((student.revision??0)===0?{$or:[{revision:0},{revision:{$exists:false}}]}:{revision:student.revision})},
        {$set:{feeHistory:replacedClassHistory(history,row.from,Number(raw),reason,actor.id,now)},$inc:{revision:1}},
        {session,runValidators:true});
        if(updated.matchedCount!==1)throw Error('STALE');
        await CenterActivityLog.create([{actor:actor.id,action:'student.fee',target:student._id,
          before:{amount:row.before,replaced:row.replaced.map(monthWordOf)},
          after:{amount:row.after,effectiveMonth:monthWordOf(row.from),reason,classFeeChange:id}}],{session});
      }
      if(monthIndexOf(month)===monthIndexOf(today)){
        const updated=await CenterClassGroup.updateOne({_id:id,active:true,updatedAt:plan.group.updatedAt},
          {$set:{monthlyFee:Number(raw),feeFree:Number(raw)===0}},{session,runValidators:true});
        if(updated.matchedCount!==1)throw Error('STALE');
      }
      await CenterActivityLog.create([{actor:actor.id,action:'class.fee',target:plan.group._id,
        before:{monthlyFee:plan.group.monthlyFee,feeFree:plan.group.feeFree},
        after:{amount:Number(raw),month:word,reason,students:plan.rows.length,presetUpdated:monthIndexOf(month)===monthIndexOf(today)}}],{session});
    });
    for(const lang of ['bn','en']){
      revalidatePath(`/${lang}/admin/students`);revalidatePath(`/${lang}/admin/students/dues`);
      revalidatePath(`/${lang}/admin/students/classes/${id}`);revalidatePath(`/${lang}/admin/classes`);
    }
    return {status:'ok'};
  }catch(error){
    const code=(error as Error).message;
    if(process.env.CENTER_DATA_MODE==='test')console.error('Class fee save:',error);
    return {status:code==='BLOCKED'?'blocked':code==='STALE'||code==='EMPTY'||code==='UNAVAILABLE'?'stale':'error'};
  }finally{await session.endSession()}
}
