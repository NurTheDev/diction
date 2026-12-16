/** Roadmap #8 · the public receipt check against a real MongoDB: right number + code only, voids say so, little is shown. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import mongoose from 'mongoose';
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import {preflight,testDbName} from './helpers/env-preflight';
import {CenterCashBatch,CenterClassGroup,CenterPayment,CenterStudent} from '../src/models/CenterRecords';
import {receiptCheckCode} from '../src/lib/center/receipt-check';
import {verifyReceipt} from '../src/lib/center/receipt-verify';
import {findReceipts} from '../src/lib/center/receipt-search';
import {databaseName} from '../src/lib/center/data-mode';

async function run(){
  await preflight({mongo:true,test:'tests/receipt-verify.integration.ts — needs a MongoDB'});
  process.env.NEXTAUTH_SECRET||='receipt-verify-test-secret';
  const shared=process.env.TEST_MONGO_URI||null;
  const mongo=shared?{getUri:()=>shared,stop:async()=>{}}:await MongoMemoryReplSet.create({replSet:{count:1}});
  await mongoose.connect(mongo.getUri(),{dbName:testDbName()});
  Object.assign((globalThis as unknown as {mongooseCache:object}).mongooseCache,{conn:mongoose,promise:Promise.resolve(mongoose),dbName:databaseName()});
  try{
    const group=await CenterClassGroup.create({name:{bn:'দশম',en:'Ten'},academicYear:2026,active:true});
    const student=await CenterStudent.create({studentId:'R-1',name:{bn:'রাহিম উদ্দিন',en:'Rahim Uddin'},roll:'1',guardianName:'G',guardianPhone:'01711000999',admissionDate:'2026-01-01',startMonth:{year:2026,month:1},feeHistory:[{effectiveFrom:{year:2026,month:1},amount:1000}],classGroup:group._id});
    // Raw rows: this test reads receipts, it does not re-test the cash engine that writes them.
    const pay=(amount:number,status:string)=>({_id:new mongoose.Types.ObjectId(),student:student._id,amount,status,receiptNo:'১২৩',receiptKey:'123',paidOn:'2026-12-10'});
    const p1=pay(1000,'valid'),p2=pay(500,'valid'),p3=pay(700,'void');
    await CenterPayment.collection.insertMany([p1,p2,p3]);
    const good=new mongoose.Types.ObjectId(),voided=new mongoose.Types.ObjectId();
    await CenterCashBatch.collection.insertMany([
      {_id:good,requestId:randomUUID(),receiptKey:'123',receiptNo:'123',student:student._id,paidOn:'2026-12-10',paymentIds:[p1._id,p2._id],status:'valid'},
      {_id:voided,requestId:randomUUID(),receiptKey:'77',receiptNo:'77',student:student._id,paidOn:'2026-12-11',paymentIds:[p3._id],status:'void'},
    ]);
    const code=receiptCheckCode(String(good));
    assert.deepEqual(await verifyReceipt('১২৩',code.toLowerCase(),'en'),{state:'genuine',paidOn:'2026-12-10',total:1500,firstName:'Rahim',className:'Ten'},'Bangla digits and lower case accepted');
    assert.equal((await verifyReceipt('123',code,'bn') as {firstName:string}).firstName,'রাহিম','first name only');
    assert.deepEqual(await verifyReceipt('124',code,'en'),{state:'unknown'},'right code, wrong number');
    assert.deepEqual(await verifyReceipt('123','ABCD-EFGH','en'),{state:'unknown'},'wrong code');
    assert.deepEqual(await verifyReceipt('77',code,'en'),{state:'unknown'},'another receipt\'s code');
    assert.equal((await verifyReceipt('77',receiptCheckCode(String(voided)),'en')).state,'void','a cancelled receipt says so');
    assert.deepEqual(await verifyReceipt('',code,'en'),{state:'unknown'});
    // #35 · the admin quick search finds the same receipt by number, one hit per student, no amounts.
    assert.deepEqual(await findReceipts('১২৩','en'),[{studentId:String(student._id),receiptNo:'১২৩',name:'Rahim Uddin',paidOn:'2026-12-10',void:false}],'Bangla or Latin digits, lines folded into one hit');
    assert.deepEqual(await findReceipts(' 123 ','bn'),await findReceipts('১২৩','bn'),'same hit either way');
    assert.deepEqual(await findReceipts('12','en'),[],'a receipt number is matched whole, not inside');
    assert.deepEqual(await findReceipts('','en'),[]);
    console.log('Receipt check (DB): only the right number with its own code answers; Bangla digits and any case work; a voided receipt is reported as cancelled; only first name, class, date and total are shown.');
  }finally{await mongoose.disconnect();await mongo.stop();}
}
run().catch(error=>{console.error(error);process.exit(1)});
