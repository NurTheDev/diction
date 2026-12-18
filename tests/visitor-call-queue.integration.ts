import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import mongoose from 'mongoose';
import {preflight,testDbName} from './helpers/env-preflight';
import {User} from '../src/models/User';
import {Lead} from '../src/models/Lead';
import {visitorCallQueue,recordVisitorCall} from '../src/lib/leads/leads';
const now=new Date('2026-12-06T12:00:00Z'),today='2026-12-06';
async function main(){
  await preflight({mongo:true,test:'Visitor call queue DB test'});
  const mongo=await MongoMemoryReplSet.create({replSet:{count:1}});
  await mongoose.connect(mongo.getUri(),{dbName:testDbName()});
  const prefix=`V-CALL-${randomBytes(4).toString('hex')}-`;
  let actor:mongoose.Types.ObjectId|undefined;
  try{
    const user=await User.create({name:'Call tester',email:`call-${randomBytes(6).toString('hex')}@example.test`,passwordHash:'x',role:'admin',active:true});actor=user._id;
    let index=0;
    const lead=async(name:string,day:string|null,status='new',doNotContact=false)=>Lead.create({leadId:`${prefix}${++index}`,date:today,studentName:name,phones:[{original:'01712345678',normalized:'01712345678'}],status,doNotContact,nextFollowUp:day});
    const [old,todayRow,blocked,closed,future,undated,admitted]=await Promise.all([
      lead('Old','2026-12-03'),lead('Today',today),lead('Blocked',today,'new',true),lead('Closed','2026-12-01','not_interested'),lead('Future','2026-12-07'),lead('No date',null),lead('Admitted','2026-12-02','admitted'),
    ]);
    const ids=async()=> (await visitorCallQueue(now)).map(r=>r.studentName);
    assert.deepEqual(await ids(),['Old','Today'],'Old promise comes first; blocked, closed and future excluded');
    assert.equal((await recordVisitorCall(String(old._id),'again',String(actor),now,'2026-12-06')).ok,false,'must choose a future day');
    assert.equal((await recordVisitorCall(String(blocked._id),'interested',String(actor),now)).ok,false,'sticky DNC cannot be called');
    assert.equal((await recordVisitorCall(String(closed._id),'interested',String(actor),now)).ok,false,'closed lead stays closed');
    assert.equal((await recordVisitorCall(String(future._id),'interested',String(actor),now)).ok,false,'not-due lead cannot be changed from call queue');
    assert.equal((await recordVisitorCall(String(undated._id),'interested',String(actor),now)).ok,false,'unscheduled visitor cannot be changed');
    assert.equal((await recordVisitorCall(String(admitted._id),'interested',String(actor),now)).ok,false,'admitted visitor cannot be reopened');
    assert.equal((await recordVisitorCall(String(old._id),'again',String(actor),now,'2026-12-08')).ok,true);
    assert.equal((await Lead.findById(old._id))?.nextFollowUp,'2026-12-08');
    assert.deepEqual(await ids(),['Today']);
    assert.equal((await recordVisitorCall(String(old._id),'again',String(actor),now,'2026-12-09')).ok,false,'double outcome refused');
    assert.equal((await recordVisitorCall(String(todayRow._id),'interested',String(actor),now)).ok,true);
    const interested=await Lead.findById(todayRow._id);
    assert.equal(interested?.status,'interested');assert.equal(interested?.nextFollowUp,null);
    assert.deepEqual(await ids(),[]);
    const reason=await lead('Reason',today);
    assert.equal((await recordVisitorCall(String(reason._id),'not_interested',String(actor),now,undefined,'x')).ok,false,'short reason refused');
    assert.equal((await recordVisitorCall(String(reason._id),'not_interested',String(actor),now,undefined,'No longer interested')).ok,true);
    const finished=await Lead.findById(reason._id);
    assert.equal(finished?.status,'not_interested');assert.equal(finished?.notes.at(-1)?.text,'No longer interested');
    assert.deepEqual(await ids(),[]);
    console.log('Visitor call DB passed: sorted due/overdue, safety exclusions, future reschedule, interested clears, reason and stale-write protection.');
  }finally{
    await Lead.deleteMany({leadId:{$regex:`^${prefix}`}});if(actor)await User.deleteOne({_id:actor});
    await mongoose.disconnect();await mongo.stop();
  }
}
main().catch(e=>{console.error(e);process.exitCode=1});
