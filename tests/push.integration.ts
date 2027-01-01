/**
 * Roadmap #1 · free web push against a real MongoDB, with the push service stubbed (no network):
 * an absence reaches only the parents whose number is the child's, in each browser's language;
 * a browser the push service calls gone is switched off; nothing is sent while VAPID keys are unset.
 */
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import webpush from 'web-push';
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import {preflight,testDbName} from './helpers/env-preflight';
import {CenterClassGroup,CenterExam,CenterStudent} from '../src/models/CenterRecords';
import {CenterAttendance} from '../src/models/CenterAttendance';
import {PushLedger} from '../src/models/PushLedger';
import {runWeeklySummary} from '../src/lib/push/weekly';
import {lastCompletedWeek,weeklyReportPath,weekDay} from '../src/lib/portal/completed-week';
import {runBirthdays} from '../src/lib/push/birthday';
import {runDuePush} from '../src/lib/push/dues';
import {dhakaDay} from '../src/lib/admin/today';
import {randomUUID} from 'node:crypto';
import {DEFAULT_GRADING_RANGES,rangesToBands} from '../src/lib/exams/vocab';
import {PushSubscription} from '../src/models/PushSubscription';
import {User} from '../src/models/User';
import {databaseName} from '../src/lib/center/data-mode';
import {notifyAbsences} from '../src/lib/attendance/notify';
import {pushToUsers} from '../src/lib/push/send';
import {watchAction} from '../src/lib/admin/watch';
import {runExamReminders,runFeeReceived,runHomeworkReminders,runStaffMorning} from '../src/lib/push/morning';
import {notifyHomework,notifyMeeting,notifyNotice} from '../src/lib/push/portal';
import {notifyOffice} from '../src/lib/push/office';
import {recordJob} from '../src/lib/admin/job-runs';
import {JobRun} from '../src/models/JobRun';
import {CenterHomework} from '../src/models/CenterHomework';
import {CenterCashBatch,CenterPayment} from '../src/models/CenterRecords';
import {PortalNotice} from '../src/models/PortalNotice';
import {Student} from '../src/models/Academic';
import {WorkTask} from '../src/models/WorkTask';
import {NextResponse} from 'next/server';

const sent:{endpoint:string;payload:{title:string;body:string;url:string}}[]=[];
(webpush as unknown as {sendNotification:unknown}).sendNotification=async(sub:{endpoint:string},payload:string)=>{
  if(sub.endpoint.endsWith('/gone'))throw Object.assign(new Error('gone'),{statusCode:410});
  sent.push({endpoint:sub.endpoint,payload:JSON.parse(payload)});return {statusCode:201};
};
(webpush as unknown as {setVapidDetails:unknown}).setVapidDetails=()=>{};

async function run(){
  await preflight({mongo:true,test:'tests/push.integration.ts — needs a MongoDB (or TEST_MONGO_URI from npm run test-mode)'});
  const shared=process.env.TEST_MONGO_URI||null;
  const mongo=shared?{getUri:()=>shared,stop:async()=>{}}:await MongoMemoryReplSet.create({replSet:{count:1}});
  await mongoose.connect(mongo.getUri(),{dbName:testDbName()});
  Object.assign((globalThis as unknown as {mongooseCache:object}).mongooseCache,{conn:mongoose,promise:Promise.resolve(mongoose),dbName:databaseName()});
  if(shared){for(const c of await mongoose.connection.db!.listCollections().toArray()){await mongoose.connection.db!.collection(c.name).deleteMany({}).catch(()=>{})}}
  const keys={p256dh:'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',auth:'tBHItJI5svbpez7KI4CCXg'};
  try{
    await PushSubscription.init();await PushLedger.init();
    const group=await CenterClassGroup.create({name:{bn:'পুশ নবম',en:'Push Nine'},academicYear:2026,active:true});
    const base={guardianName:'অভিভাবক',admissionDate:'2026-01-01',startMonth:{year:2026,month:1},feeHistory:[{effectiveFrom:{year:2026,month:1},amount:1000}],classGroup:group._id};
    const child=await CenterStudent.create({...base,studentId:'P-1',name:{bn:'পুশ ছাত্র',en:'Push Kid'},roll:'1',guardianPhone:'01711000201',altPhone:'01811000202'});
    const mum=await User.create({name:'Mum',email:'push-mum@example.test',phone:'01711000201',passwordHash:'x',role:'parent',active:true});
    const dad=await User.create({name:'Dad',email:'push-dad@example.test',phone:'+8801811000202',passwordHash:'x',role:'parent',active:true});
    const stranger=await User.create({name:'Other parent',email:'push-other@example.test',phone:'01911000299',passwordHash:'x',role:'parent',active:true});
    await PushSubscription.create([
      {user:mum._id,endpoint:'https://push.example.test/mum',keys,locale:'bn'},
      {user:dad._id,endpoint:'https://push.example.test/dad',keys,locale:'en'},
      {user:dad._id,endpoint:'https://push.example.test/gone',keys,locale:'en'},
      {user:dad._id,endpoint:'https://push.example.test/old',keys,locale:'en',active:false},
      {user:stranger._id,endpoint:'https://push.example.test/other',keys},
    ]);

    // 1. Off without keys: nothing sent, nothing thrown.
    for(const k of ['NEXT_PUBLIC_VAPID_PUBLIC_KEY','VAPID_PRIVATE_KEY','VAPID_SUBJECT'])delete process.env[k];
    await notifyAbsences([String(child._id)],String(group._id));
    assert.equal(sent.length,0,'no keys, no push');
    assert.deepEqual(await pushToUsers([String(mum._id)],()=>({title:'x',body:'y',url:'/'})),{sent:0,failed:0});

    // 2. With keys: both parents' live browsers, each in its own language; nobody else.
    Object.assign(process.env,{NEXT_PUBLIC_VAPID_PUBLIC_KEY:'test-public',VAPID_PRIVATE_KEY:'test-private',VAPID_SUBJECT:'mailto:office@example.test'});
    await notifyAbsences([String(child._id)],String(group._id));
    assert.deepEqual(sent.map(s=>s.endpoint).sort(),['https://push.example.test/dad','https://push.example.test/mum'],'the two parents only: not a stranger, not a switched-off browser');
    const bn=sent.find(s=>s.endpoint.endsWith('/mum'))!.payload, en=sent.find(s=>s.endpoint.endsWith('/dad'))!.payload;
    assert.equal(bn.title,'পুশ ছাত্র আজ অনুপস্থিত');assert.match(bn.body,/পুশ নবম/);assert.equal(bn.url,'/bn/parent');
    assert.equal(en.title,'Push Kid is absent today');assert.match(en.body,/Push Nine/);assert.equal(en.url,'/en/parent');

    // 3. A browser the push service calls gone is switched off, not deleted; a delivered one is stamped.
    const gone=await PushSubscription.findOne({endpoint:'https://push.example.test/gone'}).lean();
    assert.equal(gone!.active,false,'gone browser switched off');
    assert.ok((await PushSubscription.findOne({endpoint:'https://push.example.test/mum'}).lean())!.lastSentAt,'delivered browser stamped');
    assert.equal(await PushSubscription.countDocuments(),5,'no subscription row deleted');

    // 4. A tap can only open a page on this site.
    sent.length=0;
    await pushToUsers([String(mum._id)],()=>({title:'x',body:'y',url:'https://evil.example/'}));
    assert.equal(sent[0].payload.url,'/','an outside address becomes the home page');
    // 5. Weekly summary (roadmap #19): once per person per week, the child's real week, nothing on other days.
    sent.length=0;
    const now=new Date();const today=dhakaDay(now);const completed=lastCompletedWeek(now);const yesterday=weekDay(completed.end,-1);
    await CenterAttendance.create([{classGroup:group._id,day:completed.end,marks:[{student:child._id,status:'present'}],recordedBy:mum._id},
      {classGroup:group._id,day:yesterday,marks:[{student:child._id,status:'absent'}],recordedBy:mum._id}]);
    await CenterExam.create({requestId:randomUUID(),createdBy:mum._id,name:{bn:'সাপ্তাহিক'},date:dhakaDay(new Date(now.getTime()+3*86400000)),type:'monthly',status:'draft',
      classGroups:[group._id],examShift:'',subjects:[{name:{bn:'বাংলা'},fullMarks:100,passMarks:33}],gradeBands:rangesToBands(DEFAULT_GRADING_RANGES)});
    const notFriday=new Date('2026-12-16T01:05:00Z');
    assert.deepEqual(await runWeeklySummary({now:notFriday}),{ran:false,reason:'not_today'},'only on Fridays');
    const first=await runWeeklySummary({now,force:true});
    assert.ok(first.ran&&first.people===3,'three subscribed family accounts considered');
    const weeklyEn=sent.find(s=>s.endpoint.endsWith('/dad'))!.payload,weeklyBn=sent.find(s=>s.endpoint.endsWith('/mum'))!.payload;
    assert.equal(weeklyEn.title,'Push Kid: last completed week');
    assert.match(weeklyEn.body,/^Present 1 of 2 class days \(1 absent\) · (Months of fees due now: \d+|No fees due) · Exams in the next 7 days: 1$/);
    assert.match(weeklyBn.body,/২ দিনের ক্লাসে উপস্থিত ১ দিন/);assert.equal(weeklyBn.url,weeklyReportPath('bn','parent',String(child._id),completed.start));
    assert.equal(sent.some(s=>s.endpoint.endsWith('/other')),false,'a parent with no linked child gets nothing');
    const before=sent.length;
    const again=await runWeeklySummary({now,force:true});
    assert.equal(sent.length,before,'a second run in the same week sends nothing');assert.ok(again.ran&&again.sent===0);
    assert.equal(await PushLedger.countDocuments({kind:'weekly'}),2,'one claim per family account per week');
    // 6. Birthdays (roadmap #51): the child, both parents, once a year; nobody else.
    sent.length=0;
    const kidLogin=await User.create({name:'Push Kid',email:'push-kid@example.test',passwordHash:'x',role:'student',active:true,centerStudent:child._id});
    await PushSubscription.create({user:kidLogin._id,endpoint:'https://push.example.test/kid',keys,locale:'en'});
    await CenterStudent.create({...base,studentId:'P-2',name:{bn:'অন্য',en:'Other'},roll:'2',guardianPhone:'01911000299',dob:today.endsWith('-06-15')?'2013-06-16':'2013-06-15'});
    await CenterStudent.updateOne({_id:child._id},{$set:{dob:`2014-${today.slice(5)}`}});
    const wishes=await runBirthdays({now});
    assert.ok(wishes.ran&&wishes.students===1,'only today\'s birthday');
    assert.deepEqual(sent.map(s=>s.endpoint).sort(),['https://push.example.test/dad','https://push.example.test/kid','https://push.example.test/mum']);
    assert.equal(sent.find(s=>s.endpoint.endsWith('/kid'))!.payload.title,'Happy birthday, Push Kid!');
    assert.equal(sent.find(s=>s.endpoint.endsWith('/kid'))!.payload.url,'/en/dashboard');
    assert.equal(sent.find(s=>s.endpoint.endsWith('/mum'))!.payload.title,'শুভ জন্মদিন, পুশ ছাত্র!');
    const wished=sent.length;await runBirthdays({now});
    assert.equal(sent.length,wished,'a second run the same year wishes nobody again');
    // 7. Unusual-activity alerts (roadmap #41): every other active super admin, never the actor, an admin or a parent.
    sent.length=0;
    const owner=await User.create({name:'Owner',email:'push-owner@example.test',phone:'01711000301',passwordHash:'x',role:'superadmin',active:true});
    const owner2=await User.create({name:'Owner Two',email:'push-owner2@example.test',phone:'01711000302',passwordHash:'x',role:'superadmin',active:true});
    const retired=await User.create({name:'Old owner',email:'push-owner3@example.test',phone:'01711000303',passwordHash:'x',role:'superadmin',active:false});
    const clerk=await User.create({name:'Clerk',email:'push-clerk@example.test',phone:'01711000304',passwordHash:'x',role:'admin',active:true});
    await PushSubscription.create([
      {user:owner._id,endpoint:'https://push.example.test/owner',keys,locale:'en'},
      {user:owner2._id,endpoint:'https://push.example.test/owner2',keys,locale:'bn'},
      {user:retired._id,endpoint:'https://push.example.test/retired',keys},
      {user:clerk._id,endpoint:'https://push.example.test/clerk',keys},
    ]);
    await watchAction({kind:'payment',mode:'void',amount:4999},String(clerk._id));
    await watchAction({kind:'delete',count:3,at:new Date('2026-12-16T14:00:00+06:00')},String(clerk._id));
    await watchAction({kind:'sms',recipients:10},String(clerk._id));
    assert.equal(sent.length,0,'ordinary office work raises no alert');
    await watchAction({kind:'payment',mode:'void',amount:7500},String(clerk._id));
    assert.deepEqual(sent.map(s=>s.endpoint).sort(),['https://push.example.test/owner','https://push.example.test/owner2']);
    assert.equal(sent.find(s=>s.endpoint.endsWith('/owner'))!.payload.body,'Clerk voided a payment of Tk 7500.');
    assert.equal(sent.find(s=>s.endpoint.endsWith('/owner'))!.payload.url,'/en/admin/audit');
    assert.equal(sent.find(s=>s.endpoint.endsWith('/owner2'))!.payload.body,'Clerk ৳৭৫০০ টাকার একটি পেমেন্ট বাতিল করেছেন।');
    sent.length=0;
    await watchAction({kind:'delete',count:2,at:new Date('2026-12-16T23:10:00+06:00')},String(owner._id));
    assert.deepEqual(sent.map(s=>s.endpoint),['https://push.example.test/owner2'],'the super admin who did it is not told about themselves');
    assert.equal(sent[0].payload.url,'/bn/admin/recycle-bin');
    // 8. Dues ladder, first rung (roadmap #9): the morning after the due day (default 10 → the 11th), owing
    // students and their parents, once a month; office accounts never; other days nothing.
    sent.length=0;
    assert.deepEqual(await runDuePush({now:new Date('2026-12-12T07:05:00+06:00')}),{ran:false,reason:'not the day'});
    const dueRun=await runDuePush({now:new Date('2026-12-11T07:05:00+06:00')});
    assert.ok(dueRun.ran&&dueRun.students===2,'both owing students have someone to tell');
    assert.deepEqual(sent.map(s=>s.endpoint).sort(),['https://push.example.test/dad','https://push.example.test/kid','https://push.example.test/mum','https://push.example.test/other']);
    const kidDue=sent.find(s=>s.endpoint.endsWith('/kid'))!.payload;
    assert.equal(kidDue.title,'Push Kid: fees due');assert.match(kidDue.body,/^\d+ month\(s\) unpaid, Tk \d+ in total\./);assert.equal(kidDue.url,'/en/dashboard');
    assert.equal(sent.find(s=>s.endpoint.endsWith('/mum'))!.payload.url,'/bn/parent/fees');
    const dueSent=sent.length;await runDuePush({now:new Date('2026-12-11T09:00:00+06:00')});
    assert.equal(sent.length,dueSent,'a second run the same month reminds nobody again');
    // 9. Tomorrow's exams: one message per student with every exam in it, only to those who sit it, once.
    const names=()=>sent.map(x=>x.endpoint.split('/').pop()).sort();
    const to=(who:string)=>sent.find(x=>x.endpoint.endsWith(`/${who}`))!.payload;
    const tomorrow=dhakaDay(new Date(now.getTime()+86400000)),family=['dad','kid','mum'];
    const second=await CenterStudent.findOne({studentId:'P-2'}).select('_id').lean<{_id:mongoose.Types.ObjectId}>();
    const exam=(bnName:string,enName:string,extra={})=>CenterExam.create({requestId:randomUUID(),createdBy:mum._id,name:{bn:bnName,en:enName},date:tomorrow,type:'monthly',status:'draft',
      classGroups:[group._id],examShift:'',subjects:[{name:{bn:'বাংলা'},fullMarks:100,passMarks:33}],gradeBands:rangesToBands(DEFAULT_GRADING_RANGES),...extra});
    await exam('বাংলা পরীক্ষা','Bangla test',{excludedStudents:[{student:second!._id,at:now,by:mum._id}]});await exam('গণিত পরীক্ষা','Math test',{excludedStudents:[{student:second!._id,at:now,by:mum._id}]});
    sent.length=0;
    assert.deepEqual(await runExamReminders({now}),{ran:true,sent:3,failed:0});
    assert.deepEqual(names(),family,'the student left out of both exams, and their parent, hear nothing');
    assert.deepEqual([to('dad').title,to('dad').body,to('dad').url],['Push Kid: exam tomorrow','Bangla test, Math test','/en/parent/exam-routine']);
    assert.equal(to('kid').url,'/en/dashboard/exam-routine');assert.equal(to('mum').title,'পুশ ছাত্র: আগামীকাল পরীক্ষা');
    await runExamReminders({now});assert.equal(sent.length,3,'a second run repeats nothing');
    // 10. Homework: when it is given, and the morning before it is due to those not ticked yet.
    sent.length=0;
    const work=await CenterHomework.create({classGroup:group._id,title:'Chapter 4',dueDate:tomorrow,createdBy:mum._id});
    await notifyHomework(String(work._id));
    assert.deepEqual(names(),[...family,'other'].sort(),'the whole class');
    assert.equal(to('dad').title,'Push Kid: new homework');assert.match(to('dad').body,/^Chapter 4\. Due /);assert.equal(to('mum').url,'/bn/parent/homework');
    sent.length=0;await runHomeworkReminders({now});assert.equal(sent.length,0,'given today: already told today');
    await CenterHomework.collection.updateOne({_id:work._id},{$set:{createdAt:new Date(now.getTime()-2*86400000),submitted:[second!._id]}});
    await runHomeworkReminders({now});assert.deepEqual(names(),family,'a student who handed it in is left alone');
    assert.equal(to('kid').title,'Push Kid: homework due tomorrow');
    await runHomeworkReminders({now});assert.equal(sent.length,3);
    // 11. Fee received: the net taka of the lines still valid; a voided receipt or a late-typed old one says nothing.
    sent.length=0;
    const pay=async(receiptNo:string,lines:{student:unknown;amount:number;discount?:number;status?:string;month:number}[],extra={})=>{
      const docs=await CenterPayment.create(lines.map(line=>({type:'monthly',academicYear:2026,classGroupAtPayment:group._id,receiptNo,receiptKey:receiptNo,paidOn:today,groupId:'a'.repeat(32),receivedBy:clerk._id,status:'valid',...line})),{ordered:true});
      return CenterCashBatch.create({requestId:randomUUID(),planHash:'a'.repeat(64),student:lines[0].student,receiptNo,receiptKey:receiptNo,paidOn:today,actor:clerk._id,paymentIds:docs.map(d=>d._id),...extra});
    };
    await pay('R-1',[{student:child._id,amount:1000,discount:100,month:1},{student:child._id,amount:1000,month:2},{student:child._id,amount:700,month:3,status:'void'},{student:second!._id,amount:500,month:1}]);
    await pay('R-2',[{student:child._id,amount:1000,month:4,status:'void'}],{status:'void'});
    await pay('R-3',[{student:child._id,amount:1000,month:5}],{paidOn:'2026-01-05'});
    const next=new Date(now.getTime()+86400000);
    await runFeeReceived({now:next});
    assert.deepEqual(names(),[...family,'other'].sort(),'one message per family for one receipt');
    assert.match(to('dad').body,/^Tk 1,?900 · receipt R-1 · .+\. Thank you\.$/,'1000 less 100, plus 1000; the voided line is out');
    assert.match(to('other').body,/^৳৫০০ · রসিদ R-১ · /,'a brother or sister paid on the same receipt sees only their own part');
    assert.equal(to('mum').url,'/bn/parent/fees');
    await runFeeReceived({now:next});assert.equal(sent.length,4,'once per receipt');
    // 12. A published notice reaches the batch's own readers once; a draft reaches nobody.
    sent.length=0;
    const batch=new mongoose.Types.ObjectId();
    await Student.collection.insertOne({user:kidLogin._id,parent:mum._id,batches:[batch]} as never);
    const notice=await PortalNotice.create({batch,title:{bn:'ছুটি',en:'Holiday'},body:{bn:'কাল বন্ধ',en:'Closed tomorrow'},published:false,createdBy:owner._id,idempotencyKey:randomUUID()});
    await notifyNotice(String(notice._id));assert.equal(sent.length,0,'a draft says nothing');
    await PortalNotice.updateOne({_id:notice._id},{$set:{published:true}});
    await notifyNotice(String(notice._id));await notifyNotice(String(notice._id));
    assert.deepEqual(names(),['kid','mum']);assert.deepEqual([to('kid').title,to('kid').body,to('kid').url],['Holiday','Closed tomorrow','/en/dashboard/notices']);assert.equal(to('mum').title,'ছুটি');
    // 13. Meetings, and a family waiting for the office: the right people, no phone number, no name on an office alert.
    sent.length=0;
    await notifyMeeting({to:dad._id,what:'removed',student:'Push Kid',startAt:new Date('2026-12-26T10:05:00Z')});
    assert.deepEqual(names(),['dad']);assert.equal(to('dad').url,'/en/parent/meetings');assert.match(to('dad').body,/^Push Kid · .+ · 16:05$/);
    sent.length=0;await notifyOffice('admission');
    assert.deepEqual(names(),['clerk','owner','owner2'],'active office accounts, never a family or a switched-off account');
    assert.equal(to('owner').body,'A new admission request has arrived.');assert.equal(to('owner').url,'/en/admin/admissions?status=pending');
    // 14. The staff list: only a person with work waiting is told, once a day.
    sent.length=0;
    await WorkTask.create({title:'Call the printer',assignee:clerk._id,assignedBy:owner._id,dueDay:today,status:'open'});
    const staff=await runStaffMorning({now});assert.ok(staff.ran&&!staff.failed);
    assert.ok(names().includes('clerk')&&!names().some(name=>['retired',...family].includes(name!)),'staff only');
    assert.match(to('clerk').body,/নির্ধারিত কাজ বাকি · ১/);assert.equal(to('clerk').url,'/bn/admin');
    const told=sent.length;await runStaffMorning({now});assert.equal(sent.length,told,'once a day');
    // 15. A failed or missing automatic job reaches the super admins only; a good one says nothing.
    sent.length=0;await JobRun.init();
    await recordJob('daily',async()=>NextResponse.json({ok:true}));assert.equal(sent.length,0);
    await recordJob('daily',async()=>NextResponse.json({error:'partial_failure',failed:['trim']},{status:503}));
    assert.deepEqual(names(),['owner','owner2']);assert.equal(to('owner').body,'Night work (1 am): Some parts failed');assert.equal(to('owner').url,'/en/admin/backup');
    await JobRun.deleteMany({});await JobRun.create({job:'daily',startedAt:new Date(Date.now()-30*3600000),finishedAt:new Date(Date.now()-30*3600000),ok:true});
    sent.length=0;await recordJob('smsFlush',async()=>NextResponse.json({ok:true}));
    assert.equal(to('owner').body,'Night work (1 am): Did not run on time','the morning job notices that the night job is missing');
    // 16. No settings, no messages: every new sender stays silent.
    delete process.env.VAPID_SUBJECT;sent.length=0;
    for(const run of [runExamReminders,runHomeworkReminders,runFeeReceived,runStaffMorning])assert.deepEqual(await run({now}),{ran:false});
    await notifyOffice('trial');await notifyHomework(String(work._id));assert.equal(sent.length,0);
    console.log('Push (DB): off without VAPID keys; an absence reaches only the child\'s parents (guardian and alternate numbers, any stored phone shape), in each browser\'s language, never a stranger or a switched-off browser; gone browsers are switched off, never deleted; taps stay on this site; the weekly summary goes once a week to linked families only, Fridays only; birthday wishes reach the child and parents once a year; unusual office actions reach the other active super admins only; the dues push goes the morning after the due day, to owing families only, once a month; exam, homework and fee messages go to the right families once, a voided receipt says nothing; notices, meetings, office alerts, the staff list and failed automatic jobs each reach only their own people.');
  }finally{
    await mongoose.disconnect();await mongo.stop();
  }
}
run().catch(error=>{console.error(error);process.exit(1)});
