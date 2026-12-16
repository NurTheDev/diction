/**
 * Roadmap #2 · class roll call against a real MongoDB: a first save, a correction, a stale save refused,
 * strangers and on-hold students dropped, the role's day window, and the month totals Student Progress reads.
 */
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import {preflight,testDbName} from './helpers/env-preflight';
import {CenterActivityLog,CenterClassGroup,CenterStudent} from '../src/models/CenterRecords';
import {CenterAttendance} from '../src/models/CenterAttendance';
import {User} from '../src/models/User';
import {databaseName} from '../src/lib/center/data-mode';
import {classMonthRollTotals,monthRollTotals,rollSheet,saveRoll} from '../src/lib/attendance/data';
import {dhakaDay} from '../src/lib/admin/today';

async function run(){
  await preflight({mongo:true,test:'tests/attendance.integration.ts — needs a MongoDB (or TEST_MONGO_URI from npm run test-mode)'});
  const shared=process.env.TEST_MONGO_URI||null;
  const mongo=shared?{getUri:()=>shared,stop:async()=>{}}:await MongoMemoryReplSet.create({replSet:{count:1}});
  await mongoose.connect(mongo.getUri(),{dbName:testDbName()});
  // The app's connectDB() reuses this connection instead of reading MONGODB_URI.
  Object.assign((globalThis as unknown as {mongooseCache:object}).mongooseCache,{conn:mongoose,promise:Promise.resolve(mongoose),dbName:databaseName()});
  if(shared){for(const c of await mongoose.connection.db!.listCollections().toArray()){await mongoose.connection.db!.collection(c.name).deleteMany({}).catch(()=>{})}}
  try{
    await CenterAttendance.init();
    const now=new Date();const today=dhakaDay(now);const month=today.slice(0,7);
    const teacher=await User.create({name:'Roll Teacher',email:'roll-teacher@example.test',passwordHash:'x',role:'teacher',active:true});
    const actorId=String(teacher._id);
    const group=await CenterClassGroup.create({name:{bn:'রোল নবম',en:'Roll Nine'},academicYear:Number(today.slice(0,4)),active:true});
    const other=await CenterClassGroup.create({name:{bn:'অন্য শ্রেণি',en:'Other'},academicYear:Number(today.slice(0,4)),active:true});
    const base={guardianName:'অভিভাবক',admissionDate:'2026-01-01',startMonth:{year:2026,month:1},feeHistory:[{effectiveFrom:{year:2026,month:1},amount:1000}]};
    const a=await CenterStudent.create({...base,studentId:'R-1',name:{bn:'ক ছাত্র',en:'A'},classGroup:group._id,roll:'1',guardianPhone:'01711000101'});
    const b=await CenterStudent.create({...base,studentId:'R-2',name:{bn:'খ ছাত্র',en:'B'},classGroup:group._id,roll:'2',guardianPhone:'01711000102'});
    const held=await CenterStudent.create({...base,studentId:'R-3',name:{bn:'গ ছাত্র',en:'C'},classGroup:group._id,roll:'3',guardianPhone:'01711000103',status:'on_hold'});
    const stranger=await CenterStudent.create({...base,studentId:'R-4',name:{bn:'ঘ ছাত্র',en:'D'},classGroup:other._id,roll:'1',guardianPhone:'01711000104'});
    const classId=String(group._id);

    // 1. The sheet lists the class: active ones markable, on-hold listed but not markable, no roll yet.
    const sheet=await rollSheet(classId,today);
    assert.ok(sheet);
    assert.deepEqual(sheet!.students.map(s=>s.roll),['1','2','3'],'the class only, in roll order');
    assert.equal(sheet!.students.find(s=>s.id===String(held._id))!.onHold,true,'the on-hold student is shown as on hold');
    assert.equal(sheet!.revision,-1,'no roll taken yet');

    // 2. First save: strangers and the on-hold student are dropped, not trusted.
    const first=await saveRoll({actorId,role:'teacher',classId,day:today,revision:-1,now,marks:[
      {student:String(a._id),status:'present'},{student:String(b._id),status:'absent'},
      {student:String(held._id),status:'present'},{student:String(stranger._id),status:'present'}]});
    assert.deepEqual(first,{ok:true,revision:0,marked:2,alertAbsent:[String(b._id)]},'two real marks written; the absent one alerts its parents');
    // 3. A second "first save" of the same day is a conflict (two phones, one class), not a second roll.
    assert.deepEqual(await saveRoll({actorId,role:'teacher',classId,day:today,revision:-1,now,marks:[{student:String(a._id),status:'absent'}]}),{ok:false,code:'CONFLICT'});
    // 4. A correction from the loaded revision works; a stale one is refused.
    assert.deepEqual(await saveRoll({actorId,role:'teacher',classId,day:today,revision:0,now,marks:[{student:String(a._id),status:'late'},{student:String(b._id),status:'present'}]}),{ok:true,revision:1,marked:2,alertAbsent:[]},'a correction that marks nobody newly absent alerts nobody');
    assert.deepEqual(await saveRoll({actorId,role:'teacher',classId,day:today,revision:0,now,marks:[{student:String(a._id),status:'absent'}]}),{ok:false,code:'CONFLICT'},'a stale save never overwrites');
    assert.equal(await CenterAttendance.countDocuments({classGroup:classId,day:today}),1,'one roll per class per day');
    const after=await rollSheet(classId,today);
    assert.equal(after!.students.find(s=>s.id===String(a._id))!.mark,'late','the sheet reads back the correction');
    // 4b. Push alerts (roadmap #1): each absence alerts once; re-saving the same roll alerts nobody again.
    const marked=(x:string,y:string)=>[{student:String(a._id),status:x},{student:String(b._id),status:y}];
    assert.deepEqual(await saveRoll({actorId,role:'teacher',classId,day:today,revision:1,now,marks:marked('absent','present')}),{ok:true,revision:2,marked:2,alertAbsent:[String(a._id)]});
    assert.deepEqual(await saveRoll({actorId,role:'teacher',classId,day:today,revision:2,now,marks:marked('absent','present')}),{ok:true,revision:3,marked:2,alertAbsent:[]},'no second alert for the same absence');
    assert.deepEqual(await saveRoll({actorId,role:'teacher',classId,day:today,revision:3,now,marks:marked('late','present')}),{ok:true,revision:4,marked:2,alertAbsent:[]});

    // 5. Day window and refusals.
    const old=dhakaDay(new Date(now.getTime()-10*86400000));
    assert.deepEqual(await saveRoll({actorId,role:'teacher',classId,day:old,revision:-1,now,marks:[{student:String(a._id),status:'present'}]}),{ok:false,code:'DAY'},'a teacher cannot rewrite ten days ago');
    const officeOld=await saveRoll({actorId,role:'admin',classId,day:old,revision:-1,now,marks:[{student:String(a._id),status:'present'},{student:String(b._id),status:'absent'}]});
    assert.equal(officeOld.ok,true,'the office can');
    assert.deepEqual(officeOld.ok&&officeOld.alertAbsent,[],'an absence entered for an old day alerts nobody');
    assert.deepEqual(await saveRoll({actorId,role:'admin',classId,day:today,revision:4,now,marks:[{student:String(stranger._id),status:'present'}]}),{ok:false,code:'EMPTY'},'a sheet of only strangers writes nothing');
    assert.deepEqual(await saveRoll({actorId,role:'admin',classId:'nope',day:today,revision:-1,now,marks:[]}),{ok:false,code:'CLASS'});
    assert.ok(await CenterActivityLog.exists({action:'attendance.roll',target:group._id}),'every save is in the activity log');

    // 6. Month totals for Student Progress (only days in this month count).
    const sameMonth=old.slice(0,7)===month;
    const expectA=sameMonth?{daysHeld:2,daysAttended:2}:{daysHeld:1,daysAttended:1};
    assert.deepEqual(await monthRollTotals(String(a._id),classId,month),expectA,'late counts as attended');
    const all=await classMonthRollTotals(classId,month);
    assert.deepEqual(all.get(String(a._id)),expectA,'the roster query agrees with the single one');
    assert.equal(all.has(String(held._id)),false,'the on-hold student was never on a roll');
    console.log('Attendance (DB): the class sheet with on-hold students listed but unmarkable; first save, correction from the loaded revision, stale and duplicate first saves refused; strangers dropped; teacher window of a week, office further; every save logged; month totals for Student Progress agree per student and per class.');
  }finally{
    await mongoose.disconnect();await mongo.stop();
  }
}
run().catch(error=>{console.error(error);process.exit(1)});
