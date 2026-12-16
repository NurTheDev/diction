/** #24 · Referrals against a real MongoDB: the quick-add writer stores the key, the report counts and names it. */
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import {preflight,testDbName} from './helpers/env-preflight';
import {CenterClassGroup,CenterStudent} from '../src/models/CenterRecords';
import {Lead} from '../src/models/Lead';
import {databaseName} from '../src/lib/center/data-mode';
import {createQuickLead} from '../src/lib/leads/leads';
import {referralReport} from '../src/lib/leads/referral-data';

async function run(){
  await preflight({mongo:true,test:'tests/referral.integration.ts — needs a MongoDB'});
  const shared=process.env.TEST_MONGO_URI||null;
  const mongo=shared?{getUri:()=>shared,stop:async()=>{}}:await MongoMemoryReplSet.create({replSet:{count:1}});
  await mongoose.connect(mongo.getUri(),{dbName:testDbName()});
  Object.assign((globalThis as unknown as {mongooseCache:object}).mongooseCache,{conn:mongoose,promise:Promise.resolve(mongoose),dbName:databaseName()});
  try{
    const actor=String(new mongoose.Types.ObjectId());
    const group=await CenterClassGroup.create({name:{bn:'অষ্টম',en:'Eight'},academicYear:2026,active:true});
    await CenterStudent.create({classGroup:group._id,studentId:'DC-77',name:{bn:'রিয়া',en:'Ria'},guardianName:'G',guardianPhone:'01711000009',admissionDate:'2026-01-01',startMonth:{year:2026,month:1},feeHistory:[{effectiveFrom:{year:2026,month:1},amount:1000}]});
    const a=await createQuickLead({studentName:'One',phone:'01811000001',referredBy:'dc-77',source:'referral'},actor);
    const b=await createQuickLead({studentName:'Two',phone:'01811000002',referredBy:'+8801711000009'},actor);
    await createQuickLead({studentName:'Three',phone:'01811000003',referredBy:'not a key!'},actor);
    assert.ok(a.ok&&b.ok);
    await Lead.updateOne({_id:(b as {id:string}).id},{$set:{status:'admitted'}});
    assert.equal((await Lead.findOne({studentName:'One'}).lean<{referredBy:string}>())!.referredBy,'DC-77','stored normalised');
    assert.equal((await Lead.findOne({studentName:'Three'}).lean<{referredBy:string}>())!.referredBy,'','junk is not stored');
    const rows=await referralReport('en');
    assert.deepEqual(rows.map(r=>[r.referrer,r.name,r.referrals,r.converted]),[['01711000009','Ria',1,1],['DC-77','Ria',1,0]],'counted, converted, and named from the student record');
    console.log('Referrals (DB): quick-add stores a normalised referrer, junk is dropped, the report counts and names referrers.');
  }finally{await mongoose.disconnect();await mongo.stop();}
}
run().catch(error=>{console.error(error);process.exit(1)});
