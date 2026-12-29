import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import mongoose from 'mongoose';
import {preflight,testDbName} from './helpers/env-preflight';
import {User} from '../src/models/User';
import {Lead} from '../src/models/Lead';
import {WorkTask} from '../src/models/WorkTask';
import {visitorCallQueue,visitorCallsDue,recordVisitorCall} from '../src/lib/leads/leads';
import {bookedCallsToFollowUps} from '../src/lib/leads/booked-calls';
import {teacherVisitorMode} from '../src/lib/leads/visitor-teachers';
const now=new Date('2026-12-06T12:00:00Z'),today='2026-12-06';
async function main(){
  await preflight({mongo:true,test:'Visitor call queue DB test'});
  const mongo=await MongoMemoryReplSet.create({replSet:{count:1}});
  await mongoose.connect(mongo.getUri(),{dbName:testDbName()});
  const prefix=`V-CALL-${randomBytes(4).toString('hex')}-`;
  let actor:mongoose.Types.ObjectId|undefined;const teachers:unknown[]=[];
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
    // A teacher: permission, or visitor work that is still open, and nothing beyond it.
    const teacher=async(name:string,featurePermissions?:Record<string,string>)=>{const row=await User.create({name,email:`${name}-${randomBytes(5).toString('hex')}@example.test`,passwordHash:'x',role:'teacher',active:true,...(featurePermissions?{featurePermissions}:{})});teachers.push(row._id);return row};
    const [plain,granted,reader,tasked]=await Promise.all([teacher('plain'),teacher('granted',{visitors:'write'}),teacher('reader',{visitors:'read'}),teacher('tasked')]);
    const mode=async(id:unknown)=>{const row=await User.findById(id).lean<{featurePermissions?:Record<string,'none'|'read'|'write'>}>();return teacherVisitorMode({id:String(id),featurePermissions:row?.featurePermissions as never})};
    const work=(assignee:unknown,kind='visitor')=>WorkTask.create({title:'Call visitors',kind,assignee,assignedBy:actor,dueDay:today});
    assert.deepEqual([await mode(plain._id),await mode(granted._id),await mode(reader._id),await mode(tasked._id)],['none','write','read','none'],'nothing opens by itself');
    await work(tasked._id,'other');assert.equal(await mode(tasked._id),'none','another kind of work does not open visitors');
    const task=await work(tasked._id);assert.equal(await mode(tasked._id),'write','assigned visitor work opens the calls');
    await work(reader._id);assert.equal(await mode(reader._id),'read','a level chosen by hand is not widened by work');
    // A visitor with no call day, or called early: recorded against the day the caller saw.
    assert.equal((await recordVisitorCall(String(undated._id),'again',String(granted._id),now,'2026-12-10',undefined,{due:null})).ok,true);
    assert.equal((await Lead.findById(undated._id))?.nextFollowUp,'2026-12-10');
    assert.equal((await recordVisitorCall(String(undated._id),'interested',String(granted._id),now,undefined,undefined,{due:null})).ok,false,'a stale tab changes nothing');
    assert.equal((await recordVisitorCall(String(blocked._id),'interested',String(granted._id),now,undefined,undefined,{due:today})).ok,false,'do-not-contact stays closed');
    assert.equal((await recordVisitorCall(String(admitted._id),'interested',String(granted._id),now,undefined,undefined,{due:'2026-12-02'})).ok,false,'admitted stays admitted');
    assert.equal(await visitorCallsDue(now),(await visitorCallQueue(now)).length);
    // A call booked on the old Call schedule page becomes a follow-up once: the earlier day wins, its time and note are kept.
    const booking=(day:string,note='',status='scheduled')=>({day,time:'17:30',scheduledAt:new Date(`${day}T17:30:00+06:00`),assignedTo:actor,note,status,createdBy:actor});
    const booked=async(name:string,follow:string|null,call:object)=>{const row=await lead(name,follow);await Lead.updateOne({_id:row._id},{$push:{callAppointments:call}});return row._id};
    const [noDay,laterDay,earlierDay,called]=[await booked('B1',null,booking('2026-12-08','Ask about fees')),await booked('B2','2026-12-20',booking('2026-12-08')),
      await booked('B3','2026-12-07',booking('2026-12-08')),await booked('B4',null,booking('2026-12-08','','done'))];
    assert.equal(await bookedCallsToFollowUps(now),3);
    assert.deepEqual(await Promise.all([noDay,laterDay,earlierDay,called].map(async id=>(await Lead.findById(id))?.nextFollowUp)),['2026-12-08','2026-12-08','2026-12-07',null]);
    const kept=await Lead.findById(noDay);
    assert.equal(kept?.notes.at(-1)?.text,'2026-12-08 17:30 · Ask about fees');assert.equal(kept?.callAppointments.length,1,'the booking stays on the record');
    assert.equal(await bookedCallsToFollowUps(now),0,'only once');
    await WorkTask.updateOne({_id:task._id},{$set:{status:'verified'}});assert.equal(await mode(tasked._id),'none','finished work closes the access');
    console.log('Visitor call DB passed: sorted due/overdue, safety exclusions, future reschedule, interested clears, reason and stale-write protection.');
  }finally{
    await Lead.deleteMany({leadId:{$regex:`^${prefix}`}});await WorkTask.deleteMany({assignee:{$in:teachers}});await User.deleteMany({_id:{$in:[actor,...teachers]}});
    await mongoose.disconnect();await mongo.stop();
  }
}
main().catch(e=>{console.error(e);process.exitCode=1});
