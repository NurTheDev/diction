import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import mongoose from 'mongoose';
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import {CenterCashBatch,CenterClassGroup,CenterPayment,CenterStudent} from '../src/models/CenterRecords';
import {loadFamilyDraft,recordFamilyCash} from '../src/lib/center/family-cash';
import {voidCenterCash} from '../src/lib/center/cash-batch';
import {dhakaCalendar} from '../src/lib/center/month-status';

async function main(){
 const mongo=await MongoMemoryReplSet.create({replSet:{count:1}});
 try{
  await mongoose.connect(mongo.getUri(),{dbName:'diction_family_test'});
  const d=dhakaCalendar(new Date()),index=d.year*12+d.month-1,year=Math.floor((index-2)/12),month=(index-2)%12+1,start={year,month};
  const day=`${d.year}-${String(d.month).padStart(2,'0')}-${String(d.day).padStart(2,'0')}`;
  const actor=new mongoose.Types.ObjectId(),group=await CenterClassGroup.create({name:{bn:'দশম',en:'Ten'},academicYear:d.year,active:true});
  const make=async(studentId:string,phone='01711000999',status='active')=>CenterStudent.create({studentId,name:{bn:studentId,en:studentId},guardianPhone:phone,guardianName:'Guardian',classGroup:group._id,admissionDate:day,startMonth:start,feeHistory:[{effectiveFrom:start,amount:1000}],status});
  const a=await make('Family A'),b=await make('Family B'),held=await make('Family C','01711000999','on_hold'),unrelated=await make('Other','01911000999');
  const draft=await loadFamilyDraft(String(a._id));assert.equal(draft.members.length,2);assert.equal(draft.members.some(x=>x.id===String(held._id)),false);
  assert(draft.members.every(x=>x.months.length>=1));
  const lines=draft.members.flatMap(m=>m.months.map(x=>({student:m.id,year:x.year,month:x.month,amount:x.due,discount:100})));
  const input={requestId:randomUUID(),student:String(a._id),receiptNo:'০০৯৯',paidOn:day,lines};
  await assert.rejects(recordFamilyCash({...input,lines:[...lines,{...lines[0]}]},String(actor)),/DUPLICATE_LINE/);
  await assert.rejects(recordFamilyCash({...input,lines:lines.map((x,i)=>i===0?{...x,amount:x.amount+1}:x)},String(actor)),/MONTH_UNAVAILABLE/);
  assert.equal(await CenterPayment.countDocuments({groupId:input.requestId}),0,'invalid draft cannot partially charge one child');
  await assert.rejects(recordFamilyCash({...input,requestId:randomUUID(),receiptNo:'100',lines:lines.map((x,i)=>i===0?{...x,student:String(unrelated._id)}:x)},String(actor)),/FAMILY_CHANGED|MONTH_UNAVAILABLE/);
  const result=await recordFamilyCash(input,String(actor));assert.equal(result.replayed,false);
  assert.equal(result.total,lines.reduce((n,x)=>n+x.amount-x.discount,0));
  assert.equal(await CenterPayment.countDocuments({groupId:input.requestId,status:'valid'}),lines.length);
  assert.equal((await recordFamilyCash(input,String(actor))).replayed,true,'retry is one safe replay');
  assert.equal(await CenterCashBatch.countDocuments({requestId:input.requestId}),1);
  await assert.rejects(recordFamilyCash({...input,requestId:randomUUID()},String(actor)),/NO_FAMILY_DUES|INVALID_RECEIPT/);
  await voidCenterCash(result.batchId,String(actor),'Test reversal');
  assert.equal(await CenterPayment.countDocuments({groupId:input.requestId,status:'void'}),lines.length,'one void reverses every child');
  assert.equal((await CenterStudent.findById(a._id).select('revision').lean<{revision:number}>())?.revision,2);
  assert.equal((await CenterStudent.findById(b._id).select('revision').lean<{revision:number}>())?.revision,2);
  console.log('Family cash: active siblings, overdue months, atomic multi-child save, discounts, idempotent replay, collision rejection, full-family void.');
 }finally{await mongoose.disconnect();await mongo.stop()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
