// @ts-nocheck -- Disposable MongoDB and fake provider: no paid messages leave this test.
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import {preflight,testDbName} from './helpers/env-preflight';
import {CenterSmsBatch,CenterSmsLog,CenterSettings} from '../src/models/CenterRecords';
import {quoteFailedSms,approvedFailedSms} from '../src/lib/center/sms-retry-quote';
import {runSmsDialog} from '../src/lib/center/sms-dialog';

async function run(){
  await preflight({mongo:true,test:'sms-retry-quote.integration.ts'});
  const shared=process.env.TEST_MONGO_URI||null;
  const mongo=shared?{getUri:()=>shared,stop:async()=>{}}:await MongoMemoryReplSet.create({replSet:{count:1}});
  await mongoose.connect(mongo.getUri(),{dbName:testDbName()});
  if(shared)for(const c of await mongoose.connection.db.listCollections().toArray())await mongoose.connection.db.collection(c.name).deleteMany({});
  const old=process.env.NEXTAUTH_SECRET;process.env.NEXTAUTH_SECRET='retry-quote-secret-longer-than-thirty-two-characters';
  try{
    await CenterSettings.create({key:'main',smsUnitCost:1.5,quietStart:'00:00',quietEnd:'00:00'});
    const batch=await CenterSmsBatch.create({requestId:'fbe2dca2-9eab-4fd0-8b99-b7378ad979a3',purpose:'custom',templateKey:'custom',recipientCount:2,status:'partial'});
    await CenterSmsLog.insertMany([
      {batch:batch._id,phone:'01711000601',message:'Hello family',segments:1,cost:1,status:'failed'},
      {batch:batch._id,phone:'01711000601',message:'Hello family',segments:1,cost:1,status:'failed'},
      {batch:batch._id,phone:'01711000602',message:'Second message',segments:1,cost:1,status:'failed'},
    ]);
    const actor='64b000000000000000000001',now=new Date('2026-03-20T10:00:00+06:00');
    const quote=await quoteFailedSms(String(batch._id),actor,now);
    assert.equal(quote.count,2,'sibling log rows share one paid transmission');
    assert.equal(quote.segments,2);assert.equal(quote.cost,3,'new price uses current unit cost');
    assert.equal(await approvedFailedSms(String(batch._id),actor,quote.approval,now),true);
    assert.equal(await approvedFailedSms(String(batch._id),'64b000000000000000000002',quote.approval,now),false,'approval belongs to the operator');
    assert.equal(await approvedFailedSms(String(batch._id),actor,quote.approval,new Date(now.getTime()+6*60_000)),false,'expired quote cannot be spent');
    const calls=[];const provider={name:'mock',configured:true,balance:async()=>({ok:true,balance:100}),sendMany:async items=>{calls.push(items);return {status:'submitted',code:'202'}},send:async()=>{throw Error('single send unexpected')}};
    assert.equal((await runSmsDialog({mode:'retry',batchId:String(batch._id)},actor,{now,provider})).body.blocked,'RETRY_QUOTE_CHANGED');
    assert.equal(calls.length,0);
    await CenterSettings.updateOne({key:'main'},{$set:{smsUnitCost:2}});
    assert.equal((await runSmsDialog({mode:'retry',batchId:String(batch._id),approval:quote.approval},actor,{now,provider})).body.blocked,'RETRY_QUOTE_CHANGED','repricing requires another confirmation');
    assert.equal(calls.length,0);
    const fresh=(await runSmsDialog({mode:'retry-quote',batchId:String(batch._id)},actor,{now,provider})).body.quote;
    assert.equal(fresh.cost,4);
    const sent=await runSmsDialog({mode:'retry',batchId:String(batch._id),approval:fresh.approval},actor,{now,provider});
    assert.equal(sent.body.ok,true);
    assert.equal(calls.flat().length,2,'one provider transmission per distinct phone and text');
    assert.equal(await approvedFailedSms(String(batch._id),actor,fresh.approval,now),false,'used quote no longer describes failed rows');
    console.log('Paid retry quote, grouped transmissions, expiry and repricing: passed');
  }finally{if(old===undefined)delete process.env.NEXTAUTH_SECRET;else process.env.NEXTAUTH_SECRET=old;await mongoose.disconnect();await mongo.stop()}
}
run().catch(error=>{console.error(error);process.exitCode=1});
