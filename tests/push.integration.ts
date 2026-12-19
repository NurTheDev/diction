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
    await CenterStudent.create({...base,studentId:'P-2',name:{bn:'অন্য',en:'Other'},roll:'2',guardianPhone:'01911000299',dob:'2013-01-01'});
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
    console.log('Push (DB): off without VAPID keys; an absence reaches only the child\'s parents (guardian and alternate numbers, any stored phone shape), in each browser\'s language, never a stranger or a switched-off browser; gone browsers are switched off, never deleted; taps stay on this site; the weekly summary goes once a week to linked families only, Fridays only; birthday wishes reach the child and parents once a year; unusual office actions reach the other active super admins only; the dues push goes the morning after the due day, to owing families only, once a month.');
  }finally{
    await mongoose.disconnect();await mongo.stop();
  }
}
run().catch(error=>{console.error(error);process.exit(1)});
