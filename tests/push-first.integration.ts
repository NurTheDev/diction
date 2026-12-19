// @ts-nocheck -- Disposable MongoDB, counting SMS and push fakes; never contacts live providers.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import mongoose from 'mongoose';
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import {preflight,testDbName} from './helpers/env-preflight';
import {CenterClassGroup,CenterStudent,CenterSettings,CenterSmsBatch,CenterSmsLog} from '../src/models/CenterRecords';
import {PushSubscription} from '../src/models/PushSubscription';
import {User} from '../src/models/User';
import {runSmsDialog} from '../src/lib/center/sms-dialog';
import {splitDelivery,deliveryApproval,approvalValid,pinDelivery} from '../src/lib/center/push-first';
import {loadSmsSettings} from '../src/lib/center/sms-send';

async function run(){
  await preflight({mongo:true,test:'push-first.integration.ts'});
  const shared=process.env.TEST_MONGO_URI||null;
  const mongo=shared?{getUri:()=>shared,stop:async()=>{}}:await MongoMemoryReplSet.create({replSet:{count:1}});
  await mongoose.connect(mongo.getUri(),{dbName:testDbName()});
  if(shared)for(const c of await mongoose.connection.db.listCollections().toArray())await mongoose.connection.db.collection(c.name).deleteMany({});
  const previous=process.env.NEXTAUTH_SECRET;
  process.env.NEXTAUTH_SECRET='push-first-integration-secret-more-than-32-characters';
  try{
    await CenterSmsBatch.init();await PushSubscription.init();await (await import('../src/models/CenterMessageDelivery')).CenterMessageDelivery.init();
    const group=await CenterClassGroup.create({name:{bn:'পুশ ক্লাস',en:'Push class'},academicYear:2026});
    await CenterSettings.create({key:'main',smsUnitCost:1,quietStart:'00:00',quietEnd:'00:00',institutePhone:'01711000000',autoReceipt:true,autoResult:true,autoDue:true});
    const base={classGroup:group._id,startMonth:{year:2026,month:1},feeHistory:[{effectiveFrom:{year:2026,month:1},amount:1000}],admissionDate:'2026-01-05',guardianName:'Guardian'};
    await CenterStudent.create([
      {...base,studentId:'PF1',name:{bn:'One'},guardianPhone:'01711000301'},
      {...base,studentId:'PF2',name:{bn:'Two'},guardianPhone:'01711000301'},
      {...base,studentId:'PF3',name:{bn:'Three'},guardianPhone:'01711000302'},
    ]);
    const parent=await User.create({name:'Parent',phone:'01711000301',passwordHash:'x',role:'parent',active:true});
    const student=await User.create({name:'Student',phone:'+8801711000301',passwordHash:'x',role:'student',active:true});
    await PushSubscription.create([{user:parent._id,endpoint:'https://push.example.test/parent',keys:{p256dh:'abc',auth:'abc'},active:true},
      {user:student._id,endpoint:'https://push.example.test/student',keys:{p256dh:'abc',auth:'abc'},active:true}]);
    const actor=await User.create({name:'Operator',phone:'01711000399',passwordHash:'x',role:'admin',active:true});
    Object.assign(process.env,{NEXT_PUBLIC_VAPID_PUBLIC_KEY:'test',VAPID_PRIVATE_KEY:'test',VAPID_SUBJECT:'mailto:test@example.test'});
    const now=new Date('2026-03-20T10:00:00+06:00');
    const calls=[];const provider={name:'mock',configured:true,balance:async()=>({ok:true,balance:1000}),sendMany:async items=>{calls.push(items);return {status:'submitted',code:'202'}},send:async()=>{throw Error('single SMS unexpected')}};
    const pushes=[];const pushDelivery=async split=>{pushes.push(...split.push);return {sent:split.push.length,failed:0}};
    const baseInput={source:'class',classGroup:String(group._id),templateKey:'notice',subject:'School holiday',target:'guardian',groupSiblings:true,requestId:randomUUID()};
    const options={now,provider,role:'admin',pushDelivery};
    const preview=(await runSmsDialog({...baseInput,mode:'preview'},String(actor._id),options)).body;
    assert.equal(preview.ok,true);
    assert.equal(preview.preview.pushCount,1,'two siblings become one push');
    assert.equal(preview.preview.smsCount,1,'unsubscribed phone pays one SMS');
    assert.equal(preview.preview.cost,preview.preview.segments,'only SMS contributes to cost');
    assert.equal(preview.preview.pushPhones[0],'01711000301');
    const blocked=await runSmsDialog({...baseInput,mode:'send'},String(actor._id),options);
    assert.equal(blocked.body.blocked,'PREVIEW_CHANGED','no approval never sends');
    assert.equal(calls.length,0);assert.equal(pushes.length,0);
    const sent=await runSmsDialog({...baseInput,mode:'send',approval:preview.approval},String(actor._id),options);
    assert.equal(sent.body.ok,true);
    assert.equal(calls.flat().length,1);
    assert.equal(pushes.length,1);
    assert.equal(pushes[0].userId,String(parent._id),'parent outranks student on a shared phone');
    assert.equal((await CenterSmsLog.find({status:'sent'})).length,1,'push did not enter paid SMS history');
    assert.equal((await CenterSmsBatch.find({})).length,1);
    await runSmsDialog({...baseInput,mode:'send',approval:preview.approval},String(actor._id),options);
    assert.equal(calls.length,1,'same paid request never resends');
    // The fake above does not claim a ledger; production's claim is tested separately by push.integration.ts.
    assert.equal((await loadSmsSettings()).autoReceipt,false,'even persisted ON flags are paused');
    assert.equal((await loadSmsSettings()).autoResult,false);
    assert.equal((await loadSmsSettings()).autoDue,false);

    const manual={source:'numbers',numbers:['01711000301'],consent:true,templateKey:'custom',text:'Office notice',target:'guardian',requestId:randomUUID()};
    for(const key of ['NEXT_PUBLIC_VAPID_PUBLIC_KEY','VAPID_PRIVATE_KEY','VAPID_SUBJECT'])delete process.env[key];
    const noKeys=(await runSmsDialog({...manual,mode:'preview'},String(actor._id),options)).body;
    assert.equal(noKeys.preview.pushCount,1,'typed number still matches subscription');
    assert.equal(noKeys.preview.smsCount,0,'unconfigured push must not become paid SMS');
    const refused=await runSmsDialog({...manual,mode:'send',approval:noKeys.approval},String(actor._id),options);
    assert.equal(refused.body.blocked,'PUSH_UNCONFIGURED');
    assert.equal(calls.length,1);
    Object.assign(process.env,{NEXT_PUBLIC_VAPID_PUBLIC_KEY:'test',VAPID_PRIVATE_KEY:'test',VAPID_SUBJECT:'mailto:test@example.test'});
    const configured=(await runSmsDialog({...manual,mode:'preview'},String(actor._id),options)).body;
    assert.equal((await runSmsDialog({...manual,mode:'send',approval:noKeys.approval},String(actor._id),options)).body.blocked,'PREVIEW_CHANGED');
    const onlyPush=await runSmsDialog({...manual,mode:'send',approval:configured.approval},String(actor._id),options);
    assert.equal(onlyPush.body.pushCount,1);assert.equal(onlyPush.body.estimatedCost,0);assert.equal(calls.length,1);

    const changed={...manual,numbers:['01711000302']};
    assert.equal((await runSmsDialog({...changed,mode:'send',approval:configured.approval},String(actor._id),options)).body.blocked,'PREVIEW_CHANGED','changed audience cannot spend unapproved SMS');
    const changedPreview=(await runSmsDialog({...changed,mode:'preview'},String(actor._id),options)).body;
    assert.equal((await runSmsDialog({...changed,mode:'send',approval:changedPreview.approval},String(actor._id),options)).body.blocked,'REQUEST_SPLIT_CHANGED','re-preview cannot change the channel of an already-used request');
    assert.equal(calls.length,1,'no unapproved or repriced SMS was billed');
    console.log('Push-first split, approval, privacy routing and automatic pause: passed');
  }finally{
    if(previous===undefined)delete process.env.NEXTAUTH_SECRET;else process.env.NEXTAUTH_SECRET=previous;
    await mongoose.disconnect();await mongo.stop();
  }
}
run().catch(error=>{console.error(error);process.exitCode=1});
