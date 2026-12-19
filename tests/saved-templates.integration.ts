// @ts-nocheck -- Synthetic MongoDB fixture, never contacts a live SMS or push provider.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import mongoose from 'mongoose';
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import {preflight,testDbName} from './helpers/env-preflight';
import {CenterClassGroup,CenterStudent,CenterSettings,CenterSmsTemplate,CenterSmsLog} from '../src/models/CenterRecords';
import {User} from '../src/models/User';
import {runSmsDialog} from '../src/lib/center/sms-dialog';
import {loadSmsTemplates} from '../src/lib/center/sms-send';

async function run(){
  await preflight({mongo:true,test:'saved-templates.integration.ts'});
  const shared=process.env.TEST_MONGO_URI||null;
  const mongo=shared?{getUri:()=>shared,stop:async()=>{}}:await MongoMemoryReplSet.create({replSet:{count:1}});
  await mongoose.connect(mongo.getUri(),{dbName:testDbName()});
  if(shared)for(const c of await mongoose.connection.db.listCollections().toArray())await mongoose.connection.db.collection(c.name).deleteMany({});
  const previous=process.env.NEXTAUTH_SECRET;process.env.NEXTAUTH_SECRET='saved-templates-test-secret-at-least-32-characters';
  try{
    const group=await CenterClassGroup.create({name:{bn:'নবম',en:'Nine'},academicYear:2026});
    await CenterStudent.create({studentId:'TPL-1',name:{bn:'শিক্ষার্থী'},guardianName:'Guardian',guardianPhone:'01711000501',classGroup:group._id,
      admissionDate:'2026-01-05',startMonth:{year:2026,month:1},feeHistory:[{effectiveFrom:{year:2026,month:1},amount:1000}]});
    await CenterSettings.create({key:'main',smsUnitCost:1,quietStart:'00:00',quietEnd:'00:00',institutePhone:'01711000000'});
    const actor=await User.create({name:'Template operator',phone:'01711000599',role:'admin',active:true,passwordHash:'x'});
    await CenterSmsTemplate.create({key:'operator_holiday',name:'Holiday',body:{bn:'আগামী {date} {occasion} উপলক্ষে ছুটি।',en:'Holiday on {date} for {occasion}.'},variables:['date','occasion'],active:true});
    const stored=(await loadSmsTemplates()).find(row=>row.key==='operator_holiday');
    assert.equal(stored.bodyEn,'Holiday on {date} for {occasion}.');
    const calls=[];const provider={name:'mock',configured:true,balance:async()=>({ok:true,balance:500}),sendMany:async items=>{calls.push(items);return {status:'submitted',code:'202'}},send:async()=>{throw Error('unexpected')}};
    const now=new Date('2026-03-20T10:00:00+06:00'),opts={now,role:'admin',provider};
    const base={source:'class',classGroup:String(group._id),templateKey:'operator_holiday',requestId:randomUUID(),target:'guardian'};
    const missing=await runSmsDialog({...base,mode:'preview',language:'en'},String(actor._id),opts);
    assert.equal(missing.body.preview.phones,0,'unfilled blanks are not charged or sent');
    assert.equal(missing.body.preview.skipped[0].reason,'missing_value');
    const blanks={date:'Friday',occasion:'Exam break'};
    const preview=await runSmsDialog({...base,mode:'preview',language:'en',blanks},String(actor._id),opts);
    assert.equal(preview.body.preview.phones,1);
    assert.equal(preview.body.preview.recipients[0].preview,'Holiday on Friday for Exam break.');
    assert.equal(preview.body.preview.cost,preview.body.preview.segments);
    assert.equal((await runSmsDialog({...base,mode:'send',language:'en',blanks:{...blanks,date:'Saturday'},approval:preview.body.approval},String(actor._id),opts)).body.blocked,'PREVIEW_CHANGED');
    assert.equal(calls.length,0,'changing a filled blank invalidates cost approval');
    const result=await runSmsDialog({...base,mode:'send',language:'en',blanks,approval:preview.body.approval},String(actor._id),opts);
    assert.equal(result.body.ok,true);
    assert.equal(calls.flat()[0].message,'Holiday on Friday for Exam break.');
    assert.equal((await CenterSmsLog.findOne({templateKey:'operator_holiday'}).lean()).message,'Holiday on Friday for Exam break.');
    const bangla=await runSmsDialog({...base,mode:'preview',language:'bn',blanks:{date:'শুক্রবার',occasion:'পরীক্ষা'}},String(actor._id),opts);
    assert.equal(bangla.body.preview.recipients[0].preview,'আগামী শুক্রবার পরীক্ষা উপলক্ষে ছুটি।');
    const numbers=await runSmsDialog({source:'numbers',numbers:['01711000501'],consent:true,templateKey:'operator_holiday',language:'en',blanks,requestId:randomUUID(),mode:'preview'},String(actor._id),opts);
    assert.equal(numbers.body.preview.phones,1,'named blanks work for consented typed numbers');
    console.log('Bilingual saved templates, named blanks, quoted cost and typed numbers: passed');
  }finally{if(previous===undefined)delete process.env.NEXTAUTH_SECRET;else process.env.NEXTAUTH_SECRET=previous;await mongoose.disconnect();await mongo.stop()}
}
run().catch(error=>{console.error(error);process.exitCode=1});
