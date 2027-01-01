// @ts-nocheck -- disposable MongoDB with synthetic accounts; no live coaching records.
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { preflight, testDbName } from './helpers/env-preflight';
import { User } from '../src/models/User';
import { WorkTask } from '../src/models/WorkTask';
import { Lead } from '../src/models/Lead';
import { CenterClassGroup, CenterExam, CenterExamResult, CenterPayment } from '../src/models/CenterRecords';
import { DailyRoutine } from '../src/models/Routine';
import { checkWorkRecord, workRecordHref } from '../src/lib/work-task-record';
import { myTaskBoard, adminTaskBoard, adminTaskPulse } from '../src/lib/work-task-board';
import { repeatTasks } from '../src/lib/work-task-repeat';
import { dhakaDay } from '../src/lib/admin/today';

async function run() {
  await preflight({mongo:true,test:'tests/work-tasks.integration.ts'});
  const shared = process.env.TEST_MONGO_URI || null;
  const mongo = shared ? {getUri:()=>shared,stop:async()=>{}} : await MongoMemoryServer.create();
  try {
    await mongoose.connect(mongo.getUri(), { dbName: testDbName() });
    if (shared) for (const c of await mongoose.connection.db.listCollections().toArray()) await mongoose.connection.db.collection(c.name).deleteMany({});
    const makeUser = (name,role) => User.create({name,role,active:true,passwordHash:'not-a-real-login'});
    const [owner, teacher, staff] = await Promise.all([makeUser('Owner','admin'),makeUser('Teacher','teacher'),makeUser('Staff','staff')]);
    const day = dhakaDay(), yesterday = dhakaDay(new Date(Date.now()-86400000));
    const add = (title,assignee,dueDay,status='open') => WorkTask.create({title,assignee:assignee._id,assignedBy:owner._id,dueDay,status,kind:'other'});
    const [late, today, other, done] = await Promise.all([
      add('Late',teacher,yesterday),add('Today',teacher,day,'blocked'),add('Staff only',staff,day),add('Reported',teacher,yesterday,'reported'),
    ]);
    const withSteps = await WorkTask.create({title:'Call follow-ups',assignee:teacher._id,assignedBy:owner._id,dueDay:day,status:'open',priority:'urgent',requiresEvidence:true,steps:[{label:'Call'},{label:'Record outcome'}]});
    const mine = await myTaskBoard(String(teacher._id));
    assert.equal(mine.remaining,3);
    assert.deepEqual(mine.active.map(t=>t.title),['Call follow-ups','Today','Late']);
    assert.equal(mine.active[0].requiresEvidence,true);
    assert.equal(mine.active[0].steps.length,2);
    assert.deepEqual(mine.recent.map(t=>t.title),['Reported']);
    assert.ok(!JSON.stringify(mine).includes('Staff only'),'private inbox is never mixed with other staff');
    let pulse = await adminTaskPulse();
    assert.deepEqual([pulse.overdue,pulse.due,pulse.reported,pulse.blocked],[1,3,1,1]);
    const onlyReported = await adminTaskBoard('reported',1);
    assert.deepEqual(onlyReported.rows.map(t=>t.title),['Reported']);
    assert.equal((await WorkTask.updateOne({_id:done._id,status:'reported',archivedAt:{$exists:false}},{$set:{status:'verified',verifiedAt:new Date(),verifiedBy:owner._id}})).matchedCount,1);
    assert.equal((await WorkTask.updateOne({_id:done._id,status:'reported',archivedAt:{$exists:false}},{$set:{status:'verified'}})).matchedCount,0,'second confirmation cannot silently overwrite a changed task');
    await WorkTask.updateOne({_id:other._id},{$set:{archivedAt:new Date(),archivedBy:owner._id}});
    pulse = await adminTaskPulse();
    assert.deepEqual([pulse.overdue,pulse.due,pulse.reported],[1,2,0],'removed tasks disappear but remain stored');
    assert.ok(await WorkTask.exists({_id:other._id,archivedAt:{$exists:true}}));
    assert.equal((await WorkTask.updateOne({_id:late._id,assignee:staff._id},{$set:{status:'reported'}})).matchedCount,0,'another staff member cannot report it');
    const step = withSteps.steps[0];
    const doneFilter = { _id: withSteps._id, assignee: teacher._id, archivedAt: { $exists: false },
      status: { $in: ['open','in_progress','blocked'] },
      steps: { $elemMatch: { _id: step._id, doneAt: { $exists: false } } } };
    assert.equal((await WorkTask.updateOne(doneFilter, { $set: { 'steps.$.doneAt': new Date() } })).matchedCount,1);
    assert.equal((await WorkTask.updateOne(doneFilter, { $set: { 'steps.$.doneAt': new Date() } })).matchedCount,0,'cannot tick a completed step twice');
    const readyFilter = { _id: withSteps._id, steps: { $not: { $elemMatch: { doneAt: { $exists: false } } } } };
    assert.equal((await WorkTask.updateOne(readyFilter, { $set: { status: 'reported' } })).matchedCount,0,'cannot report before every step is checked');
    await WorkTask.updateOne({ _id: withSteps._id, 'steps._id': withSteps.steps[1]._id },{ $set: { 'steps.$.doneAt': new Date() } });
    assert.equal((await WorkTask.updateOne(readyFilter, { $set: { status: 'reported', evidence: 'visitor-log-1' } })).matchedCount,1);
    const reported = await adminTaskBoard('reported',1,String(teacher._id));
    assert.deepEqual(reported.rows.map(task=>task.title),['Call follow-ups'],'admin can filter by person');
    assert.equal((await adminTaskBoard('reported',1,String(staff._id))).total,0,'filter does not mix staff work');
    const version = await WorkTask.findById(withSteps._id).select('updatedAt').lean();
    assert.equal((await WorkTask.updateOne({_id:withSteps._id,updatedAt:version.updatedAt,status:'reported'},{$set:{status:'verified'}})).matchedCount,1);
    assert.equal((await WorkTask.updateOne({_id:withSteps._id,updatedAt:version.updatedAt,status:'reported'},{$set:{status:'verified'}})).matchedCount,0,'stale manager review cannot overwrite');
    // Saved work must exist in its own domain, be recent enough, and never widen portal roles.
    const assignedAt = new Date(Date.now() - 5000);
    const call = (kind,key,assignee,role) => checkWorkRecord({kind,key,assignee:String(assignee._id),role,assignedAt});
    const visitor = await Lead.create({leadId:'V-2026-0001',date:day,studentName:'Synthetic visitor',
      phones:[],notes:[{at:new Date(),by:staff._id,text:'Called with permission',outcome:'interested'}]});
    assert.equal((await call('visitor',visitor.leadId,staff,'staff')).record.match,'performed');
    assert.equal((await call('visitor',visitor.leadId,teacher,'staff')).status,'not-yours');
    assert.equal((await call('visitor',visitor.leadId,teacher,'teacher')).status,'private');
    await Lead.updateOne({_id:visitor._id},{$set:{doNotContact:true}});
    assert.equal((await call('visitor',visitor.leadId,staff,'staff')).status,'missing','opt-out cannot look like a completed call');

    const group=await CenterClassGroup.create({name:{bn:'পরীক্ষা',en:'Exam'},academicYear:2026,teachers:[teacher._id]});
    const exam=await CenterExam.create({name:{bn:'পরীক্ষা',en:'Exam'},type:'monthly',date:day,classGroups:[group._id],createdBy:staff._id});
    assert.equal((await call('exam',String(exam._id),staff,'exam_manager')).record.match,'performed');
    const afterReassignment = new Date(exam.createdAt.getTime() + 1);
    assert.equal((await checkWorkRecord({kind:'exam',key:String(exam._id),assignee:String(staff._id),role:'exam_manager',assignedAt:afterReassignment})).status,'not-yours','an old exam is not proof of a newly assigned task');
    assert.equal((await checkWorkRecord({kind:'exam',key:String(exam._id),assignee:String(staff._id),role:'admin',assignedAt:afterReassignment})).record.match,'saved','an admin may inspect older work but must explain manual confirmation');
    assert.equal((await call('exam',String(exam._id),teacher,'teacher')).status,'private');
    assert.equal((await call('marks',String(exam._id),teacher,'teacher')).status,'not-yours','exam existence alone is not saved marks');
    await CenterExamResult.create({exam:exam._id,student:new mongoose.Types.ObjectId(),classGroup:group._id,marks:[],recordedBy:teacher._id});
    const marks=await call('marks',String(exam._id),teacher,'teacher');
    assert.equal(marks.record.match,'performed');
    assert.equal(workRecordHref('marks',marks.record,'teacher'),`/teacher/exams/${exam._id}`);
    const another=await makeUser('Other teacher','teacher');
    assert.equal((await call('marks',String(exam._id),another,'teacher')).status,'not-yours','another teacher cannot borrow a result');
    await CenterExam.updateOne({_id:exam._id},{$set:{deletedAt:new Date()}});
    assert.equal((await call('marks',String(exam._id),teacher,'teacher')).status,'missing','binned exams invalidate a link');

    const studentId=new mongoose.Types.ObjectId();
    const receipt=await CenterPayment.create({student:studentId,classGroupAtPayment:group._id,type:'monthly',academicYear:2026,
      month:12,amount:500,receiptNo:'SYNTH-RECEIPT-1',paidOn:day,receivedBy:owner._id,groupId:'cash-1'});
    assert.equal((await call('fee',receipt.receiptNo,staff,'staff')).status,'private','front desk cannot enumerate payments');
    assert.equal((await call('fee',receipt.receiptNo,staff,'admin')).record.match,'saved','admin sees a valid receipt but not proof staff collected it');
    const second=await CenterPayment.create({student:new mongoose.Types.ObjectId(),classGroupAtPayment:group._id,type:'monthly',academicYear:2026,
      month:12,amount:500,receiptNo:'SYNTH-RECEIPT-1',paidOn:day,receivedBy:owner._id,groupId:'cash-2'});
    assert.equal((await call('fee',receipt.receiptNo,staff,'admin')).status,'ambiguous','receipt number must not guess another family');
    await CenterPayment.updateOne({_id:second._id},{$set:{status:'void'}});
    assert.equal((await call('fee',String(receipt._id),staff,'admin')).status,'ok');
    await CenterPayment.updateOne({_id:receipt._id},{$set:{status:'void'}});
    assert.equal((await call('fee',String(receipt._id),staff,'admin')).status,'missing','void payment invalidates proof');

    const routine=await DailyRoutine.create({date:day,classGroup:group._id,shift:'morning',createdBy:owner._id});
    assert.equal((await call('routine',String(routine._id),staff,'staff')).status,'private');
    const routineProof=await call('routine',String(routine._id),staff,'admin');
    assert.equal(routineProof.record.match,'saved');
    assert.match(workRecordHref('routine',routineProof.record,'admin'),/classId=.*&shift=morning/);
    // A repeating task comes back once, after it was reported, on its next day and as new work.
    const at = (iso) => new Date(`${iso}T01:00:00+06:00`);
    const weekly = await WorkTask.create({title:'Count the books',assignee:staff._id,assignedBy:owner._id,dueDay:'2027-01-01',status:'open',kind:'other',repeat:'weekly',steps:[{label:'Shelf',doneAt:new Date()}]});
    assert.deepEqual(await repeatTasks(at('2027-01-08')),{made:0,skipped:0},'an unfinished one stays the only one');
    await WorkTask.updateOne({_id:weekly._id},{$set:{status:'reported',note:'done'}});
    assert.deepEqual(await repeatTasks(at('2027-01-07')),{made:0,skipped:0},'its day has not come');
    const twice = await Promise.all([repeatTasks(at('2027-01-08')),repeatTasks(at('2027-01-08'))]);
    assert.equal(twice[0].made+twice[1].made,1,'two runs make one copy');
    const copies = await WorkTask.find({title:'Count the books'}).sort({dueDay:1}).lean();
    assert.deepEqual(copies.map(t=>[t.dueDay,t.status,t.repeat,t.note,!!t.steps[0].doneAt]),[['2027-01-01','reported','','done',true],['2027-01-08','open','weekly','',false]]);
    await WorkTask.updateOne({_id:copies[1]._id},{$set:{status:'verified'}});
    await User.updateOne({_id:staff._id},{$set:{active:false}});
    assert.deepEqual(await repeatTasks(at('2027-01-15')),{made:0,skipped:1},'nobody works for a closed login');
    await User.updateOne({_id:staff._id},{$set:{active:true}});
    await WorkTask.updateOne({_id:copies[1]._id},{$set:{archivedAt:new Date()}});
    assert.deepEqual(await repeatTasks(at('2027-01-15')),{made:0,skipped:0},'a removed task does not come back');
    console.log('Task isolation, repeats, role-safe record lookup, stale/ambiguous proof, review and archival passed.');
  } finally { await mongoose.disconnect(); await mongo.stop(); }
}
run().catch(error=>{console.error(error);process.exitCode=1});
