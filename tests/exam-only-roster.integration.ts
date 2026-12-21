// @ts-nocheck -- disposable Mongo replica-set fixture exercises old missing-shift records.
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {randomUUID} from 'node:crypto';
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import {preflight,testDbName} from './helpers/env-preflight';
import {CenterClassGroup,CenterExam,CenterExamAdmission,CenterExamParticipant} from '../src/models/CenterRecords';
import {registerExamOnlyDrafts,registerExamAdmissionsForNewDraft} from '../src/lib/exams/exam-only-roster';

async function main(){
  const shared=process.env.TEST_MONGO_URI||'';
  if(shared&&process.env.CENTER_DATA_MODE!=='test')throw Error('A supplied MongoDB URI must be for a disposable test database (CENTER_DATA_MODE=test).');
  await preflight({mongo:!shared,test:'tests/exam-only-roster.integration.ts — requires a disposable MongoDB replica set'});
  const mongo=shared?{getUri:()=>shared,stop:async()=>{}}:await MongoMemoryReplSet.create({replSet:{count:1}});
  await mongoose.connect(mongo.getUri(),{dbName:testDbName()});
  const actor=new mongoose.Types.ObjectId();
  const tag=randomUUID().slice(0,8);
  let group,legacy,shifted,wrongShift,before,published,first,second,third;
  try{
    await Promise.all([CenterExamParticipant.init(),CenterExamAdmission.init()]);
    group=await CenterClassGroup.create({name:{bn:`নমুনা ${tag}`,en:`Sample ${tag}`},academicYear:2026,active:true,shifts:['day']});
    const make=async(date:string,examShift:string,status='draft')=>CenterExam.create({name:{bn:`Test ${randomUUID().slice(0,6)}`},date,type:'monthly',classGroups:[group._id],examShift,status,
      subjects:[{name:{bn:'গণিত'},fullMarks:100,passMarks:33}],gradeBands:[{min:0,label:'F',point:0}],createdBy:actor});
    legacy=await make('2026-12-10','');
    await CenterExam.collection.updateOne({_id:legacy._id},{$unset:{examShift:1}});
    shifted=await make('2026-12-11','দুপুর');
    wrongShift=await make('2026-12-12','সকাল');
    before=await make('2026-11-30','');
    published=await make('2026-12-13','','published');
    const admit=async(phone:string)=>CenterExamAdmission.create({requestId:randomUUID(),name:`Guest ${phone}`,guardianPhone:phone,
      plan:'one_time',amount:500,startMonth:'2026-12',classGroup:group._id,examShift:'দুপুর',admittedBy:actor});
    first=await admit('01712345678');
    const session=await mongoose.startSession();
    try{await session.withTransaction(async()=>{
      await registerExamOnlyDrafts(first,String(actor),session);
    })}finally{await session.endSession()}
    for(const exam of [legacy,shifted])assert.equal(await CenterExamParticipant.countDocuments({exam:exam._id,admission:first._id}),1,
      'automatic registration includes a legacy class-wide exam and the matching shifted exam');
    for(const exam of [wrongShift,before,published])assert.equal(await CenterExamParticipant.countDocuments({exam:exam._id,admission:first._id}),0,
      'other shift, before start month and published exams stay excluded');

    // Simulate an existing exam-only admission saved before a registration repair was available.
    second=await admit('01712345679');
    const repair=async()=>{
      const session=await mongoose.startSession();
      try{return await session.withTransaction(async()=>registerExamAdmissionsForNewDraft(
        {_id:legacy._id,date:legacy.date,classGroups:legacy.classGroups,examShift:undefined},String(actor),session));}
      finally{await session.endSession()}
    };
    assert.equal(await repair(),1,'a missing eligible participant is added to an existing draft');
    assert.equal(await repair(),0,'the repair is idempotent');
    assert.equal(await CenterExamParticipant.countDocuments({exam:legacy._id,admission:second._id}),1);
    assert.equal(await CenterExamParticipant.countDocuments({exam:legacy._id,admission:first._id}),1,'existing roster entry is untouched');
    third=await admit('01712345670');
    const unlinked=await CenterExamParticipant.create({exam:legacy._id,classGroup:group._id,name:third.name,
      guardianPhone:third.guardianPhone,roll:'12'});
    assert.equal(await repair(),0,'a matching older participant is linked, not duplicated');
    assert.equal(String((await CenterExamParticipant.findById(unlinked._id)).admission),String(third._id));
    assert.equal((await CenterExamParticipant.findById(unlinked._id)).roll,'12','older participant ID and roll remain unchanged');
    console.log('Exam-only roster integration: missing class-wide shift, date/shift/published boundaries, repair, legacy row preservation and idempotence passed.');
  }finally{
    if(group){
      const exams=[legacy,shifted,wrongShift,before,published].filter(Boolean).map(row=>row._id);
      await CenterExamParticipant.deleteMany({exam:{$in:exams}});
      await CenterExamAdmission.deleteMany({_id:{$in:[first,second,third].filter(Boolean).map(row=>row._id)}});
      await CenterExam.deleteMany({_id:{$in:exams}});
      await CenterClassGroup.deleteOne({_id:group._id}).setOptions({recycleAny:true});
    }
    await mongoose.disconnect();await mongo.stop();
  }
}
main().catch(error=>{console.error(error);process.exitCode=1});
