/**
 * The live months against a disposable database: which class a student was in, drafts kept from families,
 * unchecked homework and unpublished exams left out. Run: npm run test:progress:live
 */
import assert from 'node:assert/strict';
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import mongoose from 'mongoose';
import {preflight} from './helpers/env-preflight';
import {CenterClassGroup,CenterExam,CenterExamResult,CenterStudent} from '../src/models/CenterRecords';
import {CenterAttendance} from '../src/models/CenterAttendance';
import {CenterHomework} from '../src/models/CenterHomework';
import {CenterProgress} from '../src/models/CenterProgress';
import {liveMonths,monthsUpTo} from '../src/lib/progress/live';
import {blankAssessment} from '../src/lib/progress/rules';

async function run(){
  await preflight({mongo:true,test:'tests/progress-live-db.integration.ts'});
  assert.deepEqual(monthsUpTo('2150-02',3),['2150-02','2150-01','2149-12']);
  const mongo=await MongoMemoryReplSet.create({replSet:{count:1}});
  await mongoose.connect(mongo.getUri(),{dbName:'progress_live_test'});
  try{
    const by=new mongoose.Types.ObjectId(),group=(bn:string)=>CenterClassGroup.create({name:{bn,en:bn},academicYear:2150,active:true,monthlyFee:1});
    const [old,now]=[await group('PL old'),await group('PL now')];
    const pupil=(n:number,extra:object={})=>CenterStudent.create({studentId:`PL-${n}`,name:{bn:`PL ${n}`},classGroup:now._id,startMonth:{year:2150,month:1},guardianPhone:'01700000000',
      feeHistory:[{effectiveFrom:{year:2150,month:1},amount:1}],status:'active',...extra});
    // Moved from the old class in February: January's homework is the old class's.
    const moved=await pupil(1,{classHistory:[{classGroup:old._id,effectiveFrom:{year:2150,month:1}},{classGroup:now._id,effectiveFrom:{year:2150,month:2}}]});
    const other=await pupil(2);
    const roll=(day:string,classGroup:unknown,marks:[unknown,string][])=>CenterAttendance.create({classGroup,day,marks:marks.map(([student,status])=>({student,status})),recordedBy:by});
    await roll('2150-01-05',old._id,[[moved._id,'present']]);await roll('2150-02-05',now._id,[[moved._id,'late'],[other._id,'absent']]);
    const task=(dueDate:string,classGroup:unknown,submitted:unknown[])=>CenterHomework.create({classGroup,dueDate,title:'PL',subject:'PL',description:'PL',submitted,createdBy:by,updatedBy:by});
    await task('2150-01-10',old._id,[moved._id]);await task('2150-01-11',now._id,[other._id]);
    await task('2150-02-10',now._id,[other._id]);await task('2150-02-11',now._id,[]);      // nobody ticked: not checked
    await task('2150-02-27',now._id,[other._id]);                                          // not due yet on the 20th
    const exam=async(status:string,percentage:number)=>{const row=await CenterExam.create({name:{bn:'PL'},type:'monthly',date:'2150-02-12',classGroups:[now._id],subjects:[{name:{bn:'গণিত'},fullMarks:100,passMarks:33}],status,createdBy:by});
      await CenterExamResult.create({exam:row._id,student:moved._id,classGroup:now._id,marks:[{subject:row.subjects[0]._id,obtained:percentage,absent:false}],total:percentage,fullTotal:100,percentage,grade:'A',recordedBy:by})};
    await exam('published',70);await exam('draft',10);
    await CenterProgress.create({student:moved._id,classGroup:now._id,month:'2150-02',revision:1,draft:{...blankAssessment(),ratings:{homework:4,focus:5,behavior:5,writing:5}},draftBy:by,draftDirty:true});

    const ids=[String(moved._id),String(other._id)],months=['2150-02','2150-01'];
    const staff=await liveMonths(ids,months,'2150-02-20',true),family=await liveMonths(ids,months,'2150-02-20',false);
    const [feb,jan]=staff.get(ids[0])!;
    assert.deepEqual([feb.month,feb.parts],['2150-02',{attendance:100,exams:70,homework:75,classwork:100}]);
    assert.deepEqual(jan.parts,{attendance:100,homework:100},'January belongs to the class of January');
    assert.deepEqual(feb.counts,{held:1,attended:1,exams:1,missed:0,given:1,done:0});
    assert.deepEqual([family.get(ids[0])![0].parts.homework,family.get(ids[0])![0].parts.classwork],[0,undefined],'a draft rating is never shown to a family');
    assert.deepEqual(staff.get(ids[1])![0].parts,{attendance:0,homework:100});
    assert.equal((await liveMonths([],months,'2150-02-20',true)).size,0);
    console.log('Live progress DB: class of the month, unchecked and future homework out, draft exams out, drafts kept from families.');
  }finally{await mongoose.disconnect();await mongo.stop()}
}
run().catch(error=>{console.error(error);process.exit(1)});
