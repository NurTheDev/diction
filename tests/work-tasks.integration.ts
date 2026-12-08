// @ts-nocheck -- disposable MongoDB with synthetic accounts; no live coaching records.
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { preflight, testDbName } from './helpers/env-preflight';
import { User } from '../src/models/User';
import { WorkTask } from '../src/models/WorkTask';
import { myTaskBoard, adminTaskBoard, adminTaskPulse } from '../src/lib/work-task-board';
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
    console.log('Task isolation, priority, checklist, proof, overdue counts, review and archival passed.');
  } finally { await mongoose.disconnect(); await mongo.stop(); }
}
run().catch(error=>{console.error(error);process.exitCode=1});
