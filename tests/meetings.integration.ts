/** #21 · Meeting booking against a real MongoDB: scope, the two-parent race, cancel, recycle bin. */
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {readFileSync} from 'node:fs';
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import {preflight,testDbName} from './helpers/env-preflight';
import {CenterClassGroup,CenterStudent} from '../src/models/CenterRecords';
import {CenterMeeting} from '../src/models/CenterMeeting';
import {databaseName} from '../src/lib/center/data-mode';
import {bookMeeting,cancelMeeting,parentMeetings,teacherMeetings} from '../src/lib/meetings/data';
import {softDelete} from '../src/lib/admin/recycle';
import {meetingSlotSchema} from '../src/schemas/meeting';

async function run(){
  await preflight({mongo:true,test:'tests/meetings.integration.ts — needs a MongoDB'});
  const shared=process.env.TEST_MONGO_URI||null;
  const mongo=shared?{getUri:()=>shared,stop:async()=>{}}:await MongoMemoryReplSet.create({replSet:{count:1}});
  await mongoose.connect(mongo.getUri(),{dbName:testDbName()});
  Object.assign((globalThis as unknown as {mongooseCache:object}).mongooseCache,{conn:mongoose,promise:Promise.resolve(mongoose),dbName:databaseName()});
  try{
    const parsed=meetingSlotSchema.parse({date:'2026-12-20',time:'16:30',minutes:'20',place:''});
    assert.equal(parsed.startAt.toISOString(),'2026-12-20T10:30:00.000Z','the form time is Dhaka time');
    assert.equal(meetingSlotSchema.safeParse({date:'2026-12-20',time:'25:00'}).success,false);

    const teacherA=new mongoose.Types.ObjectId(),teacherB=new mongoose.Types.ObjectId();
    const p1=String(new mongoose.Types.ObjectId()),p2=String(new mongoose.Types.ObjectId());
    const mine=await CenterClassGroup.create({name:{bn:'অষ্টম',en:'Eight'},academicYear:2026,active:true,teachers:[teacherA]});
    const other=await CenterClassGroup.create({name:{bn:'নবম',en:'Nine'},academicYear:2026,active:true,teachers:[teacherB]});
    const base={guardianName:'G',admissionDate:'2026-01-01',startMonth:{year:2026,month:1},feeHistory:[{effectiveFrom:{year:2026,month:1},amount:1000}]};
    const s1=await CenterStudent.create({...base,studentId:'M-1',name:{bn:'এক',en:'One'},roll:'1',guardianPhone:'01711000001',classGroup:mine._id});
    const s2=await CenterStudent.create({...base,studentId:'M-2',name:{bn:'দুই',en:'Two'},roll:'2',guardianPhone:'01711000002',classGroup:mine._id});
    const s3=await CenterStudent.create({...base,studentId:'M-3',name:{bn:'তিন',en:'Three'},roll:'1',guardianPhone:'01711000003',classGroup:other._id});
    const later=new Date(Date.now()+2*86400000),past=new Date(Date.now()-3600000);
    const slot=await CenterMeeting.create({teacher:teacherA,teacherName:'A',startAt:later});
    const gone=await CenterMeeting.create({teacher:teacherA,teacherName:'A',startAt:past});
    const theirs=await CenterMeeting.create({teacher:teacherB,teacherName:'B',startAt:later});

    const view=await parentMeetings(p1,[String(s1._id)],'en');
    assert.deepEqual(view[0].slots.map(s=>s.id),[String(slot._id)],"a parent sees only future free slots of their child's teacher");
    assert.equal(await bookMeeting(p1,[String(s1._id)],String(theirs._id),String(s1._id),'en'),'invalid',"another class's teacher cannot be booked");
    assert.equal(await bookMeeting(p1,[String(s1._id)],String(slot._id),String(s3._id),'en'),'invalid','only your own child');
    assert.equal(await bookMeeting(p1,[String(s1._id)],String(gone._id),String(s1._id),'en'),'taken','a past slot cannot be booked');

    const race=await Promise.all([bookMeeting(p1,[String(s1._id)],String(slot._id),String(s1._id),'en'),bookMeeting(p2,[String(s2._id)],String(slot._id),String(s2._id),'en')]);
    assert.deepEqual([...race].sort(),['booked','taken'],'two parents racing for one slot: exactly one wins');
    const winner=race[0]==='booked'?p1:p2,loser=winner===p1?p2:p1,loserChild=winner===p1?s2:s1;
    assert.deepEqual((await parentMeetings(loser,[String(loserChild._id)],'en'))[0].slots,[],'a booked slot disappears for everyone else');
    assert.equal((await parentMeetings(winner,[String((winner===p1?s1:s2)._id)],'en'))[0].slots[0].mine,true);
    assert.equal((await teacherMeetings(String(teacherA))).find(s=>s.id===String(slot._id))!.booked,true,'the teacher sees it booked');

    assert.equal(await cancelMeeting(loser,String(slot._id)),false,"a parent cannot cancel someone else's booking");
    assert.equal(await cancelMeeting(winner,String(slot._id)),true);
    assert.equal((await parentMeetings(loser,[String(loserChild._id)],'en'))[0].slots.length,1,'cancelled slot opens again');

    assert.equal((await softDelete('meeting',String(slot._id),String(teacherA))).status,'ok','removal goes to the bin');
    assert.deepEqual((await parentMeetings(p1,[String(s1._id)],'en'))[0].slots,[],'a binned slot disappears');
    assert.ok(await CenterMeeting.collection.findOne({_id:slot._id}),'and is still stored for restore');

    const actions=readFileSync('src/actions/meetings.ts','utf8');
    assert.ok(actions.includes("String(doc.teacher) !== me.id"),'a teacher removes only their own slot');
    assert.ok(actions.includes("softDelete('meeting'")&&!/deleteOne|deleteMany|findByIdAndDelete/.test(actions),'no hard delete');
    console.log('Meetings (DB): parents see and book only their child\'s teachers; two parents racing get one booking; cancel reopens; removal goes to the recycle bin.');
  }finally{await mongoose.disconnect();await mongo.stop();}
}
run().catch(error=>{console.error(error);process.exit(1)});
