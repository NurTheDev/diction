/** #10 · Sibling discount: suggestion only. Exact taka math, admin-only setting, sibling evidence from the DB, no write path. */
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {readFileSync} from 'node:fs';
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import {preflight,testDbName} from './helpers/env-preflight';
import {databaseName} from '../src/lib/center/data-mode';
import '../src/lib/db';
import {CenterClassGroup,CenterSettings,CenterStudent} from '../src/models/CenterRecords';
import {siblingSuggestion,validSiblingPercent} from '../src/lib/center/discount-rules';
import {siblingCount} from '../src/lib/center/siblings';

async function run(){
  // Pure math: floor per month, summed; off at 0; no siblings → nothing.
  assert.deepEqual(siblingSuggestion({percent:10,siblings:1,monthlyLines:[1000]}),{amount:100,usable:true});
  assert.deepEqual(siblingSuggestion({percent:10,siblings:1,monthlyLines:[1050,1050]}),{amount:210,usable:true},'105 + 105');
  assert.deepEqual(siblingSuggestion({percent:15,siblings:2,monthlyLines:[999]}),{amount:149,usable:true},'149.85 rounds DOWN: never more than the rule');
  assert.deepEqual(siblingSuggestion({percent:0,siblings:3,monthlyLines:[1000]}),{amount:0,usable:false},'0% is off');
  assert.deepEqual(siblingSuggestion({percent:10,siblings:0,monthlyLines:[1000]}),{amount:0,usable:false},'no sibling, no suggestion');
  assert.deepEqual(siblingSuggestion({percent:10,siblings:1,monthlyLines:[]}),{amount:0,usable:false},'no month chosen');
  assert.deepEqual(siblingSuggestion({percent:50,siblings:1,monthlyLines:[500,500]}),{amount:500,usable:false},'a discount the server would refuse (≥ first line) is shown but not offered');
  assert.equal(validSiblingPercent('10'),10);
  assert.equal(validSiblingPercent('১০'),10,'Bangla digits');
  for(const bad of ['51','-1','5.5','abc','','100'])assert.equal(validSiblingPercent(bad),null,bad);

  const action=readFileSync('src/actions/center-daily.ts','utf8');
  const setter=action.slice(action.indexOf('export async function setSiblingDiscountPercent'),action.indexOf('export async function setCenterDueDay'));
  assert.ok(setter.includes('requireAdmin()')&&setter.includes('CenterActivityLog.create'),'admins only, and logged');
  assert.ok(!/CenterPayment/.test(setter),'changing the rule touches no payment');
  const cash=readFileSync('src/actions/center-cash.ts','utf8');
  assert.ok(!/sibling/i.test(cash),'the money write path does not know the rule: only the operator\'s typed discount is stored');
  const ui=readFileSync('src/components/admin/money/center-daily-collection.tsx','utf8');
  assert.ok(ui.includes('onClick={() => { setDiscount(String(siblingHint.amount))'),'the suggestion is applied only by a click');

  await preflight({mongo:true,test:'tests/discount-rules.integration.ts — needs a MongoDB'});
  const shared=process.env.TEST_MONGO_URI||null;
  const mongo=shared?{getUri:()=>shared,stop:async()=>{}}:await MongoMemoryReplSet.create({replSet:{count:1}});
  await mongoose.connect(mongo.getUri(),{dbName:testDbName()});
  Object.assign((globalThis as unknown as {mongooseCache:object}).mongooseCache,{conn:mongoose,promise:Promise.resolve(mongoose),dbName:databaseName()});
  try{
    const group=await CenterClassGroup.create({name:{bn:'অষ্টম',en:'Eight'},academicYear:2026,active:true});
    const base={classGroup:group._id,guardianName:'G',admissionDate:'2026-01-01',startMonth:{year:2026,month:1},feeHistory:[{effectiveFrom:{year:2026,month:1},amount:1000}]};
    const a=await CenterStudent.create({...base,studentId:'D-1',name:{bn:'এক'},guardianPhone:'01711000001'});
    await CenterStudent.create({...base,studentId:'D-2',name:{bn:'দুই'},guardianPhone:'01711000001'});
    await CenterStudent.create({...base,studentId:'D-3',name:{bn:'তিন'},guardianPhone:'01711000001',status:'removed',removal:{reason:'left',removedAt:new Date()}});
    const lone=await CenterStudent.create({...base,studentId:'D-4',name:{bn:'চার'},guardianPhone:'01711000004'});
    assert.equal(await siblingCount(String(a._id),'01711000001'),1,'a current sibling counts; self and removed students do not');
    assert.equal(await siblingCount(String(lone._id),'01711000004'),0);
    assert.equal(await siblingCount(String(a._id),''),0,'no number, no evidence');
    const settings=await CenterSettings.create({key:'main'});
    assert.equal(settings.get('siblingDiscountPercent'),0,'off by default');
    await assert.rejects(CenterSettings.updateOne({key:'main'},{$set:{siblingDiscountPercent:60}},{runValidators:true}),'the schema caps it at 50');
    console.log('Discount rules (DB): the sibling rule is off by default, capped at 50%, set by admins only with a log, rounds down per month, is suggested and never applied by itself, and the payment write path is unchanged.');
  }finally{await mongoose.disconnect();await mongo.stop();}
}
run().catch(error=>{console.error(error);process.exit(1)});
