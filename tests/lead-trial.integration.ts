// @ts-nocheck -- MongoDB integration: fixtures and deliberately varied Mongoose document shapes.
/** Multi-day trial document links and admission rollback on a disposable replica set.
 * Run with TEST_MONGO_URI (a replica set) or a locally available mongodb-memory-server binary.
 * This exercises the persistence contract; server-action authorization needs an authenticated app test.
 */
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import {preflight,testDbName} from './helpers/env-preflight';
import {Lead} from '../src/models/Lead';
import {LeadTrial} from '../src/models/LeadTrial';
import {CenterClassGroup,CenterStudent} from '../src/models/CenterRecords';
import {User} from '../src/models/User';
import {Batch,Student} from '../src/models/Academic';
import {ContactMessage} from '../src/models/Intake';

async function run(){
  const shared=process.env.TEST_MONGO_URI||null;
  await preflight({mongo:!shared,test:'tests/lead-trial.integration.ts — requires a MongoDB replica set'});
  const mongo=shared?{getUri:()=>shared,stop:async()=>{}}:await MongoMemoryReplSet.create({replSet:{count:1}});
  await mongoose.connect(mongo.getUri(),{dbName:testDbName()});
  const suffix=new mongoose.Types.ObjectId().toHexString().slice(-12);
  const group=await CenterClassGroup.create({name:{bn:'পরীক্ষা',en:'Trial test'},academicYear:2026,active:true});
  const actor=await User.create({name:'Trial test',role:'admin',active:true,passwordHash:'not-a-real-login'});
  const batch=await Batch.create({titleBn:'ট্রায়াল ব্যাচ',titleEn:'Trial batch',grade:'8',classGroup:group._id,trialWeekdays:[1,3,5],trialStart:'16:00',trialEnd:'17:30',teacher:actor._id,teachers:[actor._id],active:true});
  const visitor=await Lead.create({leadId:`V-TRIAL-${suffix}`,date:'2026-12-06',studentName:'Trial learner',phones:[{original:'01712345678',normalized:'01712345678'}]});
  const days=['2026-12-07','2026-12-09','2026-12-11'].map(date=>({date,present:true,staffFeedback:{liked:true,comment:'Good',respondent:'staff',at:new Date(),by:actor._id}}));
  const trial=await LeadTrial.create({lead:visitor._id,classGroup:group._id,batch:batch._id,trialStart:'16:00',trialEnd:'17:30',days,status:'ready',createdBy:actor._id});
  const studentIds=[];
  try{
    await User.init();await CenterStudent.init();await LeadTrial.init();await Student.init();
    const request=await ContactMessage.create({reference:`MSG-TRIAL-${suffix}`,name:'Trial learner',phone:'01712345678',message:'Please call',kind:'trial_request',trialGrade:'8',trialNote:'Please call',consent:true});
    assert.equal((await ContactMessage.findById(request._id)).kind,'trial_request','public trial request is marked in the Messages collection');
    await ContactMessage.deleteOne({_id:request._id}).setOptions({recycleAny:true});
    assert.equal(await Student.countDocuments({batches:batch._id}),0,'trial visits do not enroll a student');
    await Lead.updateOne({_id:visitor._id,trialProgram:null},{$set:{trialProgram:trial._id,status:'interested'}});
    await assert.rejects(LeadTrial.create({lead:visitor._id,classGroup:group._id,days,createdBy:actor._id}),e=>e.code===11000,'one visitor has at most one trial');
    const original=await User.create({name:'Existing student',role:'student',email:`trial-${suffix}@example.test`,passwordHash:'x'});
    async function enroll(studentId,email){
      const session=await mongoose.startSession();
      try{
        await session.withTransaction(async()=>{
          const [student]=await CenterStudent.create([{studentId,name:{bn:'পরীক্ষার্থী',en:'Trial learner'},classGroup:group._id,startMonth:{year:2026,month:12},feeHistory:[{effectiveFrom:{year:2026,month:12},amount:900}]}],{session});
          const [account]=await User.create([{name:'Trial learner',role:'student',active:true,passwordHash:'x',email,loginId:studentId.toLowerCase(),centerStudent:student._id,mustChangePassword:true}],{session});
          await Student.create([{user:account._id,grade:batch.grade,school:'',batches:[trial.batch]}],{session});
          await CenterStudent.updateOne({_id:student._id},{$set:{portalAccount:account._id}},{session});
          const moved=await Lead.updateOne({_id:visitor._id,student:null,trialProgram:trial._id},{$set:{student:student._id,status:'admitted'}},{session});
          const finished=await LeadTrial.updateOne({_id:trial._id,lead:visitor._id,status:'ready',student:null},{$set:{status:'enrolled',student:student._id}},{session});
          if(moved.matchedCount!==1||finished.matchedCount!==1)throw Error('TRIAL_CHANGED');
          studentIds.push(student._id);
        });
      }finally{await session.endSession()}
    }
    await assert.rejects(enroll(`DC-TRIAL-${suffix}-1`,`trial-${suffix}@example.test`),e=>e.code===11000,'duplicate email aborts the full transaction');
    assert.equal(await CenterStudent.countDocuments({studentId:`DC-TRIAL-${suffix}-1`}),0,'no orphaned student from a failed account');
    assert.equal((await LeadTrial.findById(trial._id)).status,'ready');
    assert.equal(await Student.countDocuments({batches:batch._id}),0,'account collision rolls back the teaching enrollment too');
    assert.equal((await Lead.findById(visitor._id)).student,null);
    await enroll(`DC-TRIAL-${suffix}-2`,`new-${suffix}@example.test`);
    const finished=await LeadTrial.findById(trial._id),lead=await Lead.findById(visitor._id);
    assert.equal(finished.status,'enrolled');
    assert.equal(String(finished.student),String(lead.student));
    assert.equal((await CenterStudent.findById(lead.student)).portalAccount.toString(),(await User.findOne({centerStudent:lead.student}))._id.toString());
    assert.equal(await Student.countDocuments({batches:batch._id}),1,'admission joins the same teaching batch exactly once');
    await assert.rejects(enroll(`DC-TRIAL-${suffix}-3`,`later-${suffix}@example.test`),/TRIAL_CHANGED/,'a second admission cannot claim the same visitor');
    assert.equal(await CenterStudent.countDocuments({studentId:`DC-TRIAL-${suffix}-3`}),0,'second submission rolls back account and student');
    assert.equal(await Student.countDocuments({batches:batch._id}),1,'a second attempt cannot duplicate the batch enrollment');
    console.log('Trial integration: unique trial, atomic visitor/trial/student/login links, rollback on account collision and duplicate admission.');
    await User.deleteOne({_id:original._id});
  }finally{
    await Student.deleteMany({batches:batch._id});
    await User.deleteMany({centerStudent:{$in:studentIds}});
    await CenterStudent.deleteMany({_id:{$in:studentIds}});
    await LeadTrial.deleteOne({_id:trial._id});
    await Lead.deleteOne({_id:visitor._id}).setOptions({recycleAny:true});
    await Batch.deleteOne({_id:batch._id});
    await User.deleteOne({_id:actor._id});
    await CenterClassGroup.deleteOne({_id:group._id}).setOptions({recycleAny:true});
    await mongoose.disconnect();await mongo.stop();
  }
}
run().catch(e=>{console.error(e);process.exitCode=1});
