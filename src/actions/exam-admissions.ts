'use server';
/** Exam-only admission and fee receipts: never writes CenterStudent or CenterPayment. */
import mongoose from 'mongoose';
import {revalidatePath} from 'next/cache';
import {getExamScope} from '@/lib/exams/exam-actor';
import {scopeCovers} from '@/lib/exams/exam-scope';
import {getFeaturePermission} from '@/lib/admin/guard';
import {asciiDigits} from '@/lib/admin/format';
import {normalizePhone} from '@/lib/center/phone';
import {acquireCenterLocks,identityLock} from '@/lib/center/import-locks';
import {currentExamMonth} from '@/lib/center/exam-admissions';
import {examOnlyPaymentAllowed,examOnlyStopAllowed,type ExamOnlyAdmission,type ExamOnlyPayment} from '@/lib/exams/exam-only-fees';
import {CenterExam,CenterExamAdmission,CenterExamFeePayment,CenterExamParticipant,CenterStudent,CenterActivityLog} from '@/models/CenterRecords';

export interface ExamAdmissionState{status:'idle'|'ok'|'error';reason?:string;id?:string;receipt?:string}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const month=/^\d{4}-(0[1-9]|1[0-2])$/;
const amountOf=(raw:FormDataEntryValue|null)=>{const text=asciiDigits(String(raw||'').trim());return /^\d+$/.test(text)?Number(text):NaN};
const monthIndex=(value:string)=>Number(value.slice(0,4))*12+Number(value.slice(5,7))-1;
const previousMonth=(value:string)=>{const index=monthIndex(value)-1;return `${Math.floor(index/12)}-${String(index%12+1).padStart(2,'0')}`};
const error=(reason:string):ExamAdmissionState=>({status:'error',reason});
const refresh=(exam?:string)=>{for(const locale of ['bn','en']){
  revalidatePath(`/${locale}/admin/center-exams/exam-only`);
  if(exam)revalidatePath(`/${locale}/admin/center-exams/${exam}`);
}};
async function permitted(){const [scope,payments]=await Promise.all([getExamScope(),getFeaturePermission('payments','write')]);return scope?.publish&&payments?scope:null}

export async function admitExamOnly(_:ExamAdmissionState,form:FormData):Promise<ExamAdmissionState>{
  const scope=await permitted();if(!scope)return error('unauthorized');
  const examId=String(form.get('exam')||''),classGroup=String(form.get('classGroup')||''),requestId=String(form.get('requestId')||'').toLowerCase();
  const existingId=String(form.get('admission')||'');
  const name=String(form.get('name')||'').trim(),phone=normalizePhone(String(form.get('phone')||''));
  const plan=String(form.get('plan')||''),amount=amountOf(form.get('amount')),startMonth=String(form.get('startMonth')||'');
  const roll=String(form.get('roll')||'').trim();
  if(!mongoose.isValidObjectId(examId)||!mongoose.isValidObjectId(classGroup)||!uuid.test(requestId)||roll.length>40)return error('invalid');
  if(existingId&&!mongoose.isValidObjectId(existingId))return error('invalid');
  if(!existingId&&(!name||name.length>200||!phone||!['one_time','monthly'].includes(plan)||!Number.isSafeInteger(amount)||amount<1||amount>100000000||!month.test(startMonth)||monthIndex(startMonth)>monthIndex(currentExamMonth())||monthIndex(startMonth)<2020*12))return error('invalid');
  await Promise.all([CenterExamAdmission.init(),CenterExamParticipant.init()]);
  const session=await mongoose.startSession();let id='';
  try{
    await session.withTransaction(async()=>{
      await acquireCenterLocks([`exam:${examId.toLowerCase()}`,...(!existingId?[identityLock('exam-only',name,phone!)]:[`exam-admission:${existingId.toLowerCase()}`])],session);
      const exam=await CenterExam.findOne({_id:examId,classGroups:classGroup}).select('status classGroups').session(session).lean<{status:string;classGroups:mongoose.Types.ObjectId[]}|null>();
      if(!exam||!scopeCovers(scope,exam.classGroups))throw Error('UNAVAILABLE');
      let admission=existingId?await CenterExamAdmission.findOne({_id:existingId,status:'active'}).session(session).lean<{_id:mongoose.Types.ObjectId;name:string;guardianPhone:string}|null>():null;
      if(existingId&&!admission)throw Error('UNAVAILABLE');
      if(!existingId){
        const replay=await CenterExamAdmission.findOne({requestId}).session(session).lean<{_id:mongoose.Types.ObjectId;name:string;guardianPhone:string;plan:string;amount:number;startMonth:string}|null>();
        if(replay){
          if(replay.name!==name||replay.guardianPhone!==phone||replay.plan!==plan||replay.amount!==amount||replay.startMonth!==startMonth)throw Error('CONFLICT');
          admission=replay;
        }else{
          if(await CenterExamAdmission.exists({name,guardianPhone:phone,status:'active'}).session(session))throw Error('DUPLICATE');
          if(await CenterStudent.exists({classGroup,'name.bn':name,guardianPhone:phone,status:{$ne:'removed'}}).session(session))throw Error('DUPLICATE');
          const [created]=await CenterExamAdmission.create([{requestId,name,guardianPhone:phone,plan,amount,startMonth,
            smsOptOut:form.get('consent')!=='YES',admittedBy:scope.userId}],{session});
          admission=created;
          await CenterActivityLog.create([{actor:scope.userId,action:'exam-only.admit',target:created._id,after:{plan,amount,startMonth}}],{session});
        }
      }
      id=String(admission!._id);
      const prior=await CenterExamParticipant.findOne({exam:examId,admission:id}).session(session).lean<{_id:mongoose.Types.ObjectId}|null>();
      if(prior)return;
      // Old exam-only attendees had no fee plan. Linking their exact registration keeps their marks
      // and history intact; a new registration cannot be added once the exam is published.
      const legacy=await CenterExamParticipant.findOne({exam:examId,classGroup,name:admission!.name,guardianPhone:admission!.guardianPhone,admission:{$exists:false}}).session(session).lean<{_id:mongoose.Types.ObjectId}|null>();
      if(legacy){await CenterExamParticipant.updateOne({_id:legacy._id,admission:{$exists:false}},{$set:{admission:id}},{session,runValidators:true});}
      else{
        if(exam.status!=='draft')throw Error('DRAFT_ONLY');
        await CenterExamParticipant.create([{exam:examId,classGroup,admission:id,name:admission!.name,guardianPhone:admission!.guardianPhone,roll}],{session});
      }
      await CenterActivityLog.create([{actor:scope.userId,action:'exam-only.register',target:new mongoose.Types.ObjectId(id),after:{exam:examId,classGroup}}],{session});
    });
  }catch(e){const message=(e as Error).message;return error((e as {code?:number}).code===11000?'duplicate':({UNAVAILABLE:'unavailable',DUPLICATE:'duplicate',CONFLICT:'conflict',DRAFT_ONLY:'draftOnly'} as Record<string,string>)[message]||'failed')}
  finally{await session.endSession()}
  refresh(examId);return {status:'ok',id};
}

export async function collectExamOnlyFee(_:ExamAdmissionState,form:FormData):Promise<ExamAdmissionState>{
  const scope=await permitted();if(!scope)return error('unauthorized');
  const admissionId=String(form.get('admission')||''),requestId=String(form.get('requestId')||'').toLowerCase();
  const paymentMonth=String(form.get('month')||''),amount=amountOf(form.get('amount'));
  if(!mongoose.isValidObjectId(admissionId)||!uuid.test(requestId)||(!month.test(paymentMonth)&&paymentMonth!=='')||!Number.isSafeInteger(amount)||amount<1||amount>100000000)return error('invalid');
  await CenterExamFeePayment.init();const session=await mongoose.startSession();let receipt='';
  try{
    await session.withTransaction(async()=>{
      await acquireCenterLocks([`exam-admission:${admissionId.toLowerCase()}`],session);
      const admission=await CenterExamAdmission.findById(admissionId).session(session).lean<(ExamOnlyAdmission&{_id:mongoose.Types.ObjectId})|null>();
      if(!admission)throw Error('UNAVAILABLE');
      const replay=await CenterExamFeePayment.findOne({requestId}).session(session).lean<{admission:mongoose.Types.ObjectId;month:string;amount:number;receiptNo:string;status:string}|null>();
      if(replay){if(replay.status!=='valid'||String(replay.admission)!==admissionId||replay.month!==paymentMonth||replay.amount!==amount)throw Error('CONFLICT');receipt=replay.receiptNo;return}
      const prior=await CenterExamFeePayment.find({admission:admissionId,status:'valid'}).select('month amount status').session(session).lean<ExamOnlyPayment[]>();
      if(!examOnlyPaymentAllowed(admission,prior,paymentMonth,amount,currentExamMonth()))throw Error('OVERPAYMENT');
      const id=new mongoose.Types.ObjectId();receipt=`EO-${String(id).toUpperCase()}`;
      const {year,month:current,day}=await import('@/lib/center/month-status').then(m=>m.dhakaCalendar(new Date()));
      const paidOn=`${year}-${String(current).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
      await CenterExamFeePayment.create([{_id:id,requestId,admission:admissionId,month:paymentMonth,amount,receiptNo:receipt,paidOn,receivedBy:scope.userId}],{session});
      await CenterActivityLog.create([{actor:scope.userId,action:'exam-only.payment',target:id,after:{admission:admissionId,month:paymentMonth,amount,receiptNo:receipt}}],{session});
    });
  }catch(e){return error((e as {code?:number}).code===11000?'conflict':({UNAVAILABLE:'unavailable',OVERPAYMENT:'overpayment',CONFLICT:'conflict',INVALID_MONTH:'invalid'} as Record<string,string>)[(e as Error).message]||'failed')}
  finally{await session.endSession()}
  refresh();return {status:'ok',id:admissionId,receipt};
}

export async function closeExamOnlyAdmission(_:ExamAdmissionState,form:FormData):Promise<ExamAdmissionState>{
  const scope=await permitted();if(!scope)return error('unauthorized');
  const id=String(form.get('admission')||''),stopMonth=String(form.get('stopMonth')||'');
  if(!mongoose.isValidObjectId(id)||!month.test(stopMonth)||form.get('confirm')!=='YES')return error('invalid');
  const session=await mongoose.startSession();
  try{await session.withTransaction(async()=>{
    await acquireCenterLocks([`exam-admission:${id.toLowerCase()}`],session);
    const row=await CenterExamAdmission.findOne({_id:id,status:'active'}).session(session).lean<(ExamOnlyAdmission&{_id:mongoose.Types.ObjectId})|null>();
    if(!row)throw Error('UNAVAILABLE');
    const paidAhead=await CenterExamFeePayment.find({admission:id,month:{$gte:stopMonth},status:'valid'})
      .select('month amount status').session(session).lean<ExamOnlyPayment[]>();
    if(paidAhead.length)throw Error('PREPAID');
    if(!examOnlyStopAllowed(row,paidAhead,stopMonth,currentExamMonth()))throw Error('INVALID_MONTH');
    const endMonth=previousMonth(stopMonth);
    await CenterExamAdmission.updateOne({_id:id,status:'active'},{$set:{status:'closed',endMonth}},{session,runValidators:true});
    await CenterActivityLog.create([{actor:scope.userId,action:'exam-only.close',target:row._id,after:{stopMonth,endMonth}}],{session});
  })}catch(e){return error((e as Error).message==='PREPAID'?'prepaid':(e as Error).message==='INVALID_MONTH'?'invalid':'unavailable')}
  finally{await session.endSession()}
  refresh();return {status:'ok',id};
}

/** A mistaken receipt is voided, never erased; the original receipt remains visible in history. */
export async function voidExamOnlyFee(_:ExamAdmissionState,form:FormData):Promise<ExamAdmissionState>{
  const scope=await permitted();if(!scope)return error('unauthorized');
  const id=String(form.get('payment')||''),reason=String(form.get('reason')||'').trim();
  if(!mongoose.isValidObjectId(id)||reason.length<3||reason.length>500||form.get('confirm')!=='YES')return error('invalid');
  const existing=await CenterExamFeePayment.findById(id).select('admission').lean<{admission:mongoose.Types.ObjectId}|null>();
  if(!existing)return error('unavailable');
  const session=await mongoose.startSession();
  try{await session.withTransaction(async()=>{
    await acquireCenterLocks([`exam-admission:${String(existing.admission).toLowerCase()}`],session);
    const updated=await CenterExamFeePayment.updateOne({_id:id,admission:existing.admission,status:'valid'},{$set:{status:'void',voidReason:reason,voidedBy:scope.userId,voidedAt:new Date()}},{session,runValidators:true});
    if(updated.modifiedCount!==1)throw Error('UNAVAILABLE');
    await CenterActivityLog.create([{actor:scope.userId,action:'exam-only.payment-void',target:new mongoose.Types.ObjectId(id),after:{admission:String(existing.admission),reason}}],{session});
  })}catch{return error('unavailable')}
  finally{await session.endSession()}
  refresh();return {status:'ok',id:String(existing.admission)};
}

/** Consent is checked again at every send; this door makes withdrawal immediate and audited. */
export async function setExamOnlySmsOptOut(_:ExamAdmissionState,form:FormData):Promise<ExamAdmissionState>{
  const [scope,sms]=await Promise.all([getExamScope(),getFeaturePermission('sms','write')]);
  if(!scope?.publish||!sms)return error('unauthorized');
  const id=String(form.get('admission')||''),optOut=form.get('optOut')==='YES';
  if(!mongoose.isValidObjectId(id))return error('invalid');
  const session=await mongoose.startSession();
  try{await session.withTransaction(async()=>{
    await acquireCenterLocks([`exam-admission:${id.toLowerCase()}`],session);
    const admission=await CenterExamAdmission.findById(id).session(session).select('smsOptOut').lean<{smsOptOut?:boolean}|null>();
    if(!admission)throw Error('UNAVAILABLE');
    await CenterExamAdmission.updateOne({_id:id},{$set:{smsOptOut:optOut}},{session,runValidators:true});
    await CenterActivityLog.create([{actor:scope.userId,action:'exam-only.sms-consent',target:new mongoose.Types.ObjectId(id),before:{smsOptOut:!!admission.smsOptOut},after:{smsOptOut:optOut}}],{session});
  })}catch{return error('unavailable')}
  finally{await session.endSession()}
  refresh();return {status:'ok',id};
}
