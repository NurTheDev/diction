/** #13 · Homework against a real MongoDB: teacher scope, roster, portal view, recycle bin. */
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {readFileSync} from 'node:fs';
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import {preflight,testDbName} from './helpers/env-preflight';
import {CenterClassGroup,CenterStudent} from '../src/models/CenterRecords';
import {CenterHomework} from '../src/models/CenterHomework';
import {databaseName} from '../src/lib/center/data-mode';
import {homeworkForStudents,homeworkRoster,teacherHomework,teacherClasses} from '../src/lib/homework/data';
import {softDelete} from '../src/lib/admin/recycle';

async function run(){
  await preflight({mongo:true,test:'tests/homework.integration.ts — needs a MongoDB'});
  const shared=process.env.TEST_MONGO_URI||null;
  const mongo=shared?{getUri:()=>shared,stop:async()=>{}}:await MongoMemoryReplSet.create({replSet:{count:1}});
  await mongoose.connect(mongo.getUri(),{dbName:testDbName()});
  Object.assign((globalThis as unknown as {mongooseCache:object}).mongooseCache,{conn:mongoose,promise:Promise.resolve(mongoose),dbName:databaseName()});
  try{
    const teacherA=new mongoose.Types.ObjectId(),teacherB=new mongoose.Types.ObjectId();
    const mine=await CenterClassGroup.create({name:{bn:'অষ্টম',en:'Eight'},academicYear:2026,active:true,teachers:[teacherA]});
    const other=await CenterClassGroup.create({name:{bn:'নবম',en:'Nine'},academicYear:2026,active:true,teachers:[teacherB]});
    const base={guardianName:'G',admissionDate:'2026-01-01',startMonth:{year:2026,month:1},feeHistory:[{effectiveFrom:{year:2026,month:1},amount:1000}]};
    const s1=await CenterStudent.create({...base,studentId:'H-1',name:{bn:'এক',en:'One'},roll:'1',guardianPhone:'01711000001',classGroup:mine._id});
    const s2=await CenterStudent.create({...base,studentId:'H-2',name:{bn:'দুই',en:'Two'},roll:'2',guardianPhone:'01711000002',classGroup:mine._id});
    const s3=await CenterStudent.create({...base,studentId:'H-3',name:{bn:'তিন',en:'Three'},roll:'1',guardianPhone:'01711000003',classGroup:other._id});
    const soon=new Date(Date.now()+3*86400000).toISOString().slice(0,10),old=new Date(Date.now()-40*86400000).toISOString().slice(0,10);
    const hw=await CenterHomework.create({classGroup:mine._id,title:'Chapter 3',dueDate:soon,createdBy:teacherA,createdByName:'A',submitted:[s1._id]});
    await CenterHomework.create({classGroup:mine._id,title:'Old work',dueDate:old,createdBy:teacherA});
    const theirs=await CenterHomework.create({classGroup:other._id,title:'Not yours',dueDate:soon,createdBy:teacherB});

    assert.deepEqual((await teacherClasses(String(teacherA),'en')).map(c=>c.name),['Eight'],'a teacher is offered only their own classes');
    assert.deepEqual((await teacherHomework(String(teacherA),'en')).map(h=>h.title).sort(),['Chapter 3','Old work'],'a teacher sees only their classes');
    assert.equal(await homeworkRoster(String(theirs._id),String(teacherA),'en'),null,"another class's homework is not found");
    const roster=(await homeworkRoster(String(hw._id),String(teacherA),'en'))!;
    assert.deepEqual(roster.students.map(s=>[s.name,s.done]),[['One',true],['Two',false]],'roster: own class, ticks kept');

    const view=await homeworkForStudents([String(s1._id),String(s3._id)],'en');
    assert.deepEqual(view.find(v=>v.name==='One')!.items.map(i=>[i.title,i.done]),[['Chapter 3',true]],'student sees own class, recent only, marked done');
    assert.deepEqual(view.find(v=>v.name==='Three')!.items.map(i=>i.title),['Not yours'],'each child sees their own class');
    assert.equal((await homeworkForStudents([String(s2._id)],'en'))[0].items[0].done,false);

    assert.equal((await softDelete('homework',String(hw._id),String(teacherA))).status,'ok','removal goes to the bin');
    assert.deepEqual((await homeworkForStudents([String(s1._id)],'en'))[0].items,[],'a binned homework disappears from the portal');
    assert.ok(await CenterHomework.collection.findOne({_id:hw._id}),'and is still stored for restore');

    const actions=readFileSync('src/actions/homework.ts','utf8');
    assert.ok((actions.match(/me\.classes\.includes/g)||[]).length>=3,'every write checks the teacher owns the class');
    assert.ok(actions.includes("softDelete('homework'")&&!/deleteOne|deleteMany|findByIdAndDelete/.test(actions),'no hard delete');
    console.log('Homework (DB): teachers see and write only their own classes; the roster keeps ticks; students and parents see their class\'s recent work marked done; removal goes to the recycle bin.');
  }finally{await mongoose.disconnect();await mongo.stop();}
}
run().catch(error=>{console.error(error);process.exit(1)});
