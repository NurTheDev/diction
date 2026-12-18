import assert from 'node:assert/strict';
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import mongoose from 'mongoose';
import {CenterClassGroup,CenterStudent,CenterPayment,CenterFeeWaiver} from '../src/models/CenterRecords';
import {liveThisMonthUnpaid} from '../src/lib/center/this-month-unpaid';
import {dhakaCalendar} from '../src/lib/center/month-status';
import {preflight,testDbName} from './helpers/env-preflight';

async function main(){
  await preflight({mongo:true,test:'Current-month checklist DB read'});
  const mongo=process.env.TEST_ORIGIN&&process.env.TEST_MONGO_URI?null:await MongoMemoryReplSet.create({replSet:{count:1}});
  await mongoose.connect(mongo?.getUri()||process.env.TEST_MONGO_URI!,{dbName:testDbName()});
  const today=dhakaCalendar(new Date()),now=new Date(Date.UTC(today.year,today.month-1,5,4));
  const prior=today.month===1?{year:today.year-1,month:12}:{year:today.year,month:today.month-1};
  const id=`CHECK-${new mongoose.Types.ObjectId()}`;
  let group:mongoose.Types.ObjectId|undefined;
  try{
    const g=await CenterClassGroup.create({name:{bn:id,en:id},academicYear:today.year});group=g._id;
    const make=async(suffix:string,status='active',holds:object[]=[])=>CenterStudent.create({studentId:`${id}-${suffix}`,name:{bn:suffix,en:suffix},classGroup:g._id,startMonth:prior,feeHistory:[{effectiveFrom:prior,amount:800},{effectiveFrom:{year:today.year,month:today.month},amount:1000}],status,holds});
    const [oldOnly,part,fully,voided,waived,held,removed]=await Promise.all([
      make('OLD'),make('PART'),make('FULL'),make('VOID'),make('WAIVER'),make('HELD','on_hold',[{start:{year:today.year,month:today.month},recordedBy:new mongoose.Types.ObjectId()}]),make('REMOVED','removed'),
    ]);
    const actor=new mongoose.Types.ObjectId();
    const payment=async(student:mongoose.Types.ObjectId,month:{year:number;month:number},amount:number,status='valid')=>CenterPayment.create({student,classGroupAtPayment:g._id,receivedBy:actor,groupId:'month-check',type:'monthly',academicYear:month.year,month:month.month,amount,status,receiptNo:`${id}-${student}-${month.month}-${amount}`,paidOn:`${month.year}-${String(month.month).padStart(2,'0')}-05`});
    await payment(oldOnly._id,prior,800);
    await payment(part._id,{year:today.year,month:today.month},300);
    await payment(part._id,{year:today.year,month:today.month},100);
    await payment(fully._id,{year:today.year,month:today.month},1000);
    await payment(voided._id,{year:today.year,month:today.month},1000,'void');
    await CenterFeeWaiver.create({student:waived._id,year:today.year,month:today.month,reason:'Synthetic test waiver'});
    const rows=await liveThisMonthUnpaid(String(g._id),now);
    assert.deepEqual(rows.map(r=>[r.student.studentId,r.due]),[[oldOnly.studentId,1000],[part.studentId,600],[voided.studentId,1000]]);
    assert.equal(rows.length,3,'old payment, partial and voided only; full, waived and inactive omitted');
    assert.equal(await CenterPayment.countDocuments({student:removed._id}),0);
    await assert.rejects(liveThisMonthUnpaid('not-a-class'),/INVALID_CLASS/);
    console.log('Current-month DB read passed: old/partial/valid/void/waiver/hold/removed and month boundary.');
  }finally{
    if(group){const ids=await CenterStudent.find({classGroup:group}).distinct('_id');await CenterFeeWaiver.deleteMany({student:{$in:ids}});await CenterPayment.deleteMany({student:{$in:ids}});await CenterStudent.deleteMany({classGroup:group});await CenterClassGroup.deleteOne({_id:group})}
    await mongoose.disconnect();await mongo?.stop();
  }
}
main().catch(error=>{console.error(error);process.exitCode=1});
