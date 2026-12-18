/** #48 · Voice notes: limits, teacher scope, parent scope, mic policy, recycle bin with the audio purged. */
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {readFileSync} from 'node:fs';
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import {preflight,testDbName} from './helpers/env-preflight';
import {databaseName} from '../src/lib/center/data-mode';
import '../src/lib/db';
import {CenterClassGroup,CenterStudent} from '../src/models/CenterRecords';
import {CenterVoiceNote} from '../src/models/CenterVoiceNote';
import {acceptableAudio,acceptableDuration,VOICE_MAX_BYTES} from '../src/lib/voice-notes/rules';
import {teacherOwnsStudent,teacherStudents,voiceNotesFor} from '../src/lib/voice-notes/data';
import {recycleRegistry,softDelete} from '../src/lib/admin/recycle';

async function run(){
  assert.equal(acceptableAudio('audio/webm;codecs=opus',50_000),'ok');
  assert.equal(acceptableAudio('audio/mp4',50_000),'ok','Safari records mp4');
  assert.equal(acceptableAudio('video/webm',50_000),'type');
  assert.equal(acceptableAudio('text/html',50_000),'type');
  assert.equal(acceptableAudio('audio/webm',VOICE_MAX_BYTES+1),'size');
  assert.equal(acceptableAudio('audio/webm',0),'empty');
  assert.ok(acceptableDuration(59.4)&&acceptableDuration(61.9));
  assert.ok(!acceptableDuration(63)&&!acceptableDuration(undefined)&&!acceptableDuration(0),'length is Cloudinary\'s measurement, capped');
  const route=readFileSync('src/app/api/teacher/voice-notes/route.ts','utf8');
  assert.ok(route.includes("getPortalUser('teacher')")&&route.includes('sameOrigin(request)')&&route.includes('checkRateLimit(')&&route.includes('teacherOwnsStudent('),'teacher only, same origin, rate-limited, own students only');
  assert.ok(route.includes('acceptableDuration(uploaded.duration)')&&route.includes('uploader.destroy'),'a too-long upload is destroyed');
  assert.ok(readFileSync('next.config.ts','utf8').includes('microphone=(self)'),'the site may ask for its own microphone');
  assert.deepEqual(recycleRegistry.find(d=>d.kind==='voiceNote')!.assets!({publicId:'dictioncoaching/voice-notes/x'} as never),[{publicId:'dictioncoaching/voice-notes/x',resource:'video'}],'purge destroys the audio');

  await preflight({mongo:true,test:'tests/voice-notes.integration.ts — needs a MongoDB'});
  const shared=process.env.TEST_MONGO_URI||null;
  const mongo=shared?{getUri:()=>shared,stop:async()=>{}}:await MongoMemoryReplSet.create({replSet:{count:1}});
  await mongoose.connect(mongo.getUri(),{dbName:testDbName()});
  Object.assign((globalThis as unknown as {mongooseCache:object}).mongooseCache,{conn:mongoose,promise:Promise.resolve(mongoose),dbName:databaseName()});
  try{
    const teacher=new mongoose.Types.ObjectId();
    const mine=await CenterClassGroup.create({name:{bn:'অষ্টম',en:'Eight'},academicYear:2026,active:true,teachers:[teacher]});
    const other=await CenterClassGroup.create({name:{bn:'নবম',en:'Nine'},academicYear:2026,active:true,teachers:[]});
    const base={guardianName:'G',admissionDate:'2026-01-01',startMonth:{year:2026,month:1},feeHistory:[{effectiveFrom:{year:2026,month:1},amount:1000}]};
    const s1=await CenterStudent.create({...base,studentId:'V-1',name:{bn:'এক',en:'One'},roll:'1',guardianPhone:'01711000001',classGroup:mine._id});
    const s2=await CenterStudent.create({...base,studentId:'V-2',name:{bn:'দুই',en:'Two'},roll:'1',guardianPhone:'01711000002',classGroup:other._id});
    assert.deepEqual((await teacherStudents(String(teacher),'en')).map(g=>[g.name,g.students.map(s=>s.name)]),[['Eight',['One']]],'the picker offers only own classes');
    assert.ok(await teacherOwnsStudent(String(teacher),String(s1._id)));
    assert.equal(await teacherOwnsStudent(String(teacher),String(s2._id)),null,"another class's student is refused");
    const note=await CenterVoiceNote.create({student:s1._id,classGroup:mine._id,teacher,teacherName:'T',url:'https://res.cloudinary.com/x/video/upload/a.webm',publicId:'a',seconds:20,bytes:1000});
    await assert.rejects(CenterVoiceNote.create({student:s1._id,classGroup:mine._id,teacher,url:'https://evil.example/a.webm',publicId:'b',seconds:20,bytes:1000}),'only Cloudinary audio is stored');
    const view=await voiceNotesFor([String(s1._id),String(s2._id)],'en');
    assert.deepEqual(view.map(c=>[c.name,c.notes.length]),[['One',1],['Two',0]],"each child sees only their own notes");
    assert.equal((await softDelete('voiceNote',String(note._id),String(teacher))).status,'ok');
    assert.equal((await voiceNotesFor([String(s1._id)],'en'))[0].notes.length,0,'a binned note disappears');
    console.log('Voice notes (DB): audio type, size and measured length are checked; teachers reach only their own students; parents hear only their own child; removal goes to the bin and the purge destroys the audio.');
  }finally{await mongoose.disconnect();await mongo.stop();}
}
run().catch(error=>{console.error(error);process.exit(1)});
