// @ts-nocheck -- disposable Mongo replica-set fixture exercises old missing-shift records.
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {randomUUID} from 'node:crypto';
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import {preflight,testDbName} from './helpers/env-preflight';
import {CenterClassGroup,CenterExam,CenterExamAdmission,CenterExamParticipant,CenterExamResult} from '../src/models/CenterRecords';
import {registerExamOnlyDrafts,registerExamAdmissionsForNewDraft,replaceExamOnlyClass} from '../src/lib/exams/exam-only-roster';
import {saveCenterExamMarksBatch} from '../src/lib/center/exam-batch';

async function main(){
  const shared=process.env.TEST_MONGO_URI||'';
  if(shared&&process.env.CENTER_DATA_MODE!=='test')throw Error('A supplied MongoDB URI must be for a disposable test database (CENTER_DATA_MODE=test).');
  await preflight({mongo:!shared,test:'tests/exam-only-roster.integration.ts — requires a disposable MongoDB replica set'});
  const mongo=shared?{getUri:()=>shared,stop:async()=>{}}:await MongoMemoryReplSet.create({replSet:{count:1}});
  await mongoose.connect(mongo.getUri(),{dbName:testDbName()});
  const actor=new mongoose.Types.ObjectId();
  const tag=randomUUID().slice(0,8);
  let group,legacy,shifted,wrongShift,before,published,first,second,third,classless,mismatch;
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
    const guest=await CenterExamParticipant.findOne({exam:legacy._id,admission:first._id});
    const fraction=await saveCenterExamMarksBatch({examId:String(legacy._id),rows:[{
      studentId:String(guest!._id),version:-1,marks:[{subject:String(legacy.subjects[0]._id),obtained:6.5,absent:false}],
    }]},String(actor));
    assert.equal(fraction.saved,1,'a guest with a fractional score saves normally rather than only via the absent button');
    const guestResult=await CenterExamResult.findOne({exam:legacy._id,student:guest!._id}).lean();
    assert.equal(guestResult?.marks[0].obtained,6.5);
    assert.equal(guestResult?.total,6.5,'the stored total retains the half mark');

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

    // A legacy admission linked to a published result has no cohort saved. Attaching its
    // already-proven class/shift must preserve the marked row and its immutable result ID.
    classless=await CenterExamAdmission.create({requestId:randomUUID(),name:'Legacy marked',guardianPhone:'01712345676',
      plan:'one_time',amount:500,startMonth:'2026-12',admittedBy:actor});
    const marked=await CenterExamParticipant.create({exam:published._id,classGroup:group._id,admission:classless._id,
      name:classless.name,guardianPhone:classless.guardianPhone,roll:'7'});
    const savedResult=await CenterExamResult.create({exam:published._id,student:marked._id,classGroup:group._id,
      marks:[{subject:published.subjects[0]._id,obtained:48}],total:48,fullTotal:100,percentage:48,grade:'C',recordedBy:actor});
    const assign=async(row,shift)=>{
      const admission=await CenterExamAdmission.findById(row._id).lean();
      const session=await mongoose.startSession();
      try{await session.withTransaction(async()=>replaceExamOnlyClass(admission,String(group._id),shift,String(actor),session));}
      finally{await session.endSession()}
    };
    await assign(classless,'দুপুর');
    assert.equal(String((await CenterExamAdmission.findById(classless._id)).classGroup),String(group._id));
    assert.equal((await CenterExamAdmission.findById(classless._id)).examShift,'দুপুর');
    assert.equal(String((await CenterExamParticipant.findById(marked._id))._id),String(marked._id),'published participant keeps its ID and roll');
    assert.equal(String((await CenterExamResult.findById(savedResult._id)).student),String(marked._id),'published marks remain attached');
    assert.equal(await CenterExamParticipant.countDocuments({exam:legacy._id,admission:classless._id}),1,'newly eligible draft is filled');
    mismatch=await CenterExamAdmission.create({requestId:randomUUID(),name:'Different shift',guardianPhone:'01712345677',
      plan:'one_time',amount:500,startMonth:'2026-12',admittedBy:actor});
    await CenterExamParticipant.create({exam:wrongShift._id,classGroup:group._id,admission:mismatch._id,
      name:mismatch.name,guardianPhone:mismatch.guardianPhone});
    await assert.rejects(assign(mismatch,'দুপুর'),/COHORT_CONFLICT/,'a conflicting historical shift still cannot be moved');
    assert.equal((await CenterExamAdmission.findById(mismatch._id)).classGroup,undefined,'a refused correction does not guess a cohort');
    console.log('Exam-only roster integration: missing shift, date boundaries, idempotent repair, and safe class assignment without changing published marks passed.');
  }finally{
    if(group){
      const exams=[legacy,shifted,wrongShift,before,published].filter(Boolean).map(row=>row._id);
      await CenterExamResult.deleteMany({exam:{$in:exams}});
      await CenterExamParticipant.deleteMany({exam:{$in:exams}});
      await CenterExamAdmission.deleteMany({_id:{$in:[first,second,third,classless,mismatch].filter(Boolean).map(row=>row._id)}});
      await CenterExam.deleteMany({_id:{$in:exams}});
      await CenterClassGroup.deleteOne({_id:group._id}).setOptions({recycleAny:true});
    }
    await mongoose.disconnect();await mongo.stop();
  }
}
main().catch(error=>{console.error(error);process.exitCode=1});
