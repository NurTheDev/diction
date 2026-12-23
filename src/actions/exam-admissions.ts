'use server';
/** Exam-only admission and fee receipts: never writes CenterStudent or CenterPayment. */
import mongoose from 'mongoose';
import {revalidatePath} from 'next/cache';
import {getExamScope} from '@/lib/exams/exam-actor';
import {scopeCovers} from '@/lib/exams/exam-scope';
import {getFeaturePermission} from '@/lib/admin/guard';
import {asciiDigits} from '@/lib/admin/format';
import {normalizePhone} from '@/lib/center/phone';
import {acquireCenterLocks,identityLock,normalizedReceipt,receiptLock} from '@/lib/center/import-locks';
import {currentExamMonth} from '@/lib/center/exam-admissions';
import {examOnlyPaymentAllowed,examOnlyStopAllowed,type ExamOnlyAdmission,type ExamOnlyPayment} from '@/lib/exams/exam-only-fees';
import {isStudentGroup,STUDENT_GROUPS} from '@/lib/exams/subject-groups';
import {validExamOnlyClass,linkedExamOnlyCohortMatches,registerExamOnlyDrafts,registerExamAdmissionsForNewDraft,replaceExamOnlyClass} from '@/lib/exams/exam-only-roster';
import {CenterExam,CenterExamAdmission,CenterExamFeePayment,CenterExamParticipant,CenterStudent,CenterPayment,CenterActivityLog} from '@/models/CenterRecords';

export interface ExamAdmissionState{status:'idle'|'ok'|'error';reason?:string;id?:string;receipt?:string;added?:number}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const month=/^\d{4}-(0[1-9]|1[0-2])$/;
const amountOf=(raw:FormDataEntryValue|null)=>{const text=asciiDigits(String(raw||'').trim());return /^\d+$/.test(text)?Number(text):NaN};
const monthIndex=(value:string)=>Number(value.slice(0,4))*12+Number(value.slice(5,7))-1;
const previousMonth=(value:string)=>{const index=monthIndex(value)-1;return `${Math.floor(index/12)}-${String(index%12+1).padStart(2,'0')}`};
const error=(reason:string):ExamAdmissionState=>({status:'error',reason});
type NewAdmission={requestId:string;name:string;guardianPhone:string;plan:'one_time'|'monthly';amount:number;startMonth:string;smsOptOut:boolean;classGroup:string;examShift:string;group:string};
const groupOf=(form:FormData)=>{const group=String(form.get('group')||'');return isStudentGroup(group)?group:''};
function parseNewAdmission(form:FormData):NewAdmission|null{
  const requestId=String(form.get('requestId')||'').toLowerCase();
  const name=String(form.get('name')||'').trim(),guardianPhone=normalizePhone(String(form.get('phone')||''));
  const plan=String(form.get('plan')||''),amount=amountOf(form.get('amount')),startMonth=String(form.get('startMonth')||'');
  const classGroup=String(form.get('classGroup')||''),examShift=String(form.get('examShift')||'').trim();
  if(!uuid.test(requestId)||!name||name.length>200||!guardianPhone||(plan!=='one_time'&&plan!=='monthly')||
     !mongoose.isValidObjectId(classGroup)||examShift.length>100||!Number.isSafeInteger(amount)||amount<1||amount>100000000||!month.test(startMonth)||
     monthIndex(startMonth)>monthIndex(currentExamMonth())||monthIndex(startMonth)<2020*12)return null;
  return {requestId,name,guardianPhone,plan,amount,startMonth,classGroup,examShift,group:groupOf(form),smsOptOut:form.get('consent')!=='YES'};
}
async function createOrReplayAdmission(input:NewAdmission,actor:string,session:mongoose.ClientSession){
  const {requestId,name,guardianPhone,plan,amount,startMonth,classGroup,examShift,group,smsOptOut}=input;
  await validExamOnlyClass(classGroup,examShift,session);
  const replay=await CenterExamAdmission.findOne({requestId}).session(session)
    .lean<{_id:mongoose.Types.ObjectId;name:string;guardianPhone:string;plan:string;amount:number;startMonth:string;classGroup?:mongoose.Types.ObjectId;examShift?:string}|null>();
  if(replay){
    if(replay.name!==name||replay.guardianPhone!==guardianPhone||replay.plan!==plan||replay.amount!==amount||replay.startMonth!==startMonth||String(replay.classGroup||'')!==classGroup||String(replay.examShift||'')!==examShift)throw Error('CONFLICT');
    return replay;
  }
  if(await CenterExamAdmission.exists({name,guardianPhone,status:'active'}).session(session))throw Error('DUPLICATE');
  if(await CenterStudent.exists({'name.bn':name,guardianPhone,status:{$ne:'removed'}}).session(session))throw Error('DUPLICATE');
  const [created]=await CenterExamAdmission.create([{requestId,name,guardianPhone,plan,amount,startMonth,classGroup,examShift,group,smsOptOut,admittedBy:actor}],{session});
  await CenterActivityLog.create([{actor,action:'exam-only.admit',target:created._id,after:{plan,amount,startMonth,classGroup,examShift}}],{session});
  return created;
}
const admissionError=(e:unknown)=>error((e as {code?:number}).code===11000?'duplicate':
  ({UNAVAILABLE:'unavailable',DUPLICATE:'duplicate',CONFLICT:'conflict',DRAFT_ONLY:'draftOnly',CLASS_UNAVAILABLE:'classUnavailable',SHIFT_UNAVAILABLE:'shiftUnavailable',LIMIT:'limit',RESULTS_LOCKED:'resultsLocked',COHORT_CONFLICT:'cohortConflict'} as Record<string,string>)[(e as Error).message]||'failed');
const refresh=(exam?:string)=>{for(const locale of ['bn','en']){
  revalidatePath(`/${locale}/admin/center-exams/exam-only`);
  if(exam)revalidatePath(`/${locale}/admin/center-exams/${exam}`);
}};
async function permitted(){const [scope,payments]=await Promise.all([getExamScope(),getFeaturePermission('payments','write')]);return scope?.publish&&payments?scope:null}

/** Admit to the exam-only program before choosing a particular exam or class. */
export async function createExamOnlyAdmission(_:ExamAdmissionState,form:FormData):Promise<ExamAdmissionState>{
  const scope=await permitted();if(!scope)return error('unauthorized');
  const input=parseNewAdmission(form);if(!input)return error('invalid');
  await Promise.all([CenterExamAdmission.init(),CenterExamParticipant.init()]);
  const session=await mongoose.startSession();let id='';
  try{await session.withTransaction(async()=>{
    await acquireCenterLocks([identityLock('exam-only',input.name,input.guardianPhone),`exam-class:${input.classGroup.toLowerCase()}`],session);
    const admission=await createOrReplayAdmission(input,scope.userId,session);
    id=String(admission._id);
    await registerExamOnlyDrafts(admission,scope.userId,session);
  })}catch(e){return admissionError(e)}
  finally{await session.endSession()}
  refresh();return {status:'ok',id};
}

export async function admitExamOnly(_:ExamAdmissionState,form:FormData):Promise<ExamAdmissionState>{
  const scope=await permitted();if(!scope)return error('unauthorized');
  const examId=String(form.get('exam')||''),classGroup=String(form.get('classGroup')||''),requestId=String(form.get('requestId')||'').toLowerCase();
  const existingId=String(form.get('admission')||'');
  const input=existingId?null:parseNewAdmission(form);
  const roll=String(form.get('roll')||'').trim();
  if(!mongoose.isValidObjectId(examId)||!mongoose.isValidObjectId(classGroup)||!uuid.test(requestId)||roll.length>40)return error('invalid');
  if(existingId?!mongoose.isValidObjectId(existingId):!input)return error('invalid');
  await Promise.all([CenterExamAdmission.init(),CenterExamParticipant.init()]);
  const session=await mongoose.startSession();let id='';
  try{
    await session.withTransaction(async()=>{
      await acquireCenterLocks([`exam:${examId.toLowerCase()}`,`exam-class:${classGroup.toLowerCase()}`,...(input?[identityLock('exam-only',input.name,input.guardianPhone)]:[`exam-admission:${existingId.toLowerCase()}`])],session);
      const exam=await CenterExam.findOne({_id:examId,classGroups:classGroup}).select('status classGroups examShift').session(session).lean<{status:string;classGroups:mongoose.Types.ObjectId[];examShift?:string}|null>();
      if(!exam||!scopeCovers(scope,exam.classGroups))throw Error('UNAVAILABLE');
      if(input&&input.classGroup!==classGroup)throw Error('CLASS_UNAVAILABLE');
      if(exam.examShift&&input&&exam.examShift!==input.examShift)throw Error('SHIFT_UNAVAILABLE');
      let admission=existingId?await CenterExamAdmission.findOne({_id:existingId,status:'active'}).session(session).lean<{_id:mongoose.Types.ObjectId;name:string;guardianPhone:string;classGroup?:mongoose.Types.ObjectId;examShift?:string;startMonth:string}|null>():null;
      if(existingId&&!admission)throw Error('UNAVAILABLE');
      if(existingId&&admission?.classGroup&&String(admission.classGroup)!==classGroup)throw Error('CLASS_UNAVAILABLE');
      if(existingId&&admission?.classGroup&&exam.examShift&&admission.examShift!==exam.examShift)throw Error('SHIFT_UNAVAILABLE');
      if(input)admission=await createOrReplayAdmission(input,scope.userId,session);
      // Older admissions without a class get one on their first explicit exam registration.
      if(existingId&&admission&&!admission.classGroup){
        const assignedShift=String(form.get('examShift')||'').trim();
        await validExamOnlyClass(classGroup,assignedShift,session);
        if(exam.examShift&&exam.examShift!==assignedShift)throw Error('SHIFT_UNAVAILABLE');
        const linked=await CenterExamParticipant.find({admission:existingId}).select('exam classGroup').limit(501).session(session)
          .lean<{exam:mongoose.Types.ObjectId;classGroup:mongoose.Types.ObjectId}[]>();
        if(linked.length>500)throw Error('LIMIT');
        if(!await linkedExamOnlyCohortMatches(linked,classGroup,assignedShift,session))throw Error('COHORT_CONFLICT');
        const saved=await CenterExamAdmission.updateOne({_id:existingId,classGroup:null},{$set:{classGroup,examShift:assignedShift}},{session,runValidators:true});
        if(!saved.matchedCount)throw Error('CONFLICT');
        admission={...admission,classGroup:new mongoose.Types.ObjectId(classGroup),examShift:assignedShift};
      }
      id=String(admission!._id);
      // Joining an exam may add a missing group; it never replaces one.
      if(existingId&&groupOf(form))await CenterExamAdmission.updateOne({_id:existingId,group:{$nin:STUDENT_GROUPS}},{$set:{group:groupOf(form)}},{session,runValidators:true});
      const prior=await CenterExamParticipant.findOne({exam:examId,admission:id}).session(session).lean<{_id:mongoose.Types.ObjectId}|null>();
      if(prior){await registerExamOnlyDrafts(admission!,scope.userId,session);return;}
      // Old exam-only attendees had no fee plan. Linking their exact registration keeps their marks
      // and history intact; a new registration cannot be added once the exam is published.
      const legacy=await CenterExamParticipant.findOne({exam:examId,classGroup,name:admission!.name,guardianPhone:admission!.guardianPhone,admission:{$exists:false}}).session(session).lean<{_id:mongoose.Types.ObjectId}|null>();
      if(legacy){await CenterExamParticipant.updateOne({_id:legacy._id,admission:{$exists:false}},{$set:{admission:id}},{session,runValidators:true});}
      else{
        if(exam.status!=='draft')throw Error('DRAFT_ONLY');
        await CenterExamParticipant.create([{exam:examId,classGroup,admission:id,name:admission!.name,guardianPhone:admission!.guardianPhone,roll}],{session});
      }
      await CenterActivityLog.create([{actor:scope.userId,action:'exam-only.register',target:new mongoose.Types.ObjectId(id),after:{exam:examId,classGroup}}],{session});
      await registerExamOnlyDrafts(admission!,scope.userId,session);
    });
  }catch(e){return admissionError(e)}
  finally{await session.endSession()}
  refresh(examId);return {status:'ok',id};
}

/** Repair an existing draft's roster using the same cohort/date/shift rule as exam creation.
 * An explicit, audited staff action avoids writing to the database during a page read.
 * Published exams and their marks are never changed by this action. */
export async function syncExamOnlyDraft(_:ExamAdmissionState,form:FormData):Promise<ExamAdmissionState>{
  const scope=await permitted();if(!scope)return error('unauthorized');
  const examId=String(form.get('exam')||'');
  if(!mongoose.isValidObjectId(examId))return error('invalid');
  await CenterExamParticipant.init();
  const session=await mongoose.startSession();
  let added=0;
  try{await session.withTransaction(async()=>{
    await acquireCenterLocks([`exam:${examId.toLowerCase()}`],session);
    const exam=await CenterExam.findById(examId).select('_id date classGroups examShift status').session(session)
      .lean<{_id:mongoose.Types.ObjectId;date:string;classGroups:mongoose.Types.ObjectId[];examShift?:string;status:string}|null>();
    if(!exam||!scopeCovers(scope,exam.classGroups))throw Error('UNAVAILABLE');
    if(exam.status!=='draft')throw Error('DRAFT_ONLY');
    await acquireCenterLocks(exam.classGroups.map(id=>`exam-class:${String(id).toLowerCase()}`),session);
    added=await registerExamAdmissionsForNewDraft(exam,scope.userId,session);
  })}catch(e){return admissionError(e)}
  finally{await session.endSession()}
  refresh(examId);
  return {status:'ok',id:examId,added};
}

/** Edit the exam-only identity and cohort without touching coaching enrollment or past results. */
export async function assignExamOnlyClass(_:ExamAdmissionState,form:FormData):Promise<ExamAdmissionState>{
  const scope=await permitted();if(!scope)return error('unauthorized');
  const id=String(form.get('admission')||''),classGroup=String(form.get('classGroup')||''),examShift=String(form.get('examShift')||'').trim();
  const name=String(form.get('name')||'').trim(),guardianPhone=normalizePhone(String(form.get('phone')||''));
  if(!mongoose.isValidObjectId(id)||!mongoose.isValidObjectId(classGroup)||examShift.length>100||!name||name.length>200||!guardianPhone)return error('invalid');
  await Promise.all([CenterExamAdmission.init(),CenterExamParticipant.init()]);
  const session=await mongoose.startSession();
  try{await session.withTransaction(async()=>{
    await acquireCenterLocks([`exam-admission:${id.toLowerCase()}`,`exam-class:${classGroup.toLowerCase()}`,
      identityLock('exam-only',name,guardianPhone)],session);
    const admission=await CenterExamAdmission.findById(id).session(session)
      .lean<{_id:mongoose.Types.ObjectId;classGroup?:mongoose.Types.ObjectId;examShift?:string;name:string;guardianPhone:string;startMonth:string}|null>();
    if(!admission)throw Error('UNAVAILABLE');
    if(admission.classGroup&&String(admission.classGroup)!==classGroup)
      await acquireCenterLocks([`exam-class:${String(admission.classGroup).toLowerCase()}`],session);
    await validExamOnlyClass(classGroup,examShift,session);
    const identityChanged=admission.name!==name||admission.guardianPhone!==guardianPhone;
    if(identityChanged){
      if(await CenterExamAdmission.exists({_id:{$ne:id},name,guardianPhone,status:'active'}).session(session)||
         await CenterStudent.exists({'name.bn':name,guardianPhone,status:{$ne:'removed'}}).session(session))throw Error('DUPLICATE');
    }
    const cohortChanged=String(admission.classGroup||'')!==classGroup||String(admission.examShift||'')!==examShift;
    if(cohortChanged)await replaceExamOnlyClass(admission,classGroup,examShift,scope.userId,session);
    // A changed group forgets the old differences. A class without groups does not ask, so nothing is written.
    if(form.has('group')){
      const changed=await CenterExamAdmission.updateOne({_id:id,group:groupOf(form)?{$ne:groupOf(form)}:{$in:STUDENT_GROUPS}},{$set:{group:groupOf(form),subjectsOff:[],subjectsOn:[]}},{session,runValidators:true});
      if(changed.modifiedCount)await CenterActivityLog.create([{actor:scope.userId,action:'student.group',target:admission._id,after:{group:groupOf(form)}}],{session});
    }
    if(identityChanged){
      await CenterExamAdmission.updateOne({_id:id},{$set:{name,guardianPhone}},{session,runValidators:true});
      const linked=await CenterExamParticipant.find({admission:id}).select('exam').session(session)
        .lean<{exam:mongoose.Types.ObjectId}[]>();
      const exams=await CenterExam.find({_id:{$in:linked.map(row=>row.exam)},status:'draft'}).select('_id').session(session)
        .lean<{_id:mongoose.Types.ObjectId}[]>();
      await CenterExamParticipant.updateMany({admission:id,exam:{$in:exams.map(exam=>exam._id)}},
        {$set:{name,guardianPhone}},{session,runValidators:true});
      await CenterActivityLog.create([{actor:scope.userId,action:'exam-only.edit',target:admission._id,
        before:{name:admission.name,guardianPhone:admission.guardianPhone},after:{name,guardianPhone}}],{session});
    }
    await registerExamOnlyDrafts({...admission,classGroup:new mongoose.Types.ObjectId(classGroup),examShift,name,guardianPhone},scope.userId,session);
  })}catch(e){return admissionError(e)}
  finally{await session.endSession()}
  refresh();return {status:'ok',id};
}

export async function collectExamOnlyFee(_:ExamAdmissionState,form:FormData):Promise<ExamAdmissionState>{
  const scope=await permitted();if(!scope)return error('unauthorized');
  const admissionId=String(form.get('admission')||''),requestId=String(form.get('requestId')||'').toLowerCase();
  const paymentMonth=String(form.get('month')||''),amount=amountOf(form.get('amount'));
  const receiptNo=asciiDigits(String(form.get('receiptNo')||'').normalize('NFKC').trim());
  if(!mongoose.isValidObjectId(admissionId)||!uuid.test(requestId)||(!month.test(paymentMonth)&&paymentMonth!=='')||!Number.isSafeInteger(amount)||amount<1||amount>100000000)return error('invalid');
  // The number comes from the operator's physical receipt. EO- is reserved for old, auto-issued receipts.
  if(!/^[A-Za-z0-9][A-Za-z0-9/_-]{0,39}$/.test(receiptNo)||/^EO-/i.test(receiptNo))return error('invalidReceipt');
  const receiptKey=normalizedReceipt(receiptNo);
  await Promise.all([CenterExamFeePayment.init(),CenterPayment.init()]);const session=await mongoose.startSession();let receipt='';
  try{
    await session.withTransaction(async()=>{
      await acquireCenterLocks([`exam-admission:${admissionId.toLowerCase()}`,receiptLock(receiptNo)],session);
      const admission=await CenterExamAdmission.findById(admissionId).session(session).lean<(ExamOnlyAdmission&{_id:mongoose.Types.ObjectId})|null>();
      if(!admission)throw Error('UNAVAILABLE');
      const replay=await CenterExamFeePayment.findOne({requestId}).session(session).lean<{admission:mongoose.Types.ObjectId;month:string;amount:number;receiptNo:string;status:string}|null>();
      if(replay){if(replay.status!=='valid'||String(replay.admission)!==admissionId||replay.month!==paymentMonth||replay.amount!==amount||normalizedReceipt(replay.receiptNo)!==receiptKey)throw Error('CONFLICT');receipt=replay.receiptNo;return}
      // A void receipt still belongs to its original transaction. Never recycle its number.
      if(await CenterExamFeePayment.exists({$or:[{receiptKey},{receiptNo}]}).session(session)||
         await CenterPayment.exists({$or:[{receiptKey},{receiptNo}]}).session(session))throw Error('RECEIPT_USED');
      const prior=await CenterExamFeePayment.find({admission:admissionId,status:'valid'}).select('month amount status').session(session).lean<ExamOnlyPayment[]>();
      if(!examOnlyPaymentAllowed(admission,prior,paymentMonth,amount,currentExamMonth()))throw Error('OVERPAYMENT');
      const id=new mongoose.Types.ObjectId();receipt=receiptNo;
      const {year,month:current,day}=await import('@/lib/center/month-status').then(m=>m.dhakaCalendar(new Date()));
      const paidOn=`${year}-${String(current).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
      await CenterExamFeePayment.create([{_id:id,requestId,admission:admissionId,month:paymentMonth,amount,receiptNo:receipt,receiptKey,paidOn,receivedBy:scope.userId}],{session});
      await CenterActivityLog.create([{actor:scope.userId,action:'exam-only.payment',target:id,after:{admission:admissionId,month:paymentMonth,amount,receiptNo:receipt}}],{session});
    });
  }catch(e){const duplicate=e as {code?:number;keyPattern?:Record<string,number>};return error(duplicate.code===11000
    ?duplicate.keyPattern?.receiptKey||duplicate.keyPattern?.receiptNo?'receiptUsed':'conflict'
    :({UNAVAILABLE:'unavailable',OVERPAYMENT:'overpayment',CONFLICT:'conflict',RECEIPT_USED:'receiptUsed',INVALID_MONTH:'invalid'} as Record<string,string>)[(e as Error).message]||'failed')}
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
