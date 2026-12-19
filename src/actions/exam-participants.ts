'use server';
/** Narrow, independently authorized doors for an exam-only attendee and an individual result send. */
import {randomUUID} from 'node:crypto';
import mongoose from 'mongoose';
import {getExamScope} from '@/lib/exams/exam-actor';
import {scopeCovers,scopeCoversClass} from '@/lib/exams/exam-scope';
import {getFeaturePermission} from '@/lib/admin/guard';
import {audit} from '@/lib/admin/helpers';
import {CenterExam,CenterExamResult,CenterSmsBatch,CenterSmsLog} from '@/models/CenterRecords';
import {resultMessagesForExam} from '@/lib/exams/exam-view';
import {resolveSmsSource} from '@/lib/center/sms-source';
import {examGuestSmsCandidates} from '@/lib/center/exam-guests';
import {buildSmsPlan,executeSmsPlan,smsTemplateBody} from '@/lib/center/sms-send';
import {createSmsProvider} from '@/lib/center/sms-provider';
import {splitDelivery,deliveryApproval,approvalValid,deliverPushChoices,pinDelivery} from '@/lib/center/push-first';
import {hasUnknownChip} from '@/lib/center/sms-templates';

export interface IndividualResultState{
  status:'idle'|'preview'|'sent'|'error';reason?:string;requestId?:string;
  studentId?:string;body?:string;message?:string;phone?:string;cost?:number;pushCount?:number;smsCount?:number;pushConfigured?:boolean;approval?:string;batchId?:string;delivery?:string;quiet?:boolean;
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
  const split=await splitDelivery(plan);
  const approved=deliveryApproval(split,scope.userId,requestId,Date.now()+5*60_000);
  const snapshot:IndividualResultState={status:'preview',requestId,studentId,body,message,phone:plan.items[0]?.phone,cost:split.sms.estimatedCost,pushCount:split.push.length,smsCount:split.sms.recipientCount,pushConfigured:split.configured,approval:approved,quiet:plan.quiet&&!!split.sms.recipientCount};
  if(mode==='preview')return snapshot;
  if(form.get('confirm')!=='YES'||!approvalValid(form.get('approval'),split,scope.userId,requestId,new Date())||form.get('previewMessage')!==message||form.get('previewBody')!==body||form.get('previewStudent')!==studentId)return {...snapshot,status:'error',reason:'previewChanged'};
  // An individual retry must not silently resend a successful/queued result for this exam.
  // Failed/skipped rows may be retried; a deliberate resend requires a separate confirmation.
  const batchIds=await CenterSmsBatch.find({exam:examId}).select('_id').lean<{_id:mongoose.Types.ObjectId}[]>();
  const earlier=await CenterSmsLog.exists({batch:{$in:batchIds.map(b=>b._id)},
    ...(guest?{examParticipant:studentId}:{student:studentId}),status:{$in:['sent','queued']}});
  if((earlier||plan.duplicates.includes(studentId))&&form.get('resend')!=='YES')return {...snapshot,status:'error',reason:'alreadySent'};
  if(split.push.length&&!split.configured)return {...snapshot,status:'error',reason:'previewChanged'};
  if(split.sms.recipientCount&&(!provider.configured||(provider.name==='bulksmsbd'&&process.env.CENTER_SMS_WRITE_ENABLED!=='true'))) return {...snapshot,status:'error',reason:'provider'};
  if(split.sms.lowBalance)return {...snapshot,status:'error',reason:'balance'};
  if(!await pinDelivery(split,scope.userId,requestId))return {...snapshot,status:'error',reason:'previewChanged'};
  const outcome=split.sms.recipientCount?await executeSmsPlan(split.sms,{actor:scope.userId,provider}):null;
  await deliverPushChoices(split,requestId);
  await audit(scope.userId,'exam.result-individual',examId);
  return {...snapshot,status:'sent',batchId:outcome?.batchId||'',delivery:outcome?.status||'done'};
}
