/**
 * The server contract behind SendSmsDialog (R2).
 *
 * One function for preview, approve, send and retry, so the dialog has exactly one way to reach the
 * provider and that way is testable without a browser. The route handler adds only what HTTP needs:
 * the session guard, the origin check and JSON decoding.
 *
 * Rules this function enforces, in the order an operator meets them:
 *   • the request is validated before anything is read (an unknown source resolves to nobody);
 *   • the preview is built by buildSmsPlan, which is read-only — no batch, no log row, no send;
 *   • a blocked plan (empty body, unrendered chip) is refused with 409 instead of being sent;
 *   • a send is idempotent on requestId: the same key twice is one batch, so a double-click or a
 *     refreshed tab cannot send twice;
 *   • "skip those" drops the students who already had this template for this month in 24 hours;
 *   • quiet hours queue the batch unless the operator confirmed "send anyway";
 *   • a retry re-sends only the failed rows of one batch, and never a batch that has none.
 *
 * Credentials are never part of a response: only the provider's balance number is.
 */
import 'server-only';
import bnMessages from '@/messages/bn.json';
import enMessages from '@/messages/en.json';
/** One catalog sentence in both languages: a resolved problem row stores the pair it was closed with. */
function smsPair(key:string,params:Record<string,string|number>={}):{bn:string;en:string}{
  const fill=(template:string):string=>String(template).replace(/\{(\w+)\}/g,(whole,name)=>(name in params?String(params[name]):whole));
  const at=(catalog:unknown):string=>fill(String(key.split('.').reduce<unknown>((node,part)=>((node||{}) as Record<string,unknown>)[part],catalog)??key));
  return {bn:at(bnMessages.sms),en:at(enMessages.sms)};
}


import {createHash} from 'node:crypto';
import {splitDelivery,deliveryApproval,approvalValid,deliverPushChoices,pinDelivery} from './push-first';
import {namedTemplateBlanks,validatedBlankValues} from './template-blanks';
import {quoteFailedSms,approvedFailedSms} from './sms-retry-quote';
import mongoose from 'mongoose';
import {CenterClassGroup,CenterSmsBatch,CenterSmsLog,CenterStudent,CenterExam,CenterExamResult} from '@/models/CenterRecords';
import {Lead} from '@/models/Lead';
import {normalizePhone} from './phone';
import {loadSmsTemplates} from './sms-send';
import {audit} from '@/lib/admin/helpers';
import {createSmsProvider,type SmsProvider} from './sms-provider';
import {dhakaCalendar} from './month-status';
import {buildSmsPlan,executeSmsPlan,loadSmsSettings,monthSmsTotals,retryFailedSms,sentMessagesToday,smsBatchExists} from './sms-send';
import {dailyLimitApplies,dailySmsLimitOf,dailyLimitReachedMessage} from './sms-staff';
import {resolveSmsSource} from './sms-source';
import {enteredNumberTopic,isSmsTemplateKey,numberTemplateFits} from './sms-templates';
import {resultMessagesForExam,resultMessagesIgnoringStatus} from '@/lib/exams/exam-view';
import {examGuestSmsCandidates} from './exam-guests';
import {
  autoProblemText,findAutoSmsProblem,noteAutoSmsRetryFailed,recordAutoSmsProblem,resolveAutoSmsProblem,
  type AutoSmsCause,type AutoSmsContext,type AutoSmsTrigger,
} from './sms-auto-problems';

export type SmsDialogMode='preview'|'approve'|'send'|'retry'|'retry-quote';
export type SmsDialogSource='dues'|'class'|'students'|'student'|'receipt'|'lead'|'leads'|'numbers'|'examResults'|'examIndividual';

/** CenterSmsBatch.requestId is constrained to a 36-character UUID; anything else cannot be stored. */
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** The dialog can hold a selection, but not the whole school — a bigger send goes class by class. */
const MAX_IDS=1000;
const MAX_TEXT=600;

export interface SmsDialogInput{
  mode?:string;
  source?:string;
  classGroup?:string;
  ids?:unknown;
  numbers?:unknown;
  consent?:unknown;
  id?:string;
  exam?:string;
  batchId?:string;
  receipt?:{student?:string;amount?:unknown;month?:string;receiptNo?:string;dueDate?:string};
  templateKey?:string;
  text?:string;
  /** True when the exam-result template was edited in this send dialog. */
  editedTemplate?:boolean;
  subject?:string;
  target?:string;
  groupSiblings?:unknown;
  force?:unknown;
  skipDuplicates?:unknown;
  approval?:unknown;
  language?:unknown;
  blanks?:unknown;
  requestId?:string;
}

export interface SmsDialogOutcome{status:number;body:Record<string,unknown>}

/**
 * `provider` is an injection point for tests: the counting fake in tests/sms-dialog.integration.ts
 * proves the failure paths (a refused send, a batch with failures to retry) without a network and
 * without a real message ever leaving. Production passes nothing and gets the configured provider.
 */
export interface SmsDialogOptions{
  now?:Date;
  provider?:SmsProvider;
  /**
   * A human retry of a recorded problem. It gets its own request id, because the whole point of
   * `autoRequestId` is that the SAME attempt can never send twice — and a retry is a new attempt,
   * authorized by a named admin. Attempt 1 (or none) keeps the original id byte for byte.
   */
  attempt?:number;
  /** False only inside retryAutoSmsProblem, which owns the problem row it is retrying. */
  record?:boolean;
  /** True only inside retryAutoSmsProblem: an operator asked for this one message by name. */
  ignoreToggle?:boolean;
  /**
   * R3.11: who is asking, so the per-user daily ceiling can be counted for them. Absent for the
   * automatic sends and for retries of a recorded problem, which are the centre's own messages and
   * not an operator's — a cron must never be stopped by somebody's allowance.
   */
  role?:string;
  /** Server-action-only preview of an unpublished exam; never permits delivery before publishing. */
  allowDraftResultPreview?:boolean;
  /** Only the publish flow uses paid-SMS quotes; the normal dialog remains push-first. */
  smsOnlyResult?:boolean;
  /** Full recipient list is returned only to the scoped server-side publish quote. */
  fullResultPreview?:boolean;
  /** Counting fake in integration tests; production always uses the push ledger. */
  pushDelivery?:typeof deliverPushChoices;
}

/**
 * A deterministic requestId for the automatic sends. CenterSmsBatch.requestId is constrained to a
 * 36-character hex-and-dash UUID, and it is what makes an auto-send idempotent: the same receipt, or
 * the same class on the same day, can never produce a second batch.
 */
export function autoRequestId(...parts:(string|number)[]):string{
  const hex=createHash('sha1').update(parts.join('|')).digest('hex');
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20,32)}`;
}

const ok=(body:Record<string,unknown>,status=200):SmsDialogOutcome=>({status,body:{ok:true,...body}});
const bad=(detail:string,status=400):SmsDialogOutcome=>({status,body:{ok:false,error:'invalid',detail}});
const blocked=(reason:string,extra:Record<string,unknown>={}):SmsDialogOutcome=>({status:409,body:{ok:false,blocked:reason,...extra}});

function idList(value:unknown):string[]{
  if(!Array.isArray(value))return [];
  return value.filter((item):item is string=>typeof item==='string'&&mongoose.isValidObjectId(item)).slice(0,MAX_IDS);
}

type Plan=Awaited<ReturnType<typeof buildSmsPlan>>;

/** The plan reduced to what the dialog shows; the publish quote alone requests every recipient. */
export function previewOf(plan:Plan,names:Map<string,string>,channels?:Map<string,string>,all=false){
  return {
    phones:plan.recipientCount,
    messages:plan.recipientCount,
    segments:plan.segmentCount,
    cost:plan.estimatedCost,
    unitCost:plan.unitCost,
    balance:plan.balance.ok?plan.balance.balance:null,
    balanceOk:plan.balance.ok,
    lowBalance:plan.lowBalance,
    quiet:plan.quiet,
    quietUntil:plan.quietUntil,
    blocked:plan.blocked,
    month:plan.month,
    body:plan.body,
    recipients:(all?plan.items:plan.items.slice(0,3)).map(item=>({phone:item.phone,studentName:item.studentName,preview:item.message,segments:channels?.get(`${item.phone}\0${item.message}`)==='push'?0:item.segments,cost:channels?.get(`${item.phone}\0${item.message}`)==='push'?0:item.cost,channel:channels?.get(`${item.phone}\0${item.message}`)||'sms'})),
    skipped:plan.skipped.map(item=>({reason:item.reason,labelKey:item.labelKey,studentName:item.studentName,phone:item.phone})),
    skippedCount:plan.skipped.length,
    groupingRefused:plan.groupingRefused.map(item=>({phone:item.phone,reason:item.reason})),
    duplicates:plan.duplicates.map(id=>({id,name:names.get(id)||''})),
  };
}

export type SmsPreviewBody=ReturnType<typeof previewOf>;

/**
 * Run one dialog request. `actor` is the signed-in admin's User id; authorization itself is the
 * caller's job (the route handler answers 401 before this is reached).
 */
export async function runSmsDialog(input:SmsDialogInput,actor:string,options:SmsDialogOptions={}):Promise<SmsDialogOutcome>{
  const now=options.now||new Date();
  const mode=(['approve','send','retry','retry-quote'].includes(String(input.mode))?String(input.mode):'preview') as SmsDialogMode;
  const provider=options.provider||createSmsProvider();

  if(mode==='retry'||mode==='retry-quote'){
    const batchId=String(input.batchId||'');
    if(!mongoose.isValidObjectId(batchId))return bad('batchId');
    if(mode==='retry-quote'){
      const quote=await quoteFailedSms(batchId,actor,now);
      return quote?ok({mode,quote}):bad('batchId');
    }
    if(!await approvedFailedSms(batchId,actor,input.approval,now))return blocked('RETRY_QUOTE_CHANGED');
    const outcome=await retryFailedSms(batchId,actor,provider);
    if(!outcome.retried)return blocked('NOTHING_TO_RETRY',{batchId,retried:0,sent:outcome.sent,failed:outcome.failed});
    return ok({mode:'retry',batchId,retried:outcome.retried,sent:outcome.sent,failed:outcome.failed,monthTotals:await monthSmsTotals(now)});
  }

  const source=String(input.source||'');
  if(source!=='dues'&&source!=='class'&&source!=='students'&&source!=='student'&&source!=='receipt'&&source!=='lead'&&source!=='leads'&&source!=='teacherCandidates'&&source!=='numbers'&&source!=='examResults'&&source!=='examIndividual')return bad('source');
  const templateKey=String(input.templateKey||'');
  if(!isSmsTemplateKey(templateKey)&&!(await loadSmsTemplates()).some(row=>row.key===templateKey&&row.active))return bad('templateKey');
  const language=input.language===undefined?'bn':String(input.language);
  if(language!=='bn'&&language!=='en')return bad('language');
  const selected=templateKey==='custom'?null:(await loadSmsTemplates()).find(row=>row.key===templateKey&&row.active);
  if(language==='en'&&!selected?.bodyEn)return bad('template language');
  const blankKeys=selected?namedTemplateBlanks((source==='examResults'||source==='examIndividual')&&input.editedTemplate?String(input.text||'').slice(0,MAX_TEXT):(language==='en'?selected.bodyEn:selected.body)):[];
  const blanks=validatedBlankValues(input.blanks,blankKeys);
  if(blanks===null)return bad('blanks');
  const target=String(input.target||'guardian');
  if(target!=='guardian'&&target!=='student'&&target!=='both')return bad('target');
  const requestId=String(input.requestId||'');
  if(!UUID.test(requestId))return bad('requestId');
  const text=String(input.text||'').slice(0,MAX_TEXT);
  /** Only a {subject} chip requires an explicit topic. Otherwise the first line of the
   * chosen message names the manual batch (unless the operator supplied a topic). */
  const subject=String(input.subject||'').slice(0,120);
  const chosenBody=source==='numbers'&&templateKey!=='custom'
    ?(language==='en'?selected?.bodyEn:selected?.body)||'':text;
  const topic=source==='numbers'?enteredNumberTopic(chosenBody,subject):undefined;
  // A missing {subject} has to be previewable as zero sendable recipients with an incomplete
  // reason, so step one can still lead to the editor. Sending still requires a real topic.
  if(source==='numbers'&&!topic&&mode==='send')return bad('topic');
  const groupSiblings=input.groupSiblings!==false;
  const force=input.force===true;
  const skipDuplicates=input.skipDuplicates===true;
  if(source==='dues'||source==='class'||source==='examResults'){
    if(!mongoose.isValidObjectId(String(input.classGroup||'')))return bad('classGroup');
  }
  // One student or one visitor is an id; a selection of either is a list of ids. A visitor send with no
  // ids is refused rather than read as "everybody in the book" (R3.9).
  if((source==='student'||source==='lead')&&!mongoose.isValidObjectId(String(input.id||'')))return bad('id');
  if((source==='students'||source==='leads'||source==='teacherCandidates')&&!idList(input.ids).length)return bad('ids');
  const raw=input.receipt&&typeof input.receipt==='object'?input.receipt:undefined;
  const [receiptYear,receiptMonth]=String(raw?.month||'').split('-').map(Number);
  const receipt=raw?{
    student:String(raw.student||''),
    amount:Number(raw.amount),
    month:{year:receiptYear,month:receiptMonth},
    receiptNo:String(raw.receiptNo||'').slice(0,40),
    dueDate:String(raw.dueDate||'').slice(0,20),
  }:undefined;
  if(source==='receipt'&&(!receipt||!mongoose.isValidObjectId(receipt.student)||!Number.isFinite(receipt.amount)||receipt.amount<0
    ||!Number.isInteger(receipt.month.year)||receipt.month.year<1900||receipt.month.year>2200
    ||!Number.isInteger(receipt.month.month)||receipt.month.month<1||receipt.month.month>12))return bad('receipt');

  const isExam=source==='examResults'||source==='examIndividual';
  const examId=String(input.exam||'');
  let examGuestIds:string[]=[];
  let examClass='';
  if(isExam){
    if(!mongoose.isValidObjectId(examId)||templateKey!=='exam_result'||(text.trim()&&!input.editedTemplate)||target!=='guardian'||options.role!=='admin')return bad('exam');
    const draftPreview=source==='examResults'&&(mode==='preview'||mode==='approve')&&options.allowDraftResultPreview===true;
    const exam=await CenterExam.findOne({_id:examId,status:draftPreview?'draft':'published'}).select('classGroups').lean<{classGroups:unknown[]}|null>();
    if(!exam)return bad('exam');
    if(source==='examResults')examClass=String(input.classGroup||'');
    else {
      if(!mongoose.isValidObjectId(String(input.id||'')))return bad('id');
      const row=await CenterExamResult.findOne({exam:examId,student:input.id}).select('classGroup').lean<{classGroup:unknown}|null>();
      if(!row)return bad('result');
      examClass=String(row.classGroup);
    }
    if(!exam.classGroups.some(group=>String(group)===examClass))return bad('classGroup');
  }
  // Entered numbers have no student/lead identity. Never infer one from a typed phone.
  // Consent must be attested, and a known opt-out/do-not-contact number is always excluded.
  let manual:string[]=[];
  let manualExcluded=new Set<string>();
  if(source==='numbers'){
    if(options.role!=='admin'&&options.role!=='superadmin')return bad('role',403);
    if(input.consent!==true)return bad('consent');
    if(!Array.isArray(input.numbers)||!input.numbers.length||input.numbers.length>1000||
      input.numbers.some(value=>typeof value!=='string'||value.length>30||!normalizePhone(value)))return bad('numbers');
    manual=[...new Set(input.numbers.map(value=>normalizePhone(value as string)!))];
    const [students,leads]=await Promise.all([
      CenterStudent.find({$or:[{guardianPhone:{$in:manual}},{studentPhone:{$in:manual}},{altPhone:{$in:manual}}]}).select('guardianPhone studentPhone altPhone smsOptOut status').limit(5001).lean(),
      Lead.find({'phones.normalized':{$in:manual},$or:[{doNotContact:true},{status:'do_not_contact'}]}).select('phones.normalized').limit(5001).lean(),
    ]);
    if(students.length>5000||leads.length>5000)return blocked('AUDIENCE_TOO_LARGE');
    const excluded=new Set<string>();
    for(const row of students)if(row.smsOptOut||row.status==='removed')for(const phone of [row.guardianPhone,row.studentPhone,row.altPhone])if(phone)excluded.add(phone);
    for(const row of leads)for(const phone of row.phones||[])excluded.add(phone.normalized);
    manualExcluded=excluded;
    const allowed=(await loadSmsTemplates()).find(row=>row.key===templateKey&&row.active);
    if(templateKey!=='custom'&&allowed&&!numberTemplateFits(language==='en'?allowed.bodyEn:allowed.body,namedTemplateBlanks(language==='en'?allowed.bodyEn:allowed.body)))return bad('template variables');
  }
  const resolved=source==='numbers'?{
    candidates:manual.map(phone=>({id:phone,nameBn:phone,status:'active' as const,smsOptOut:manualExcluded.has(phone),guardianPhone:phone,studentPhone:'',altPhone:'',holds:[],values:{}})),
    className:'',monthKey:'',monthLabel:'',subjectKind:'numbers' as const,
  }:await resolveSmsSource({
    source:(isExam?'class':source) as Exclude<SmsDialogSource,'numbers'|'examResults'|'examIndividual'>,
    classGroup:isExam?examClass:String(input.classGroup||''),
    exam:isExam?examId:undefined,
    ids:idList(input.ids),
    id:String(input.id||''),
    receipt,
  },now);
  if(isExam){
    const guests=await examGuestSmsCandidates(examId,examClass);
    const values=new Map((await ((mode==='preview'||mode==='approve')&&options.allowDraftResultPreview
      ?resultMessagesIgnoringStatus(examId):resultMessagesForExam(examId))).map(entry=>[entry.studentId,entry.values]));
    examGuestIds=guests.map(guest=>guest.id);
    const candidates=source==='examIndividual'
      ?[...resolved.candidates,...guests].filter(candidate=>candidate.id===String(input.id))
      :[...resolved.candidates,...guests];
    resolved.candidates=candidates.map(candidate=>({...candidate,values:{...candidate.values,...values.get(candidate.id)}}));
  }
  const names=new Map(resolved.candidates.map(candidate=>[candidate.id,candidate.nameBn]));
  const [settings,plan]=await Promise.all([
    loadSmsSettings(),
    buildSmsPlan({
      requestId,
      examId:isExam?examId:undefined,examGuestIds,
      students:resolved.candidates,
      templateKey,
      customText:isExam?undefined:text,
      templateText:isExam&&input.editedTemplate?text:undefined,
      language:language as 'bn'|'en',blanks,
      audience:target,
      onePerPhone:groupSiblings,
      month:resolved.monthKey||undefined,
      subjectKind:resolved.subjectKind,
      globalValues:{class:resolved.className||undefined,subject:subject||undefined},
      now,
    },provider),
  ]);
  if(source==='numbers'&&plan.items.length>0){
    const rows=await CenterSmsLog.find({phone:{$in:manual},templateKey:plan.templateKey,status:{$in:['sent','queued']},createdAt:{$gte:new Date(now.getTime()-24*60*60*1000)}}).select('phone').limit(3000).lean<{phone:string}[]>();
    plan.duplicates=[...new Set(rows.map(row=>row.phone))];
  }
  // Use rendered text for the history label when another chip (e.g. institute_phone)
  // was filled in by the plan; do not store a raw placeholder as the topic.
  plan.topic=source==='numbers'
    ?enteredNumberTopic(plan.items[0]?.message||chosenBody,subject):undefined;
  // Drop duplicate items from the displayed and approved split when the operator opted out.
  const visibleItems=skipDuplicates?plan.items.filter(item=>!item.studentIds.some(id=>plan.duplicates.includes(id))):plan.items;
  const split=options.smsOnlyResult&&isExam
    ?{push:[],sms:{...plan,items:visibleItems,recipientCount:visibleItems.length,
        segmentCount:visibleItems.reduce((sum,item)=>sum+item.segments,0),
        estimatedCost:plan.estimatedCost},configured:false}
    :await splitDelivery({...plan,items:visibleItems});
  const channels=new Map(split.push.map(({item})=>[`${item.phone}\0${item.message}`,'push']));
  const preview=previewOf({...plan,items:visibleItems,recipientCount:visibleItems.length,
    segmentCount:split.sms.segmentCount,
    estimatedCost:split.sms.estimatedCost,lowBalance:split.sms.lowBalance} as Plan,names,channels,options.fullResultPreview&&isExam);
  preview.messages=split.sms.recipientCount;
  preview.phones=visibleItems.length;
  // Preview figures always represent paid SMS only, while the distinct split is shown alongside them.
  const pushCount=split.push.length,smsCount=split.sms.recipientCount;
  const splitPreview={...preview,pushCount,smsCount,pushConfigured:split.configured,
    pushPhones:split.push.map(({item})=>item.phone),smsPhones:split.sms.items.map(item=>item.phone)};
  const limit=options.role&&dailyLimitApplies(options.role)?dailySmsLimitOf(settings):0;
  const sent=limit>0?await sentMessagesToday(actor,now):0;
  const remaining=Math.max(0,limit-sent);
  const daily=limit>0?{limit,sent,remaining}:null;

  if(mode==='preview')return ok({mode:'preview',preview:splitPreview,
    approval:deliveryApproval(split,actor,requestId,now.getTime()+5*60_000),
    institutePhone:settings.institutePhone,className:resolved.className,daily});
  if(plan.blocked)return blocked(plan.blocked,{preview:splitPreview});
  if(!visibleItems.length&&!(skipDuplicates&&plan.items.length))return blocked('NO_RECIPIENTS',{preview:splitPreview});
  if(!approvalValid(input.approval,split,actor,requestId,now))return blocked('PREVIEW_CHANGED',{preview:splitPreview});
  if(mode==='approve')return ok({mode:'approve',preview:splitPreview});
  if(options.smsOnlyResult&&split.sms.lowBalance)return blocked('LOW_BALANCE',{preview:splitPreview});
  if(pushCount&&!split.configured)return blocked('PUSH_UNCONFIGURED',{preview:splitPreview});
  if(daily&&smsCount>remaining&&!(await smsBatchExists(plan.requestId))){
    return blocked('DAILY_LIMIT',{preview:splitPreview,daily,
      messageBn:dailyLimitReachedMessage(limit,'bn'),messageEn:dailyLimitReachedMessage(limit,'en')});
  }
  if(!await pinDelivery(split,actor,requestId))return blocked('REQUEST_SPLIT_CHANGED',{preview:splitPreview});
  // SMS alone owns the paid batch. The push ledger claims each grouped message once per requestId.
  // Push is not a fallback for SMS and SMS is never a fallback for a failed push.
  const originalSms=skipDuplicates?(options.smsOnlyResult&&isExam?plan:await splitDelivery(plan).then(value=>value.sms)):split.sms;
  const summary=originalSms.items.length?await executeSmsPlan({...plan,items:originalSms.items,recipientCount:originalSms.recipientCount,
    segmentCount:originalSms.segmentCount,estimatedCost:originalSms.estimatedCost,
    lowBalance:originalSms.lowBalance},{actor,provider,force,skipDuplicates,now}):null;
  const pushed=await (options.pushDelivery||deliverPushChoices)(split,requestId);
  return ok({
    mode:'send',batchId:summary?.batchId||'',status:summary?.status||(pushed.failed&&!pushed.sent?'failed':'done'),
    sent:summary?.sent||0,failed:summary?.failed||0,skipped:summary?.skipped||plan.skipped.length,
    queued:summary?.queued||0,recipientCount:smsCount+pushCount,
    segmentCount:split.sms.segmentCount,estimatedCost:split.sms.estimatedCost,
    pushSent:pushed.sent,pushFailed:pushed.failed,pushCount,
    quietUntil:summary?.quietUntil||'',message:summary?.message||'push only',
    monthTotals:await monthSmsTotals(now),preview:splitPreview,
  });
}

/**
 * The automatic sends the settings page offers. Every one is guarded by its own toggle, all of which
 * ship OFF, and none of them may break the operation that triggered them: a receipt that is already
 * saved must stay saved even if the SMS cannot go out, and a published result must stay published.
 *
 * That rule is why these functions never throw — and it is also why a failure here used to be
 * invisible, because every caller swallows the error on purpose. So "did not go out" is recorded as an
 * automatic-SMS problem (src/lib/center/sms-auto-problems.ts), which the SMS page and the Overview
 * show in plain Bangla with a Retry button. Did not go out means any of: an exception, a blocked plan,
 * no recipient to send to, or a batch whose messages the provider rejected. What is NOT a problem: a
 * toggle that is off, a class with nobody overdue, and a send that is queued for quiet hours — those
 * are the system working.
 */
export async function batchCounts(batchId:string):Promise<{status:string;sent:number;failed:number;skipped:number}|null>{
  if(!batchId||!mongoose.isValidObjectId(batchId))return null;
  const row=await CenterSmsBatch.findById(batchId).select('status sentCount failedCount skippedCount').lean() as unknown as
    {status?:string;sentCount?:number;failedCount?:number;skippedCount?:number}|null;
  if(!row)return null;
  /* Group 3 reads `skipped` too: a result send has to be able to say how many children were left out
     because they had no marks, which is the number that proves no blank message went anywhere. */
  return {status:String(row.status||''),sent:Number(row.sentCount)||0,failed:Number(row.failedCount)||0,skipped:Number(row.skippedCount)||0};
}

/** Why a batch did not fully go out, in the provider's own code when there is one. Empty means fine. */
async function failedBatchCause(batchId:string):Promise<string>{
  const counts=await batchCounts(batchId);
  if(!counts||!counts.failed)return '';
  const row=await CenterSmsLog.findOne({batch:batchId,status:'failed'}).select('providerCode reason').lean() as unknown as
    {providerCode?:string;reason?:string}|null;
  return String(row?.providerCode||row?.reason||'failed');
}

/** A retried attempt needs its own request id, or idempotency would answer with the failed batch. */
function autoKey(parts:(string|number)[],options:SmsDialogOptions):string{
  return options.attempt&&options.attempt>1?autoRequestId(...parts,String(options.attempt)):autoRequestId(...parts);
}

/** Store a failure unless the caller owns the row already (a retry updates its own). */
async function failAuto(trigger:AutoSmsTrigger,context:AutoSmsContext,cause:AutoSmsCause,
  extra:{who?:string;batchId?:string;studentId?:string;classGroupId?:string},options:SmsDialogOptions):Promise<string>{
  if(options.record===false)return '';
  return recordAutoSmsProblem({context,cause,...extra});
}

export interface AutoSendOutcome{attempted:boolean;batchId?:string;reason?:string;problem?:string;failed?:boolean}

export async function autoSendReceipt(input:{student:string;amount:number;month:{year:number;month:number};receiptNo:string},options:SmsDialogOptions={}):Promise<AutoSendOutcome>{
  const context:AutoSmsContext={trigger:'auto_receipt',student:input.student,amount:input.amount,year:input.month.year,month:input.month.month,receiptNo:input.receiptNo};
  const now=options.now||new Date();
  let on=false,who=smsPair('who.receipt',{no:input.receiptNo}).bn;
  try{
    const settings=await loadSmsSettings();
    if(!settings.autoReceipt&&!options.ignoreToggle)return {attempted:false,reason:'autoReceipt off'};
    on=true;
    const provider=options.provider||createSmsProvider();
    const resolved=await resolveSmsSource({source:'receipt',receipt:{...input,dueDate:''}},now);
    const studentName=resolved.candidates[0]?.nameBn||'';
    if(studentName)who=`${who} · ${studentName}`;
    const plan=await buildSmsPlan({
      requestId:autoKey(['receipt',input.student,input.receiptNo,input.month.year,input.month.month],options),
      students:resolved.candidates,
      templateKey:'payment_receipt',
      audience:'guardian',
      onePerPhone:true,
      month:resolved.monthKey||undefined,
      globalValues:{class:resolved.className||undefined},
      now,
    },provider);
    if(plan.blocked||!plan.recipientCount){
      const reason=plan.blocked||'no recipient';
      const problem=await failAuto('auto_receipt',context,reason,{who,studentId:input.student},options);
      return {attempted:true,reason,failed:true,problem:problem||undefined};
    }
    // No actor: an automatic send is not a person. The batch's trigger says what created it.
    const summary=await executeSmsPlan(plan,{provider,now,trigger:'auto_receipt'});
    const cause=await failedBatchCause(summary.batchId);
    if(cause){
      const problem=await failAuto('auto_receipt',context,{code:cause},{who,batchId:summary.batchId,studentId:input.student},options);
      return {attempted:true,batchId:summary.batchId,reason:cause,failed:true,problem:problem||undefined};
    }
    return {attempted:true,batchId:summary.batchId};
  }catch(error){
    // The payment is saved. This must not become the operator's error, only the operator's to-do.
    if(!on){console.error('Automatic receipt SMS could not even read its settings',(error as Error).message);return {attempted:false,failed:true,reason:(error as Error).message}}
    const problem=await failAuto('auto_receipt',context,error as Error,{who,studentId:input.student},options);
    return {attempted:true,failed:true,reason:(error as Error).message,problem:problem||undefined};
  }
}

export interface AutoDueOutcome{batchId?:string;sent:number;skipped:number;status?:string;reason?:string;problem?:string;failed?:boolean}

/** One class's overdue reminders, for the daily job when auto-due is switched on. */
export async function autoSendClassDues(classGroup:string,options:SmsDialogOptions={}):Promise<AutoDueOutcome>{
  const now=options.now||new Date();
  const day=now.toISOString().slice(0,10);
  const context:AutoSmsContext={trigger:'auto_due',classGroup,day};
  let on=false,who='';
  try{
    const settings=await loadSmsSettings();
    if(!settings.autoDue&&!options.ignoreToggle)return {sent:0,skipped:0,reason:'autoDue off'};
    on=true;
    const provider=options.provider||createSmsProvider();
    const resolved=await resolveSmsSource({source:'dues',classGroup},now);
    who=`${resolved.className||smsPair('who.classFallback').bn} · ${day}`;
    // Nobody overdue is not a failure; it is the class having paid.
    if(!resolved.candidates.length)return {sent:0,skipped:0,reason:'no overdue students'};
    const plan=await buildSmsPlan({
      requestId:autoKey(['due',classGroup,day],options),
      students:resolved.candidates,
      templateKey:'due_reminder',
      audience:'guardian',
      onePerPhone:true,
      month:resolved.monthKey||undefined,
      globalValues:{class:resolved.className||undefined},
      now,
    },provider);
    if(plan.blocked||!plan.recipientCount){
      const reason=plan.blocked||'no recipient';
      const problem=await failAuto('auto_due',context,reason,{who,classGroupId:classGroup},options);
      return {sent:0,skipped:plan.skipped.length,reason,failed:true,problem:problem||undefined};
    }
    // No actor: this is the daily job, and audit() needs a real User ref (a 'system' actor writes
    // nothing at all). The batch and its log rows are the record; the job's response reports the counts.
    const summary=await executeSmsPlan(plan,{provider,skipDuplicates:true,now,trigger:'auto_due'});
    const cause=await failedBatchCause(summary.batchId);
    if(cause){
      const problem=await failAuto('auto_due',context,{code:cause},{who,batchId:summary.batchId,classGroupId:classGroup},options);
      return {batchId:summary.batchId,sent:summary.sent,skipped:summary.skipped,status:summary.status,reason:cause,failed:true,problem:problem||undefined};
    }
    return {batchId:summary.batchId,sent:summary.sent,skipped:summary.skipped,status:summary.status};
  }catch(error){
    // One unpriceable class must not stop the daily job, and must not be silent either.
    if(!on){console.error('Automatic due reminders could not even read their settings',(error as Error).message);return {sent:0,skipped:0,failed:true,reason:(error as Error).message}}
    const problem=await failAuto('auto_due',context,error as Error,{who,classGroupId:classGroup},options);
    return {sent:0,skipped:0,failed:true,reason:(error as Error).message,problem:problem||undefined};
  }
}

/**
 * One class's published results. Not a fee message, so held students are included — that decision is
 * sms-recipients.ts', made from the template's own `feeRelated` flag.
 */
export async function autoSendClassResults(input:{exam:string;classGroup:string},options:SmsDialogOptions={}):Promise<AutoSendOutcome>{
  const context:AutoSmsContext={trigger:'auto_result',exam:input.exam,classGroup:input.classGroup};
  const now=options.now||new Date();
  let on=false,who='';
  try{
    const settings=await loadSmsSettings();
    if(!settings.autoResult&&!options.ignoreToggle)return {attempted:false,reason:'autoResult off'};
    on=true;
    const provider=options.provider||createSmsProvider();
    const resolved=await resolveSmsSource({source:'class',classGroup:input.classGroup,exam:input.exam},now);
    who=resolved.className||smsPair('who.classFallback').bn;
    const guests=await examGuestSmsCandidates(input.exam,input.classGroup);
    if(!resolved.candidates.length&&!guests.length)return {attempted:true,reason:'no students'};
    /* Four of the sentence's five chips belong to one child each, so they are attached per candidate here
       rather than sent as class-wide values: a parent reading a total and a position has to be reading
       their own child's, and one result row per exam-and-student makes the id unambiguous. A candidate
       with no published row keeps no values and the plan skips them as `missing_value`, so an absent child
       is counted in the batch summary instead of being texted a result they do not have. */
    const valuesByStudent=new Map((await resultMessagesForExam(input.exam)).map(entry=>[entry.studentId,entry.values]));
    const students=[...resolved.candidates,...guests].map(candidate=>{
      const values=valuesByStudent.get(candidate.id);
      return values?{...candidate,values:{...candidate.values,...values}}:candidate;
    });
    /* A class inside a multi-class exam can legitimately have no results of its own — publishing refuses an
       exam with none at all, not one with none in this class. That is nothing to alarm anybody with a
       Problem card, so it is reported as a reason and the send simply does not happen. */
    if(!students.some(candidate=>valuesByStudent.has(candidate.id)))return {attempted:true,reason:'no results'};
    const plan=await buildSmsPlan({
      requestId:autoKey(['result',input.exam,input.classGroup],options),
      students,examId:input.exam,examGuestIds:guests.map(guest=>guest.id),
      templateKey:'exam_result',
      audience:'guardian',
      onePerPhone:true,
      globalValues:{class:resolved.className||undefined},
      now,
    },provider);
    if(plan.blocked||!plan.recipientCount){
      const reason=plan.blocked||'no recipient';
      const problem=await failAuto('auto_result',context,reason,{who,classGroupId:input.classGroup},options);
      return {attempted:true,reason,failed:true,problem:problem||undefined};
    }
    const summary=await executeSmsPlan(plan,{provider,now,trigger:'auto_result'});
    const cause=await failedBatchCause(summary.batchId);
    if(cause){
      const problem=await failAuto('auto_result',context,{code:cause},{who,batchId:summary.batchId,classGroupId:input.classGroup},options);
      return {attempted:true,batchId:summary.batchId,reason:cause,failed:true,problem:problem||undefined};
    }
    return {attempted:true,batchId:summary.batchId};
  }catch(error){
    if(!on){console.error('Automatic result SMS could not even read its settings',(error as Error).message);return {attempted:false,failed:true,reason:(error as Error).message}}
    const problem=await failAuto('auto_result',context,error as Error,{who,classGroupId:input.classGroup},options);
    return {attempted:true,failed:true,reason:(error as Error).message,problem:problem||undefined};
  }
}

/**
 * The daily job's automatic due reminders. Runs only when the toggle is on AND today (Asia/Dhaka) is
 * the operator's chosen day of the month, so a missed day never turns into a surprise bulk send on the
 * next run. Every class is its own batch with its own deterministic requestId, so re-running the job
 * on the same day sends nothing twice.
 */
export async function runAutoDue(options:SmsDialogOptions={}):Promise<{ran:boolean;day:number;autoDueDay:number;classes:number;sent:number;skipped:number;problems:number}>{
  const now=options.now||new Date();
  const settings=await loadSmsSettings();
  const today=dhakaCalendar(now).day;
  const idle={ran:false,day:today,autoDueDay:settings.autoDueDay,classes:0,sent:0,skipped:0,problems:0};
  if(!settings.autoDue&&!options.ignoreToggle)return idle;
  if(today!==settings.autoDueDay)return idle;
  const groups=await CenterClassGroup.find({active:true}).select('_id').sort({order:1}).limit(200).lean<{_id:unknown}[]>();
  let classes=0,sent=0,skipped=0,problems=0;
  for(const group of groups){
    try{
      const outcome=await autoSendClassDues(String(group._id),{now,provider:options.provider,record:options.record,ignoreToggle:options.ignoreToggle});
      if(outcome.batchId)classes+=1;
      sent+=outcome.sent;
      skipped+=outcome.skipped;
      if(outcome.problem)problems+=1;
    }catch(error){
      // autoSendClassDues records and returns instead of throwing, so this is the last-resort net: one
      // unpriceable class must not stop the others, and the job's response reports what did go out.
      problems+=1;
      console.error('Auto due reminders failed for one class',(error as Error).message);
    }
  }
  return {ran:true,day:today,autoDueDay:settings.autoDueDay,classes,sent,skipped,problems};
}

export interface AutoSmsRetryResult{ok:boolean;messageBn:string;messageEn:string;sent:number;batchId:string}

/**
 * Retry one recorded automatic-SMS problem, as the admin who clicked. Two paths, because they are not
 * the same act: a batch that exists has messages already built and priced, so its failed rows are
 * re-sent (and a batch that turned out fine, or that is waiting for quiet hours, is simply closed);
 * with no usable batch the automatic send is run again under a fresh request id, since the old one is
 * spent. Either way the row is resolved on success and updated with the new reason on failure, and
 * either way it is audited against a real user.
 */
export async function retryAutoSmsProblem(id:string,actor:string,options:SmsDialogOptions={}):Promise<AutoSmsRetryResult>{
  const row=await findAutoSmsProblem(id);
  if(!row||!row.context){const text=smsPair('results.notOpen');return {ok:false,messageBn:text.bn,messageEn:text.en,sent:0,batchId:''};}
  const provider=options.provider||createSmsProvider();
  const now=options.now||new Date();
  await audit(actor,'sms.autoretry',id);
  const done=async(key:string,params:Record<string,string|number>,sent:number,batchId:string):Promise<AutoSmsRetryResult>=>{
    const text=smsPair(key,params);const messageBn=text.bn,messageEn=text.en;
    await resolveAutoSmsProblem(id,actor,{bn:messageBn,en:messageEn});
    return {ok:true,messageBn,messageEn,sent,batchId};
  };
  const stillBroken=async(cause:AutoSmsCause,batchId:string):Promise<AutoSmsRetryResult>=>{
    await noteAutoSmsRetryFailed(id,row.trigger,cause,batchId||undefined);
    const text=autoProblemText(row.trigger,cause);
    return {ok:false,messageBn:text.messageBn,messageEn:text.messageEn,sent:0,batchId};
  };
  try{
    if(row.batchId){
      const counts=await batchCounts(row.batchId);
      if(counts?.status==='done')return await done('results.alreadySent',{},counts.sent,row.batchId);
      if(counts?.status==='queued')return await done('results.queued',{},0,row.batchId);
      if(counts?.failed){
        const result=await retryFailedSms(row.batchId,actor,provider);
        if(result.retried&&result.failed===0){
          return await done('results.sentCount',{count:result.sent},result.sent,row.batchId);
        }
        const cause=await failedBatchCause(row.batchId);
        return await stillBroken({code:cause||'failed'},row.batchId);
      }
    }
    const attempt=row.attempts+1;
    const runOptions:SmsDialogOptions={...options,provider,now,attempt,record:false,ignoreToggle:true};
    const context=row.context;
    const outcome=context.trigger==='auto_receipt'
      ? await autoSendReceipt({student:context.student,amount:context.amount,month:{year:context.year,month:context.month},receiptNo:context.receiptNo},runOptions)
      : context.trigger==='auto_due'
        ? await autoSendClassDues(context.classGroup,runOptions)
        : await autoSendClassResults({exam:context.exam,classGroup:context.classGroup},runOptions);
    const batchId=outcome.batchId||'';
    const reason=outcome.reason||'';
    // Nothing left to send is not a failure to retry: the class paid, or the student list emptied.
    if(reason==='no overdue students'||reason==='no students'){
      return await done('results.nothingLeft',{},0,batchId);
    }
    if(reason)return await stillBroken(reason,batchId);
    const cause=await failedBatchCause(batchId);
    if(cause)return await stillBroken({code:cause},batchId);
    const counts=await batchCounts(batchId);
    return await done('results.retryWorked',{},counts?.sent||0,batchId);
  }catch(error){
    return await stillBroken(error as Error,'');
  }
}
