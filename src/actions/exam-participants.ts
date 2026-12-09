'use server';
/** Narrow, independently authorized doors for an exam-only attendee and an individual result send. */
import {randomUUID} from 'node:crypto';
import mongoose from 'mongoose';
import {revalidatePath} from 'next/cache';
import {getExamScope} from '@/lib/exams/exam-actor';
import {scopeCovers,scopeCoversClass} from '@/lib/exams/exam-scope';
import {getFeaturePermission} from '@/lib/admin/guard';
import {audit} from '@/lib/admin/helpers';
import {normalizePhone} from '@/lib/center/phone';
import {CenterExam,CenterExamResult,CenterExamParticipant,CenterStudent,CenterSmsBatch,CenterSmsLog} from '@/models/CenterRecords';
import {resultMessagesForExam} from '@/lib/exams/exam-view';
import {resolveSmsSource} from '@/lib/center/sms-source';
import {examGuestSmsCandidates} from '@/lib/center/exam-guests';
import {buildSmsPlan,executeSmsPlan,smsTemplateBody} from '@/lib/center/sms-send';
import {createSmsProvider} from '@/lib/center/sms-provider';
import {hasUnknownChip} from '@/lib/center/sms-templates';
import {acquireCenterLocks} from '@/lib/center/import-locks';

export interface GuestState{status:'idle'|'ok'|'error';reason?:string}
export async function addExamParticipant(_:GuestState,form:FormData):Promise<GuestState>{
  const scope=await getExamScope();
  if(!scope?.publish||scope.teacher)return {status:'error',reason:'unauthorized'};
  const examId=String(form.get('exam')||''),classGroup=String(form.get('classGroup')||'');
  const name=String(form.get('name')||'').trim(),phone=normalizePhone(String(form.get('phone')||''));
  const roll=String(form.get('roll')||'').trim();
  if(!mongoose.isValidObjectId(examId)||!mongoose.isValidObjectId(classGroup)||!name||name.length>200||!phone||roll.length>40||form.get('consent')!=='YES')return {status:'error',reason:'invalid'};
  await CenterExamParticipant.init();
  const session=await mongoose.startSession();
  let createdId='';
  try{
    await session.withTransaction(async()=>{
      await acquireCenterLocks([`exam:${examId.toLowerCase()}`],session);
      const exam=await CenterExam.findOne({_id:examId,status:'draft',classGroups:classGroup}).select('classGroups').session(session).lean<{classGroups:mongoose.Types.ObjectId[]}|null>();
      if(!exam||!scopeCovers(scope,exam.classGroups))throw Error('UNAVAILABLE');
      const [guest,enrolled]=await Promise.all([
        CenterExamParticipant.exists({exam:examId,classGroup,name,guardianPhone:phone}).session(session),
        CenterStudent.exists({classGroup,'name.bn':name,guardianPhone:phone,status:{$ne:'removed'}}).session(session),
      ]);
      if(guest||enrolled)throw Error('DUPLICATE');
      if(await CenterExamParticipant.countDocuments({exam:examId,classGroup}).session(session)>=1000)throw Error('LIMIT');
      // A guest is never a CenterStudent: this creates no fees, admission, dues or portal account.
      const [created]=await CenterExamParticipant.create([{exam:examId,classGroup,name,guardianPhone:phone,roll}],{session});
      createdId=String(created._id);
    });
  }catch(error){
    const code=(error as {code?:number}).code;
    const message=(error as Error).message;
    return {status:'error',reason:code===11000||message==='DUPLICATE'?'duplicate':message==='LIMIT'?'limit':'unavailable'};
  }finally{await session.endSession()}
  await audit(scope.userId,'exam.participant.add',createdId);
  for(const locale of ['bn','en'])revalidatePath(`/${locale}/admin/center-exams/${examId}`);
  return {status:'ok'};
}

export interface IndividualResultState{
  status:'idle'|'preview'|'sent'|'error';reason?:string;requestId?:string;
  studentId?:string;body?:string;message?:string;phone?:string;cost?:number;batchId?:string;delivery?:string;quiet?:boolean;
}
export async function individualExamResultAction(_:IndividualResultState,form:FormData):Promise<IndividualResultState>{
  const scope=await getExamScope();
  const sms=await getFeaturePermission('sms','write');
  if(!scope?.publish||!sms)return {status:'error',reason:'unauthorized'};
  const examId=String(form.get('exam')||''),studentId=String(form.get('student')||'');
  const body=String(form.get('body')||'').trim(),mode=String(form.get('mode')||'');
  if(!mongoose.isValidObjectId(examId)||!mongoose.isValidObjectId(studentId)||!body||body.length>600||hasUnknownChip(body)||!['preview','send'].includes(mode))return {status:'error',reason:'invalid'};
  const exam=await CenterExam.findOne({_id:examId,status:'published'}).select('classGroups').lean<{classGroups:mongoose.Types.ObjectId[]}|null>();
  if(!exam||!scopeCovers(scope,exam.classGroups))return {status:'error',reason:'unavailable'};
  const row=await (await import('@/models/CenterRecords')).CenterExamResult.findOne({exam:examId,student:studentId}).select('classGroup').lean<{classGroup:mongoose.Types.ObjectId}|null>();
  if(!row||!scopeCoversClass(scope,row.classGroup)||!exam.classGroups.some(id=>String(id)===String(row.classGroup)))return {status:'error',reason:'unavailable'};
  const values=(await resultMessagesForExam(examId)).find(entry=>entry.studentId===studentId&&entry.classId===String(row.classGroup));
  if(!values)return {status:'error',reason:'missingResult'};
  const guest=(await examGuestSmsCandidates(examId,String(row.classGroup))).find(entry=>entry.id===studentId);
  const source=guest?null:await resolveSmsSource({source:'student',id:studentId});
  const candidate=guest||source?.candidates.find(entry=>entry.id===studentId);
  if(!candidate)return {status:'error',reason:'unavailable'};
  const template=await smsTemplateBody('exam_result');
  if(!template)return {status:'error',reason:'template'};
  // The effective template is editable for this send only. Never overwrite the shared template.
  const edited=body!==template.body;
  const requestId=mode==='preview'?randomUUID():String(form.get('requestId')||'');
  if(mode==='send'&&!/^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(requestId))return {status:'error',reason:'previewFirst'};
  const provider=createSmsProvider();
  const plan=await buildSmsPlan({requestId,examId,examGuestIds:guest?[studentId]:[],
    students:[{...candidate,values:{...candidate.values,...values.values}}],
    templateKey:'exam_result',customText:edited?body:undefined,audience:'guardian',onePerPhone:true},provider);
  // Keep the batch recognizable in history even when the operator edited the wording for this child.
  if(edited){plan.templateKey='exam_result';plan.purpose='exam_result'}
  const message=plan.items[0]?.message;
  if(plan.blocked||!message||plan.skipped.length)return {status:'error',reason:plan.blocked||plan.skipped[0]?.reason||'noRecipient'};
  const snapshot:IndividualResultState={status:'preview',requestId,studentId,body,message,phone:plan.items[0]?.phone,cost:plan.estimatedCost,quiet:plan.quiet};
  if(mode==='preview')return snapshot;
  if(form.get('confirm')!=='YES'||form.get('previewMessage')!==message||form.get('previewBody')!==body||form.get('previewStudent')!==studentId)return {...snapshot,status:'error',reason:'previewChanged'};
  // An individual retry must not silently resend a successful/queued result for this exam.
  // Failed/skipped rows may be retried; a deliberate resend requires a separate confirmation.
  const batchIds=await CenterSmsBatch.find({exam:examId}).select('_id').lean<{_id:mongoose.Types.ObjectId}[]>();
  const earlier=await CenterSmsLog.exists({batch:{$in:batchIds.map(b=>b._id)},
    ...(guest?{examParticipant:studentId}:{student:studentId}),status:{$in:['sent','queued']}});
  if((earlier||plan.duplicates.includes(studentId))&&form.get('resend')!=='YES')return {...snapshot,status:'error',reason:'alreadySent'};
  if(!provider.configured||(provider.name==='bulksmsbd'&&process.env.CENTER_SMS_WRITE_ENABLED!=='true'))return {...snapshot,status:'error',reason:'provider'};
  if(plan.lowBalance)return {...snapshot,status:'error',reason:'balance'};
  const outcome=await executeSmsPlan(plan,{actor:scope.userId,provider});
  await audit(scope.userId,'exam.result-individual',examId);
  return {...snapshot,status:'sent',batchId:outcome.batchId,delivery:outcome.status};
}
