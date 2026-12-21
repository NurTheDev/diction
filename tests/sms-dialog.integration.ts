// @ts-nocheck -- R2 SendSmsDialog contract against a disposable database; synthetic records only.
/**
 * R2 · The dialog's server contract. One function, three modes, proved against a database with a
 * counting fake provider (no network, no real message ever leaves):
 *   a preview is read-only and reports recipients, skipped numbers with reasons, the first three
 *   messages, characters/segments/cost against the balance and a low-balance warning · sibling
 *   grouping on and off · guardian / student / both · the due list is DUE only · a receipt carries
 *   its own amount, month and number · an empty body or an unrendered chip is refused instead of
 *   sent · one requestId is one batch, so a double-click cannot send twice · "skip those" drops the
 *   students already messaged in 24 hours · retry re-sends only failed rows and refuses when there
 *   are none · quiet hours queue and the flush sends · the three auto-send toggles are OFF by
 *   default and idempotent when switched on · and no credential appears in any response or row.
 */
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import assert from 'node:assert/strict';
import bnMessages from '../src/messages/bn.json';
import enMessages from '../src/messages/en.json';
/** One sms-namespace key read out of a catalog: the labels live in the message files now. */
const smsLabel=(catalog:unknown,key:string):string=>String(key.split('.').reduce((node:unknown,part:string)=>(node as Record<string,unknown>)?.[part],catalog)??'');
const bothLabels=(key:string):boolean=>!!smsLabel(bnMessages.sms,key).trim()&&!!smsLabel(enMessages.sms,key).trim();

import {randomUUID} from 'node:crypto';
import {preflight,testDbName} from './helpers/env-preflight';
import {User} from '../src/models/User';
import {CenterClassGroup,CenterStudent,CenterSettings,CenterPayment,CenterExam,CenterExamResult,CenterSmsBatch,CenterSmsLog,CenterSmsTemplate} from '../src/models/CenterRecords';
import {runSmsDialog,autoSendReceipt,autoSendClassDues,autoSendClassResults,runAutoDue,autoRequestId} from '../src/lib/center/sms-dialog';
import {flushQueuedSms} from '../src/lib/center/sms-send';
import {runMorningSummary} from '../src/lib/admin/morning-summary';
import {SMS_SKIP_REASONS} from '../src/lib/center/sms-recipients';
import {estimateSms} from '../src/lib/center/sms-provider';

const API_KEY='sk-dialog-integration-9a1c';
const SENDER_ID='DictionTestSender';
/** Every response the dialog returns, so one pass at the end can prove no credential leaked. */
const bodies=[];

function fakeProvider(answer={status:'submitted',code:'202'},balance=5000){
  const calls=[];
  return {
    calls,
    provider:{
      name:'mock',
      configured:true,
      async send(phone,message){calls.push({kind:'send',items:[{phone,message}]});return typeof answer==='function'?answer(calls.length):answer},
      async sendMany(items){calls.push({kind:'sendMany',items});return typeof answer==='function'?answer(calls.length):answer},
      async balance(){return {ok:true,balance}},
    },
    itemCount(){return calls.reduce((sum,call)=>sum+call.items.length,0)},
  };
}

/** Dhaka HH:MM some minutes from `base` — used to build a quiet window that certainly contains now. */
function dhakaClock(base:Date,offsetMinutes:number):string{
  const shifted=new Date(base.getTime()+offsetMinutes*60000);
  const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Dhaka',hour:'2-digit',minute:'2-digit',hour12:false}).formatToParts(shifted);
  return `${String(Number(parts.find(p=>p.type==='hour').value)%24).padStart(2,'0')}:${parts.find(p=>p.type==='minute').value}`;
}

async function run(){
  await preflight({mongo:true,test:'tests/sms-dialog.integration.ts — needs a MongoDB (or TEST_MONGO_URI from npm run test-mode)'});
  const shared=process.env.TEST_MONGO_URI||null;
  const mongo=shared?{getUri:()=>shared,stop:async()=>{}}:await MongoMemoryReplSet.create({replSet:{count:1}});
  await mongoose.connect(mongo.getUri(),{dbName:testDbName()});
  if(shared){for(const c of await mongoose.connection.db.listCollections().toArray()){await mongoose.connection.db.collection(c.name).deleteMany({}).catch(()=>{})}}
  process.env.BULKSMSBD_API_KEY=API_KEY;
  process.env.BULKSMSBD_SENDER_ID=SENDER_ID;
  process.env.SMS_PROVIDER='mock';
  process.env.NEXTAUTH_SECRET='sms-dialog-test-secret-at-least-32-characters';

  try{
    // A fixed "now" in Dhaka: 20 March 2026, ten days after the due day, so January to March are
    // overdue for a student who started in January and never paid.
    const now=new Date('2026-03-20T10:00:00+06:00');
    const actor=await User.create({name:'Dialog Actor',email:'sms-dialog@example.test',passwordHash:await bcrypt.hash('Dialog-Only-2026!',12),role:'admin',active:true,phone:'01711000000'});
    const actorId=String(actor._id);
    const group=await CenterClassGroup.create({name:{bn:'ডায়ালগ ক্লাস',en:'Dialog Class'},academicYear:2026});
    const classId=String(group._id);
    // The quiet window starts EMPTY (start equals end): CI can run at any Dhaka hour, and phase 8
    // builds a real window around `now` when it needs one.
    await CenterSettings.create({key:'main',smsUnitCost:0.5,quietStart:'00:00',quietEnd:'00:00',institutePhone:'01711000000',dueDay:10,autoReceipt:false,autoResult:false,autoDue:false,autoDueDay:10});

    const base={classGroup:group._id,startMonth:{year:2026,month:1},feeHistory:[{effectiveFrom:{year:2026,month:1},amount:1000}],admissionDate:'2026-01-05'};
    const make=(index,over={})=>CenterStudent.create({studentId:`SYNTH-DLG-${index}`,name:{bn:`শিক্ষার্থী ${index}`},guardianName:'অভিভাবক',...base,...over});

    const paid=await make(1,{guardianPhone:'01711000001'});
    const siblingA=await make(2,{guardianPhone:'01711000002'});
    const siblingB=await make(3,{guardianPhone:'01711000002',feeHistory:[{effectiveFrom:{year:2026,month:1},amount:500}]});
    const removed=await make(4,{guardianPhone:'01711000004',status:'removed',removal:{reason:'synthetic',removedAt:now}});
    const optedOut=await make(5,{guardianPhone:'01711000005',smsOptOut:true});
    const held=await make(7,{guardianPhone:'01711000007',status:'on_hold',holds:[{start:{year:2026,month:3},end:{year:2026,month:4},reason:'synthetic',recordedBy:actor._id}]});
    const studentOnly=await make(8,{guardianPhone:'',studentPhone:'01711000008'});
    const paidUp=await make(9,{guardianPhone:'01711000009'});
    await CenterPayment.insertMany([1,2,3].map(month=>({student:paidUp._id,classGroupAtPayment:group._id,type:'monthly',academicYear:2026,month,amount:1000,receiptNo:'SYNTH-PAID',paidOn:'2026-01-05',receivedBy:actor._id,groupId:'synthetic',status:'valid'})));

    const idOf=doc=>String(doc._id);
    const call=async(input,options={})=>{
      const config={now,provider:options.provider||fakeProvider().provider,role:options.role};
      const approval=input.mode==='send'&&!input.approval?
        (await runSmsDialog({...input,mode:'preview'},actorId,config)).body.approval:
        input.mode==='retry'&&!input.approval?
          (await runSmsDialog({...input,mode:'retry-quote'},actorId,config)).body.quote?.approval:input.approval;
      const outcome=await runSmsDialog({...input,approval},actorId,config);
      bodies.push(JSON.stringify(outcome.body));return outcome;
    };
    const previewOf=outcome=>outcome.body.preview;

    // ---- 1. A preview from the class source: who is in, who is skipped and why, and the figures.
    const one=await call({mode:'preview',source:'class',classGroup:classId,templateKey:'due_reminder',target:'guardian',groupSiblings:true,requestId:randomUUID()});
    assert.equal(one.status,200,'a preview is a normal response');
    const p1=previewOf(one);
    assert.deepEqual(p1.recipients.map(item=>item.phone).sort(),['01711000001','01711000002'],'siblings share one message and the paid-up, removed, opted-out, held and phoneless students are not messaged');
    assert.equal(p1.messages,2);
    assert.equal(p1.phones,2);
    const grouped=p1.recipients.find(item=>item.phone==='01711000002');
    assert.match(grouped.preview,/৪৫০০/,'the grouped sibling message quotes the summed total in Bangla digits (3000 + 1500)');
    assert.equal(p1.unitCost,0.5);
    assert.equal(p1.cost,p1.segments*0.5,'cost is segments times the stored unit cost');
    assert.equal(p1.balance,5000);
    assert.equal(p1.balanceOk,true);
    assert.equal(p1.lowBalance,false);
    assert.equal(p1.quiet,false,'an empty quiet window never blocks');
    assert.equal(p1.blocked,null);
    assert.equal(p1.month,'2026-03','the class source is not a dues list, so its duplicate-warning key is the current Dhaka month, never prose');
    assert.ok(p1.recipients.every(item=>!/\{\w+\}/.test(item.preview)),'no chip survives into a preview');
    assert.deepEqual([...new Set(p1.skipped.map(item=>item.reason))].sort(),['held','missing_phone','missing_value','opted_out'].sort(),'exactly the reasons this class deserves');
    for(const reason of p1.skipped.map(item=>item.reason))assert.ok(SMS_SKIP_REASONS.includes(reason),'every reason comes from the closed vocabulary');
    assert.ok(p1.skipped.every(item=>bothLabels(item.labelKey)),'each reason carries both labels, so the dialog can show the operator\'s language');
    assert.equal(p1.skipped.filter(item=>item.reason==='held').length,1,'a held student is excluded from a fee message');
    assert.ok(!p1.recipients.some(item=>item.phone==='01711000004')&&!p1.skipped.some(item=>item.phone==='01711000004'),'a removed student is neither messaged nor listed');
    assert.equal(p1.recipients.length,Math.min(3,p1.messages),'the preview shows at most the first three messages');
    assert.equal(previewOf(one).recipients[0].preview.includes('ডিকশন কোচিং'),true,'the message is the shipped Bangla template');
    assert.equal(one.body.institutePhone,'01711000000');
    assert.equal(await CenterSmsBatch.countDocuments(),0,'a preview writes no batch');
    assert.equal(await CenterSmsLog.countDocuments(),0,'and no log row');

    // ---- 2. One message per phone off, and the guardian / student / both choice.
    const ungrouped=previewOf(await call({mode:'preview',source:'class',classGroup:classId,templateKey:'due_reminder',target:'guardian',groupSiblings:false,requestId:randomUUID()}));
    assert.equal(ungrouped.messages,3,'without sibling grouping the two children are two messages');
    assert.match(ungrouped.recipients.find(item=>item.phone==='01711000002').preview,/৩০০০|১৫০০/,'and each quotes its own total');
    const toStudent=previewOf(await call({mode:'preview',source:'class',classGroup:classId,templateKey:'due_reminder',target:'student',groupSiblings:true,requestId:randomUUID()}));
    assert.deepEqual(toStudent.recipients.map(item=>item.phone),['01711000008'],'the student choice reaches the student who has a student phone');
    const toBoth=previewOf(await call({mode:'preview',source:'class',classGroup:classId,templateKey:'due_reminder',target:'both',groupSiblings:true,requestId:randomUUID()}));
    const bothPhones=toBoth.recipients.map(item=>item.phone);
    assert.ok(bothPhones.includes('01711000001')&&bothPhones.includes('01711000008'),'both reaches guardians and students');
    const notFee=previewOf(await call({mode:'preview',source:'class',classGroup:classId,templateKey:'visitor_thanks',target:'guardian',requestId:randomUUID()}));
    assert.ok(notFee.recipients.some(item=>item.phone==='01711000007'),'a held student does receive a message that is not about fees');

    // ---- 3. The due-list source is DUE only, and the receipt source carries its own values.
    const dues=previewOf(await call({mode:'preview',source:'dues',classGroup:classId,templateKey:'due_reminder',target:'guardian',requestId:randomUUID()}));
    assert.equal(dues.messages,2,'the overdue list messages the same two numbers the screen shows');
    assert.ok(!dues.recipients.some(item=>item.phone==='01711000009'),'a student with nothing owed is not on the due list');
    assert.ok(!dues.skipped.some(item=>item.reason==='missing_value'),'so no one is skipped for a missing amount either');
    assert.equal(dues.month,'2026-01','the DUE list keys its duplicate warning to the earliest overdue month (January of the three owed)');
    const receipt=previewOf(await call({mode:'preview',source:'receipt',templateKey:'payment_receipt',target:'guardian',requestId:randomUUID(),
      receipt:{student:idOf(paid),amount:1500,month:'2026-03',receiptNo:'SYNTH-R77'}}));
    assert.equal(receipt.messages,1);
    assert.match(receipt.recipients[0].preview,/১৫০০/,'the receipt amount is rendered in Bangla digits');
    assert.match(receipt.recipients[0].preview,/SYNTH-R77/,'with the receipt number');
    assert.match(receipt.recipients[0].preview,/মার্চ/,'and the month it was for');

    // ---- 4. Nothing broken is ever sent: an empty body and an unrendered chip are refused.
    const emptyBody=await call({mode:'send',source:'class',classGroup:classId,templateKey:'custom',text:'   ',target:'guardian',requestId:randomUUID()});
    assert.equal(emptyBody.status,409);
    assert.equal(emptyBody.body.blocked,'EMPTY_MESSAGE');
    // A notice with no subject: {subject} is a KNOWN chip, so it is never rendered as a hole. Every
    // recipient is reported incomplete instead, which leaves nothing to send — and the send is refused
    // with the reason, plus the preview that explains it. Only an UNKNOWN chip (a typo) blocks the
    // whole plan as UNRENDERED_VARIABLE, because that one affects every recipient identically.
    const noSubject=await call({mode:'send',source:'class',classGroup:classId,templateKey:'notice',target:'guardian',requestId:randomUUID()});
    assert.equal(noSubject.status,409);
    assert.equal(noSubject.body.blocked,'NO_RECIPIENTS','a notice with no subject is refused rather than sent with a hole in it');
    assert.equal(noSubject.body.preview.phones,0,'nobody is left to send it to');
    const incomplete=noSubject.body.preview.skipped.filter((item:{reason:string})=>item.reason==='missing_value');
    assert.ok(incomplete.length>=4,'and the operator is told why: every number that would have been used is reported incomplete, one row per student');
    assert.ok(incomplete.some((item:{phone:string})=>item.phone==='01711000007'),'even the held student, whom a notice does reach, is incomplete without a subject');
    assert.ok(noSubject.body.preview.skipped.every((item:{labelKey:string})=>bothLabels(item.labelKey)),'each reason stated in both languages');
    const noSubjectPreview=previewOf(await call({mode:'preview',source:'class',classGroup:classId,templateKey:'notice',target:'guardian',requestId:randomUUID()}));
    assert.equal(noSubjectPreview.phones,0,'step one previews no sendable numbers until the topic is supplied');
    assert.ok(noSubjectPreview.skipped.some((item:{reason:string})=>item.reason==='missing_value'),
      'the first step explains why rather than estimating the cost of a made-up topic');
    const withSubject=previewOf(await call({mode:'preview',source:'class',classGroup:classId,templateKey:'notice',subject:'বার্ষিক পরীক্ষার রুটিন',target:'guardian',requestId:randomUUID()}));
    assert.equal(withSubject.blocked,null,'the same notice with its subject is not blocked at all');
    assert.equal(withSubject.skipped.filter(item=>item.reason==='missing_value').length,0,'and nobody is incomplete any more');
    assert.ok(withSubject.recipients[0].preview.includes('বার্ষিক পরীক্ষার রুটিন'),'the subject the operator typed is in the message');
    const emptyPreview=previewOf(await call({mode:'preview',source:'class',classGroup:classId,templateKey:'custom',text:'',target:'guardian',requestId:randomUUID()}));
    assert.equal(emptyPreview.blocked,'EMPTY_MESSAGE','a preview reports the block instead of throwing');
    assert.equal(await CenterSmsBatch.countDocuments(),0,'nothing refused was stored');

    // ---- 5. Low balance is warned about, with the real numbers.
    const broke=previewOf(await call({mode:'preview',source:'class',classGroup:classId,templateKey:'due_reminder',target:'guardian',requestId:randomUUID()},{provider:fakeProvider(undefined,0).provider}));
    assert.equal(broke.balance,0);
    assert.equal(broke.lowBalance,true,'a cost above the balance raises the warning');
    const cheap=previewOf(await call({mode:'preview',source:'class',classGroup:classId,templateKey:'due_reminder',target:'guardian',requestId:randomUUID()},{provider:fakeProvider(undefined,1000).provider}));
    assert.equal(cheap.lowBalance,false);

    // ---- 6. Send: one requestId is one batch, so a double-click cannot send twice.
    const requestId=randomUUID();
    const sender=fakeProvider();
    const sent=await call({mode:'send',source:'dues',classGroup:classId,templateKey:'due_reminder',target:'guardian',groupSiblings:true,requestId},{provider:sender.provider});
    assert.equal(sent.status,200);
    assert.equal(sent.body.status,'done');
    assert.equal(sent.body.sent,2);
    assert.equal(sent.body.failed,0);
    assert.equal(sent.body.skipped,2,'the opted-out and the phoneless student are counted on the batch — the held one is not on the DUE list at all, because only active students are priced');
    const batchId=sent.body.batchId;
    assert.equal(await CenterSmsBatch.countDocuments(),1);
    const manualBatch=await CenterSmsBatch.findById(batchId).lean();
    assert.equal(String(manualBatch.createdBy),actorId,'a send from the dialog records the operator who approved it');
    assert.equal(manualBatch.trigger,'manual','and says a person asked for it, not a job');
    assert.equal(await CenterSmsLog.countDocuments({batch:batchId,status:'sent'}),3,'one durable row per (recipient, student): the merged sibling message stays traceable to both children');
    assert.equal(await CenterSmsLog.countDocuments({batch:batchId,status:'sent',phone:'01711000002'}),2,'so the one message the guardian got is recorded against each of her two children');
    assert.equal(await CenterSmsLog.countDocuments({batch:batchId,status:'skipped'}),0,'and no row for a skip that has no number at all: SmsLog.phone is required, so those are counted on the batch instead');
    const sentRow=await CenterSmsLog.findOne({batch:batchId,status:'sent'}).lean();
    // The stored row is the audit trail, so it is checked against its own message rather than against
    // a number written down by hand: Bangla cannot go as GSM-7, a full reminder is longer than one
    // 67-character segment, and the cost is those segments at the stored unit price.
    const measured=estimateSms(sentRow.message);
    assert.equal(measured.encoding,'Unicode','a Bangla reminder is sent as unicode, never as GSM-7');
    assert.equal(sentRow.segments,measured.segments,'and the row carries the segments its own message really needs');
    assert.ok(sentRow.segments>=2,'which for a reminder this long is more than one segment');
    assert.equal(sentRow.cost,sentRow.segments*0.5,'so its stored cost is those segments times the unit cost, not a guess from today’s settings');
    assert.equal(sentRow.templateKey,'due_reminder');
    assert.equal(sentRow.month,'2026-01');
    assert.equal(sender.itemCount(),2,'the provider was asked for exactly the two messages');

    const again=await call({mode:'send',source:'dues',classGroup:classId,templateKey:'due_reminder',target:'guardian',groupSiblings:true,requestId},{provider:sender.provider});
    assert.equal(again.body.status,'existing','the same request answered from the first batch');
    assert.equal(again.body.batchId,batchId);
    assert.equal(await CenterSmsBatch.countDocuments(),1,'no second batch');
    assert.equal(await CenterSmsLog.countDocuments({batch:batchId,status:'sent'}),3,'and no second row for anyone');
    assert.equal(sender.itemCount(),2,'the provider was not called again');

    // A different request is a different send, and it is stopped by the 24-hour duplicate rule.
    const warned=previewOf(await call({mode:'preview',source:'dues',classGroup:classId,templateKey:'due_reminder',target:'guardian',requestId:randomUUID()}));
    assert.equal(warned.duplicates.length,3,'all three students behind those two numbers were already messaged');
    assert.ok(warned.duplicates.every(item=>item.name),'and the dialog can name them');
    const skipper=fakeProvider();
    const skippedSend=await call({mode:'send',source:'dues',classGroup:classId,templateKey:'due_reminder',target:'guardian',requestId:randomUUID(),skipDuplicates:true},{provider:skipper.provider});
    assert.equal(skippedSend.body.sent,0,'"skip those" sends nothing to a student already messaged today');
    assert.equal(skipper.itemCount(),0);
    assert.equal(await CenterSmsLog.countDocuments({status:'skipped',reason:'duplicate'}),3,'one skipped row per student, including both siblings');

    // ---- 7. Retry re-sends only the failed rows, and refuses when there is nothing to retry.
    await CenterSmsLog.updateOne({batch:batchId,phone:'01711000002'},{status:'failed',providerCode:'1005'});
    await CenterSmsBatch.updateOne({_id:batchId},{status:'partial',failedCount:1,sentCount:1});
    const retrier=fakeProvider();
    const retried=await call({mode:'retry',batchId},{provider:retrier.provider});
    assert.equal(retried.status,200);
    assert.equal(retried.body.retried,1);
    assert.equal(retried.body.sent,1);
    assert.equal(retried.body.failed,0);
    assert.equal(retrier.itemCount(),1,'only the failed message was sent again');
    assert.equal(await CenterSmsLog.countDocuments({batch:batchId,status:'sent'}),3,'the retried row is back to sent and its sibling row was never touched');
    assert.equal(await CenterSmsLog.countDocuments({batch:batchId,status:'failed'}),0);
    const nothing=await call({mode:'retry',batchId});
    assert.equal(nothing.status,409);
    assert.equal(nothing.body.blocked,'NOTHING_TO_RETRY','a batch with no failures is not sent again by accident');

    // ---- 8. Quiet hours queue the batch; the flush job sends it when the window closes.
    await CenterSettings.updateOne({key:'main'},{$set:{quietStart:dhakaClock(now,-60),quietEnd:dhakaClock(now,60)}});
    const queuer=fakeProvider();
    const queued=await call({mode:'send',source:'class',classGroup:classId,templateKey:'visitor_thanks',target:'guardian',requestId:randomUUID()},{provider:queuer.provider});
    assert.equal(queued.body.status,'queued','inside quiet hours nothing is sent');
    assert.equal(queuer.itemCount(),0);
    const queuedBatch=await CenterSmsBatch.findById(queued.body.batchId).lean();
    assert.equal(queuedBatch.quiet,true);
    assert.ok(queuedBatch.scheduledFor.getTime()>now.getTime(),'and it is scheduled for after the window');
    const waiting=await CenterSmsLog.countDocuments({batch:queued.body.batchId,status:'queued'});
    assert.ok(waiting>=queued.body.recipientCount,'every message waits as at least one log row');
    assert.equal(await CenterSmsLog.countDocuments({batch:queued.body.batchId,status:'queued',phone:'01711000002'}),2,'and a merged sibling message waits once per child, so the flush still knows who it is for');
    const forced=await call({mode:'send',source:'class',classGroup:classId,templateKey:'visitor_thanks',target:'guardian',force:true,requestId:randomUUID()},{provider:queuer.provider});
    assert.equal(forced.body.status,'done','"send anyway" is the operator\'s override');
    const flushed=await flushQueuedSms(new Date(now.getTime()+3*3600*1000),queuer.provider);
    assert.equal(flushed.batches,1,'the queued batch was flushed once its time came');
    assert.equal((await CenterSmsBatch.findById(queued.body.batchId).lean()).status,'done');
    await CenterSettings.updateOne({key:'main'},{$set:{quietStart:'00:00',quietEnd:'00:00'}});

    // ---- 9. The three auto-send toggles: OFF by default, idempotent when switched on.
    const batchesBefore=await CenterSmsBatch.countDocuments();
    const receiptOff=await autoSendReceipt({student:idOf(paid),amount:1200,month:{year:2026,month:3},receiptNo:'SYNTH-AUTO'},{now});
    assert.equal(receiptOff.attempted,false,'autoReceipt ships OFF and sends nothing');
    assert.equal(await CenterSmsBatch.countDocuments(),batchesBefore);
    await CenterSettings.updateOne({key:'main'},{$set:{autoReceipt:true}});
    const receiptOn=await autoSendReceipt({student:idOf(paid),amount:1200,month:{year:2026,month:3},receiptNo:'SYNTH-AUTO'},{now});
    assert.equal(receiptOn.attempted,false,'persisted ON is paused until preview confirmation');
    const confirmedReceipt=await autoSendReceipt({student:idOf(paid),amount:1200,month:{year:2026,month:3},receiptNo:'SYNTH-AUTO'},{now,ignoreToggle:true});
    assert.equal(confirmedReceipt.attempted,true);
    assert.ok(confirmedReceipt.batchId);
    // An automatic send is not a person, so it has no createdBy — and the schema must not require one,
    // or every automatic message would fail validation and be swallowed by the caller's try/catch. The
    // trigger is the audit trail in its place.
    const receiptBatch=await CenterSmsBatch.findById(confirmedReceipt.batchId).lean();
    assert.equal(receiptBatch.trigger,'auto_receipt','the batch says what created it');
    assert.equal(receiptBatch.createdBy,undefined,'and that no human did');
    const receiptRow=await CenterSmsLog.findOne({batch:confirmedReceipt.batchId,status:'sent'}).lean();
    assert.match(receiptRow.message,/১২০০/,'the automatic receipt quotes the amount');
    assert.match(receiptRow.message,/SYNTH-AUTO/,'and the receipt number');
    const receiptTwice=await autoSendReceipt({student:idOf(paid),amount:1200,month:{year:2026,month:3},receiptNo:'SYNTH-AUTO'},{now,ignoreToggle:true});
    assert.equal(receiptTwice.batchId,confirmedReceipt.batchId,'the same receipt can never produce a second message');
    assert.equal(await CenterSmsLog.countDocuments({batch:confirmedReceipt.batchId,status:'sent'}),1);

    const dueOff=await runAutoDue({now});
    assert.equal(dueOff.ran,false,'autoDue ships OFF');
    await CenterSettings.updateOne({key:'main'},{$set:{autoDue:true,autoDueDay:10}});
    const wrongDay=await runAutoDue({now});
    assert.equal(wrongDay.ran,false,'and it only runs on the day the operator chose, never to catch up');
    assert.equal(wrongDay.day,20);
    await CenterSettings.updateOne({key:'main'},{$set:{autoDueDay:20}});
    const guarded=await runAutoDue({now,ignoreToggle:true});
    assert.equal(guarded.ran,true,'on the day the operator chose, the job runs');
    assert.equal(guarded.classes,1,'one batch for the one class with overdue students');
    assert.equal(guarded.sent,0,'but phase 6 already sent this reminder by hand, so the job messages nobody twice in a day');
    assert.equal(guarded.skipped,4,'the two students who cannot be messaged plus the two numbers already reached today');
    // Two days later, with no reminder inside the last 24 hours, the same job really does send.
    await CenterSmsLog.deleteMany({templateKey:'due_reminder'});
    const later=new Date('2026-03-22T10:00:00+06:00');
    await CenterSettings.updateOne({key:'main'},{$set:{autoDueDay:22}});
    const dueOn=await runAutoDue({now:later,ignoreToggle:true});
    assert.equal(dueOn.ran,true);
    assert.equal(dueOn.classes,1);
    assert.equal(dueOn.sent,2,'the overdue reminders went out: one message per phone, siblings merged');
    assert.equal((await CenterSmsBatch.findOne({trigger:'auto_due'}).lean()).createdBy,undefined,'the job’s own batch is stored with no creator and its trigger as the record');
    const afterAutoDue=await CenterSmsBatch.countDocuments();
    const dueTwice=await runAutoDue({now:later,ignoreToggle:true});
    assert.equal(dueTwice.ran,true);
    assert.equal(await CenterSmsBatch.countDocuments(),afterAutoDue,'re-running the job on the same day sends nothing new');


    /* A result message is per child, so it needs a published exam with rows in it: `autoSendClassResults`
       reads what publishing wrote and attaches {exam}/{marks}/{total}/{rank} to the candidate they belong
       to. Seeded here rather than at the top so the fee phases above keep counting the class they were
       written for. One child is absent on purpose — the point of the refusal is that no family is texted a
       total of ০ about a child who never sat, and the skip is counted on the batch instead. */
    const absentee=await make(6,{guardianPhone:'01711000006'});
    const resultExam=await CenterExam.create({
      name:{bn:'মাসিক পরীক্ষা'},type:'monthly',date:'2026-03-15',status:'published',classGroups:[group._id],
      subjects:[{name:{bn:'বাংলা'},fullMarks:100,passMarks:33},{name:{bn:'গণিত'},fullMarks:50,passMarks:25}],
      gradeBands:[{min:80,label:'A+',point:5},{min:70,label:'A',point:4},{min:60,label:'A-',point:3.5},{min:50,label:'B',point:3.25},{min:40,label:'C',point:2},{min:33,label:'D',point:1},{min:0,label:'F',point:0}],
    });
    const resultRow=(student,bangla,math,total,position)=>({
      exam:resultExam._id,student,classGroup:group._id,
      marks:[{subject:resultExam.subjects[0]._id,obtained:bangla,absent:false},{subject:resultExam.subjects[1]._id,obtained:math,absent:false}],
      total,fullTotal:150,percentage:Math.round((total/150)*100),grade:'A+',point:5,position,recordedBy:actor._id,
    });
    await CenterExamResult.insertMany([
      resultRow(paid._id,90,45,135,1),
      resultRow(siblingA._id,80,40,120,2),
      resultRow(siblingB._id,60,20,80,3),
      resultRow(held._id,70,30,100,4),
      resultRow(paidUp._id,50,25,75,5),
      // Absent: both subjects absent, no position — publishing writes exactly this shape.
      // Absent: both subjects absent and the grade the engine writes for that, which is how every reader
      // of a stored result recognises it — there is no absent flag on the row itself.
      {exam:resultExam._id,student:absentee._id,classGroup:group._id,grade:'ABSENT',total:0,fullTotal:150,percentage:0,point:0,recordedBy:actor._id,
       marks:[{subject:resultExam.subjects[0]._id,obtained:null,absent:true},{subject:resultExam.subjects[1]._id,obtained:null,absent:true}]},
    ]);

    // A publish quote is read-only for a draft, and never permits delivery while unpublished.
    await CenterExam.updateOne({_id:resultExam._id},{$set:{status:'draft'}});
    const prePublish={mode:'preview',source:'examResults',exam:idOf(resultExam),classGroup:classId,
      templateKey:'exam_result',target:'guardian',requestId:randomUUID()};
    const quoteProvider=fakeProvider();
    const quoteOptions={now,provider:quoteProvider.provider,role:'admin',allowDraftResultPreview:true,
      smsOnlyResult:true,fullResultPreview:true};
    const draftQuote=await runSmsDialog(prePublish,actorId,quoteOptions);
    assert.equal(draftQuote.status,200);
    assert.equal(draftQuote.body.preview.recipients.length,5,'all five guardians and their messages can be reviewed before publication');
    assert.equal(draftQuote.body.preview.cost,draftQuote.body.preview.segments*0.5);
    assert.equal(draftQuote.body.preview.pushCount,0,'paid-SMS selection does not silently substitute push');
    assert.equal(await CenterSmsBatch.countDocuments(),afterAutoDue,'draft quote creates no paid batch');
    assert.equal((await runSmsDialog({...prePublish,mode:'approve',approval:draftQuote.body.approval},actorId,quoteOptions)).status,200,
      'approval re-checks the draft and writes nothing');
    assert.equal((await runSmsDialog({...prePublish,mode:'send',approval:draftQuote.body.approval},actorId,quoteOptions)).status,400,
      'even a signed draft quote cannot send before publication');
    assert.equal(quoteProvider.itemCount(),0);
    await CenterExam.updateOne({_id:resultExam._id},{$set:{status:'published'}});
    assert.equal((await runSmsDialog({...prePublish,mode:'send',approval:draftQuote.body.approval},actorId,
      {now,provider:quoteProvider.provider,role:'admin',smsOnlyResult:true})).body.blocked,'PREVIEW_CHANGED',
      'the signed quote is refused if published rankings differ from the draft calculation');
    assert.equal(quoteProvider.itemCount(),0);
    assert.equal(await CenterSmsBatch.countDocuments(),afterAutoDue,'a changed quote incurs no charge');

    const resultOff=await autoSendClassResults({exam:idOf(resultExam),classGroup:classId},{now});
    assert.equal(resultOff.attempted,false,'autoResult ships OFF');
    await CenterSettings.updateOne({key:'main'},{$set:{autoResult:true}});
    const resultOn=await autoSendClassResults({exam:idOf(resultExam),classGroup:classId},{now});
    assert.equal(resultOn.attempted,false,'persisted ON is paused until preview confirmation');
    const confirmedResult=await autoSendClassResults({exam:idOf(resultExam),classGroup:classId},{now,ignoreToggle:true});
    assert.equal(confirmedResult.attempted,true);
    assert.ok(confirmedResult.batchId);
    assert.equal((await CenterSmsBatch.findById(confirmedResult.batchId).lean()).trigger,'auto_result','and a published result says so too');
    assert.equal((await CenterSmsBatch.findById(confirmedResult.batchId).lean()).purpose,'exam_result');
    const resultRows=await CenterSmsLog.countDocuments({batch:confirmedResult.batchId,status:'sent'});
    assert.equal(resultRows,5,'a result message is not about fees, so held and paid-up students get it too');
    assert.equal(await CenterSmsLog.countDocuments({batch:confirmedResult.batchId,status:'sent',phone:'01711000002'}),2,'and two siblings on one number get one each, because their marks are not the same sentence');
    assert.equal(await CenterSmsLog.countDocuments({batch:confirmedResult.batchId,phone:'01711000005'}),0,'but an opted-out number is never used');
    assert.equal(await CenterSmsLog.countDocuments({phone:'01711000004'}),0,'and a removed student is never contacted by any path');

    // The absent child is counted, never messaged — and the reason is the one the operator reads.
    const absenteeRow=await CenterSmsLog.findOne({batch:confirmedResult.batchId,student:absentee._id}).lean();
    assert.ok(absenteeRow,'the child with nothing to report is on the batch as a skip');
    assert.equal(absenteeRow.status,'skipped');
    assert.equal(absenteeRow.reason,'missing_value','so the family is not told their child scored ০');
    assert.equal(await CenterSmsLog.countDocuments({batch:confirmedResult.batchId,status:'sent',student:absentee._id}),0);

    // The sentence each family reads. Quoted whole, because it is the one message here that cannot be re-sent.
    const messageOf=async student=>(await CenterSmsLog.findOne({batch:confirmedResult.batchId,status:'sent',student}).lean()).message;
    assert.equal(await messageOf(paid._id),'ডিকশন কোচিং: শিক্ষার্থী 1 এর মাসিক পরীক্ষা (তারিখ: ১৫ মার্চ ২০২৬) ফলাফল: বাংলা ৯০/১০০, গণিত ৪৫/৫০। মোট ১৩৫/১৫০, অবস্থান ১।','the top of the class is quoted with their own marks, total and position, in Bangla digits');
    assert.equal(await messageOf(siblingB._id),'ডিকশন কোচিং: শিক্ষার্থী 3 এর মাসিক পরীক্ষা (তারিখ: ১৫ মার্চ ২০২৬) ফলাফল: বাংলা ৬০/১০০, গণিত ২০/৫০। মোট ৮০/১৫০, অবস্থান ৩।','and a sibling sharing that number is quoted with theirs, not the other child’s');
    assert.match(await messageOf(held._id),/অবস্থান ৪/,'a held family still learns where their child stood');
    for(const row of await CenterSmsLog.find({batch:confirmedResult.batchId,status:'sent'}).lean()){
      assert.equal(/\{\w+\}/.test(row.message),false,'no chip survives into a result message');
      assert.equal(/টাকা|বেতন|বকেয়া|রশিদ/.test(row.message),false,'and a result says nothing about money');
    }

    // ---- 10. Requests are validated before anything is read.
    for(const [label,input] of [
      ['an unknown source',{mode:'preview',source:'everyone',templateKey:'notice',requestId:randomUUID()}],
      ['a non-UUID requestId',{mode:'preview',source:'class',classGroup:classId,templateKey:'notice',requestId:'not-a-uuid'}],
      ['an unknown template',{mode:'preview',source:'class',classGroup:classId,templateKey:'party_invite',requestId:randomUUID()}],
      ['an unknown audience',{mode:'preview',source:'class',classGroup:classId,templateKey:'notice',target:'everyone',requestId:randomUUID()}],
      ['a malformed class',{mode:'preview',source:'dues',classGroup:'nope',templateKey:'due_reminder',requestId:randomUUID()}],
      ['a selection with no valid id',{mode:'preview',source:'students',ids:['nope'],templateKey:'notice',requestId:randomUUID()}],
      ['a receipt with no month',{mode:'preview',source:'receipt',templateKey:'payment_receipt',requestId:randomUUID(),receipt:{student:idOf(paid),amount:10,month:'March',receiptNo:'X'}}],
      ['a retry of a malformed batch',{mode:'retry',batchId:'nope'}],
    ]){
      const outcome=await call(input);
      assert.equal(outcome.status,400,`${label} is refused`);
      assert.equal(outcome.body.ok,false);
    }
    assert.equal(await CenterSmsBatch.countDocuments(),afterAutoDue+1,'only the automatic result batch was added since; every refused request in this phase stored nothing');

    // A one-send edit stays a named exam result: the server re-renders chips for EACH student,
    // keeps the purpose and duplicate key, and still refuses a forged custom/non-admin request.
    const examRequest={source:'examResults',exam:idOf(resultExam),classGroup:classId,templateKey:'exam_result',target:'guardian',requestId:randomUUID()};
    const editedBody='বিশেষ ফলাফল: {student_name} · {exam} · {marks} · মোট {total} · স্থান {rank}';
    const invalidExam=await call({mode:'preview',...examRequest,templateKey:'custom',text:editedBody,editedTemplate:true},{role:'admin'});
    assert.equal(invalidExam.status,400,'the exam source cannot be switched to a generic custom send');
    assert.equal((await call({mode:'preview',...examRequest,text:editedBody},{role:'admin'})).status,400,'an edit requires the explicit exam-template edit marker');
    assert.equal((await call({mode:'preview',...examRequest,text:editedBody,editedTemplate:true},{role:'staff'})).status,400,'staff cannot use an edited result to bypass the admin guard');
    const emptyEdit=await call({mode:'preview',...examRequest,text:'',editedTemplate:true},{role:'admin'});
    assert.equal(emptyEdit.body.preview?.blocked,'EMPTY_MESSAGE','deleting the entire body does not revert to the saved template');
    const editedPreview=await call({mode:'preview',...examRequest,text:editedBody,editedTemplate:true},{role:'admin'});
    assert.equal(editedPreview.status,200);
    assert.equal(editedPreview.body.preview?.body,editedBody);
    assert.match(editedPreview.body.preview?.recipients.find(row=>row.studentName==='শিক্ষার্থী 1')?.preview||'',/বাংলা ৯০\/১০০, গণিত ৪৫\/৫০/);
    assert.match(editedPreview.body.preview?.recipients.find(row=>row.studentName==='শিক্ষার্থী 3')?.preview||'',/বাংলা ৬০\/১০০, গণিত ২০\/৫০/);
    const editProvider=fakeProvider();
    const editedSend=await call({mode:'send',...examRequest,text:editedBody,editedTemplate:true},{role:'admin',provider:editProvider.provider});
    assert.equal(editedSend.status,200,'a reviewed edit can be sent');
    const editedBatch=await CenterSmsBatch.findById(editedSend.body.batchId).lean();
    assert.equal(editedBatch.purpose,'exam_result');
    assert.equal(editedBatch.templateKey,'exam_result','history and duplicate warnings retain the result identity');
    assert.ok(editProvider.itemCount()>0,'the edited messages really reached the provider');


    // ---- Entered numbers: opt-out protection, consent, operator template, durable phone-only audit.
    await CenterSmsTemplate.create({key:'operator_local_notice',name:'Exam day reminder',body:{bn:'পরীক্ষার খবর: {subject}'},variables:['subject'],active:true});
    const f=fakeProvider();
    const manual={source:'numbers',numbers:['01711000001','01711000001','01711000005','01711000004','01811000021'],
      templateKey:'operator_local_notice',subject:'সোমবার',target:'guardian',consent:true,requestId:randomUUID()};
    const invoke=async(override,role='admin')=>{
      const input={...manual,...override},opts={now,provider:f.provider,role};
      const approval=input.mode==='send'?
        (await runSmsDialog({...input,mode:'preview'},actorId,opts)).body.approval:undefined;
      return runSmsDialog({...input,approval},actorId,opts);
    };
    assert.equal((await invoke({consent:false})).status,400,'no entered-number send without an explicit consent attestation');
    assert.equal((await invoke({numbers:['not-a-phone']})).status,400,'invalid input is refused as a whole, not silently cleaned');
    assert.equal((await invoke({numbers:new Array(1001).fill('01711000001')})).status,400,'large sends are bounded before any lookup');
    assert.equal((await invoke({},'staff')).status,403,'staff cannot use the entered-number source');
    assert.equal(f.itemCount(),0,'validation and preview never spend credit');
    const emptyTopic=await invoke({mode:'preview',subject:''});
    assert.equal(emptyTopic.status,200,'the manual-number preview can explain a missing topic before step two');
    assert.equal(emptyTopic.body.preview.phones,0,'a missing {subject} is not counted as a sendable message');
    assert.ok(emptyTopic.body.preview.skipped.some((item:{reason:string})=>item.reason==='missing_value'),
      'the preview identifies incomplete messages rather than borrowing a placeholder subject');
    assert.equal((await invoke({mode:'send',subject:'',requestId:randomUUID()})).status,400,
      'an entered-number send still refuses a missing topic');
    const checked=await invoke({mode:'preview'});
    assert.equal(checked.body.preview.phones,2,'repeated numbers merge, and opted-out/removed numbers are excluded');
    assert.equal(checked.body.preview.skippedCount,2,'excluded numbers are visible in the plan');
    assert.equal(checked.body.preview.cost>0,true);
    const sentManual=await invoke({mode:'send'});
    assert.equal(sentManual.status,200);
    assert.equal(f.itemCount(),2);
    assert.equal((await CenterSmsBatch.findById(sentManual.body.batchId).lean()).topic,'সোমবার');
    const logManual=await CenterSmsLog.find({batch:sentManual.body.batchId}).lean();
    assert.deepEqual(logManual.filter(row=>row.status==='sent').map(row=>row.phone).sort(),['01711000001','01811000021']);
    assert.ok(logManual.filter(row=>row.status==='sent').every(row=>!row.student&&!row.lead),'typed phones never masquerade as student or visitor references');
    assert.equal((await invoke({mode:'send'})).body.batchId,sentManual.body.batchId,'retries with the same UUID do not resubmit');
    assert.equal(f.itemCount(),2);

    // A complete free-text message to entered numbers does not need a duplicate Topic field.
    // The first line names the batch in history, while {subject} still requires an explicit value.
    const ownText='ডিকশন কোচিং: পরীক্ষার ফলাফল\nমোট নম্বর ৪২/৬০';
    const own={mode:'preview',templateKey:'custom',text:ownText,subject:'',numbers:['01711000001'],requestId:randomUUID()};
    const ownPreview=await invoke(own);
    assert.equal(ownPreview.status,200,'manual custom text can be previewed without an extra topic');
    assert.equal(ownPreview.body.preview.phones,1);
    assert.equal(ownPreview.body.preview.recipients[0].preview,ownText);
    const ownSent=await invoke({...own,mode:'send'});
    assert.equal(ownSent.status,200,'the same free-text message can be sent');
    assert.equal((await CenterSmsBatch.findById(ownSent.body.batchId).lean()).topic,'ডিকশন কোচিং: পরীক্ষার ফলাফল',
      'the batch retains a useful topic from the first line');
    assert.equal((await invoke({...own,requestId:randomUUID(),text:'ডিকশন কোচিং: {subject}',mode:'send'})).status,400,
      'a free-text {subject} chip still requires a typed subject');
    const noChip=await invoke({...own,requestId:randomUUID(),templateKey:'visitor_thanks',text:'',mode:'preview'});
    assert.equal(noChip.status,200,'a stored template without {subject} needs no separate topic either');
    assert.equal(noChip.body.preview.phones,1);

    // ---- 11. Deterministic keys, and no credential anywhere.
    assert.match(autoRequestId('a','b'),/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,'an automatic requestId satisfies the batch schema');
    assert.equal(autoRequestId('receipt','x','1'),autoRequestId('receipt','x','1'),'and is stable, which is what makes an auto-send idempotent');
    assert.notEqual(autoRequestId('receipt','x','1'),autoRequestId('receipt','x','2'));
    /* The owner's morning summary: OFF by default, refuses to run without a number, sends one plain
       one-unit message through the normal pipeline, and never a second copy on the same Dhaka day. */
    const summaryFake=fakeProvider();
    assert.deepEqual(await runMorningSummary({now:later,provider:summaryFake.provider}),{ran:false,reason:'off'},'the morning summary ships OFF');
    await CenterSettings.updateOne({key:'main'},{$set:{morningSummary:true,ownerPhone:''}});
    assert.deepEqual(await runMorningSummary({now:later,provider:summaryFake.provider}),{ran:false,reason:'no_phone'});
    await CenterSettings.updateOne({key:'main'},{$set:{ownerPhone:'01711000999',quietStart:'00:00',quietEnd:'00:00'}});
    const summary=await runMorningSummary({now:later,provider:summaryFake.provider});
    assert.equal(summary.ran,true);
    assert.equal(summary.segments,1,'one SMS unit');
    assert.equal(summaryFake.itemCount(),1,'exactly one message to the owner');
    assert.match(summaryFake.calls[0].items[0].message,/^Diction 2026-03-22: /);
    assert.equal((await CenterSmsBatch.findOne({requestId:autoRequestId('morning-summary','2026-03-22')}).lean()).trigger,'scheduled');
    assert.deepEqual(await runMorningSummary({now:later,provider:summaryFake.provider}),{ran:false,reason:'already_sent'});
    assert.equal(summaryFake.itemCount(),1,'a second run the same day sends nothing');
    await CenterSettings.updateOne({key:'main'},{$set:{morningSummary:false}});

    const everything=bodies.join('\n');
    for(const needle of [API_KEY,SENDER_ID,'BULKSMSBD','api_key','apiKey']){
      assert.ok(!everything.includes(needle),`no response mentions ${needle}`);
    }
    for(const row of await CenterSmsLog.find({}).lean()){
      assert.ok(!JSON.stringify(row).includes(API_KEY),'no stored row carries the key');
    }

    console.log('SMS dialog contract: one guarded endpoint for preview, send and retry — a preview is read-only and reports recipients, skipped numbers with a reason from the closed vocabulary, the first three messages, segments and cost against the balance plus a low-balance warning; sibling grouping, guardian/student/both and the DUE-only list change exactly who is counted; an empty body or an unrendered chip is refused instead of sent; one requestId is one batch so a double-click sends nothing twice; "skip those" drops students messaged within 24 hours; retry re-sends only failed rows and refuses when there are none; quiet hours queue and the flush job sends; the three auto-send toggles are OFF by default, idempotent when on, and stored with their trigger and no creator because a job is not a person; malformed requests are refused before anything is read; and no credential appears in a response or a stored row.');
  }finally{
    await mongoose.disconnect();
    await mongo.stop();
  }
}

run().then(()=>process.exit(0)).catch(error=>{console.error(error);process.exit(1)});
