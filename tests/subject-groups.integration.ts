// @ts-nocheck -- isolated MongoDB suite with synthetic students and exams
/** Group subjects against a real database: one mixed exam, everybody gets their own subjects by themselves. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import mongoose from 'mongoose';
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import {preflight,testDbName} from './helpers/env-preflight';
import {User} from '../src/models/User';
import {CenterStudent,CenterClassGroup,CenterExam,CenterExamAdmission,CenterExamParticipant,CenterExamResult,CenterSettings} from '../src/models/CenterRecords';
import {createCenterExam,updateCenterExam,saveCenterExamMarksBatch,publishCenterExam,setExamStudentSubjects} from '../src/lib/center/exam-batch';
import {examDetailView} from '../src/lib/exams/exam-view';
import {resultsReadiness} from '../src/lib/exams/results-ready';
import {notSittingCounts,subjectPlan} from '../src/lib/exams/subject-plan';
import {DEFAULT_SUBJECT_PLAN} from '../src/lib/exams/subject-groups';
import {DEFAULT_GRADING_RANGES,rangesToBands} from '../src/lib/exams/vocab';

async function run(){
await preflight({mongo:true,browser:false,test:'tests/subject-groups.integration.ts'});
const shared=process.env.TEST_MONGO_URI||null;
const mongo=shared?{getUri:()=>shared,stop:async()=>{}}:await MongoMemoryReplSet.create({replSet:{count:1}});
await mongoose.connect(mongo.getUri(),{dbName:testDbName()});
try{
  if(shared)await mongoose.connection.db.dropDatabase();
  const owner=await User.create({name:'Owner',passwordHash:'x',role:'admin'}),actor=String(owner._id);
  const scope={userId:actor,role:'admin',name:'Owner',manage:true,publish:true,scale:true,archive:true,classGroups:null,teacher:false};
  const ten=await CenterClassGroup.create({name:{bn:'দশম শ্রেণি',en:'Class 10'},level:'Class 10',academicYear:2026,active:true});
  let n=0;
  const student=(name,extra={})=>CenterStudent.create({studentId:`G-${n+=1}`,name:{bn:name},classGroup:ten._id,guardianName:'অভিভাবক',guardianPhone:`0171234567${n}`,
    admissionDate:'2026-01-01',startMonth:{year:2026,month:1},feeHistory:[{effectiveFrom:{year:2026,month:1},amount:1000}],...extra});
  const sci=await student('বিজ্ঞান এক',{group:'science'}),sci2=await student('বিজ্ঞান দুই',{group:'science'});
  const com=await student('ব্যবসায়',{group:'commerce'}),none=await student('গ্রুপ নেই');
  const admission=await CenterExamAdmission.create({requestId:randomUUID(),name:'অতিথি',guardianPhone:'01811111111',classGroup:ten._id,plan:'one_time',amount:100,startMonth:'2026-01',group:'commerce',admittedBy:owner._id});
  const make=(names,name='মিশ্র')=>createCenterExam({requestId:randomUUID(),classIds:[String(ten._id)],name,date:'2026-06-01',type:'monthly',subjects:names.map(name=>({name,full:100,pass:33})),bands:rangesToBands(DEFAULT_GRADING_RANGES)},actor);
  const names=['বাংলা','পদার্থবিজ্ঞান','উচ্চতর গণিত','হিসাববিজ্ঞান'];
  const mixed=await make(names);
  const read=()=>examDetailView(mixed.id,scope,'bn');
  let view=await read();
  const nameOf=id=>view.subjects.find(subject=>subject.id===id)?.name;
  const takes=person=>view.students.find(row=>row.name===person)?.applicable.map(nameOf);
  assert.deepEqual(takes('বিজ্ঞান এক'),['বাংলা','পদার্থবিজ্ঞান','উচ্চতর গণিত']);
  assert.deepEqual(takes('ব্যবসায়'),['বাংলা','হিসাববিজ্ঞান']);
  assert.deepEqual(takes('অতিথি'),['বাংলা','হিসাববিজ্ঞান'],'an exam-only student has a group too');
  assert.deepEqual(takes('গ্রুপ নেই'),names,'without a group nothing changes');
  assert.deepEqual(view.students.filter(row=>row.needsGroup).map(row=>row.name),['গ্রুপ নেই']);
  assert.deepEqual(view.unlisted,[]);
  assert.equal(view.strictReadiness,false,'a group is not a hand choice: publishing keeps its old rule');

  // The 4th subject: taken away once, on this exam's own screen, and remembered.
  const ids=Object.fromEntries(view.subjects.map(subject=>[subject.name,subject.id]));
  await setExamStudentSubjects(mixed.id,String(sci2._id),[ids['বাংলা'],ids['পদার্থবিজ্ঞান']],true,actor);
  const kept=await CenterStudent.findById(sci2._id).lean();
  assert.deepEqual([kept.subjectsOff,kept.subjectsOn,kept.defaultExamSubjects],[['উচ্চতর গণিত'],[],[]]);
  const guest=await CenterExamParticipant.findOne({exam:mixed.id}).lean();
  await setExamStudentSubjects(mixed.id,String(guest._id),[ids['বাংলা'],ids['হিসাববিজ্ঞান'],ids['উচ্চতর গণিত']],true,actor);
  assert.deepEqual((await CenterExamAdmission.findById(admission._id).lean()).subjectsOn,['উচ্চতর গণিত']);
  const next=await examDetailView((await make(['Higher Math 1st Paper','Higher Math 2nd Paper'],'পরের')).id,scope,'bn');
  assert.deepEqual(next.students.map(row=>row.name).sort(),['অতিথি','গ্রুপ নেই','বিজ্ঞান এক'].sort(),'the next exam already knows');
  assert.deepEqual(next.notSitting.map(row=>row.name).sort(),['বিজ্ঞান দুই','ব্যবসায়'].sort());

  // Renaming the exam keeps the hand choices; a subject added later goes to its own group.
  const shape=list=>updateCenterExam({examId:mixed.id,classIds:[String(ten._id)],name:'মিশ্র ২',date:'2026-06-01',type:'monthly',subjects:list.map(name=>({name,full:100,pass:33})),bands:rangesToBands(DEFAULT_GRADING_RANGES)},actor);
  await shape([...names,'রসায়ন']);
  view=await read();
  assert.deepEqual(takes('বিজ্ঞান দুই'),['বাংলা','পদার্থবিজ্ঞান','রসায়ন']);
  assert.deepEqual(takes('ব্যবসায়'),['বাংলা','হিসাববিজ্ঞান']);

  // Marks are accepted for exactly those subjects; then the exam publishes with nobody chosen by hand but two.
  const rows=view.students.filter(row=>row.name!=='গ্রুপ নেই').map(row=>({studentId:row.id,version:-1,marks:row.applicable.map(subject=>({subject,obtained:80,absent:false}))}));
  const wrong=await saveCenterExamMarksBatch({examId:mixed.id,rows:[{studentId:String(com._id),version:-1,marks:view.subjects.map(subject=>({subject:subject.id,obtained:1,absent:false}))}]},actor);
  assert.equal(wrong.rows[0].reason,'INVALID_MARKS','a commerce student has no physics mark');
  assert.equal((await saveCenterExamMarksBatch({examId:mixed.id,rows},actor)).saved,4);
  assert.deepEqual(resultsReadiness(await read()).blockers.map(row=>row.name),['গ্রুপ নেই']);
  await assert.rejects(()=>publishCenterExam(mixed.id,actor),/RESULTS_NOT_READY/);
  await CenterStudent.updateOne({_id:none._id},{$set:{group:'arts'}});
  assert.deepEqual((await read()).students.find(row=>row.name==='গ্রুপ নেই').applicable.map(nameOf),['বাংলা'],'giving the group settles the student');
  assert.equal((await saveCenterExamMarksBatch({examId:mixed.id,rows:[{studentId:String(none._id),version:-1,marks:[{subject:ids['বাংলা'],obtained:50,absent:false}]}]},actor)).saved,1);
  assert.equal((await publishCenterExam(mixed.id,actor)).published,true);
  const before=await CenterExamResult.find({exam:mixed.id}).sort({_id:1}).lean();
  await CenterStudent.updateOne({_id:com._id},{$set:{group:'arts'}});
  assert.deepEqual(await CenterExamResult.find({exam:mixed.id}).sort({_id:1}).lean(),before,'a published result never moves');
  view=await read();assert.ok(view.students.some(row=>row.name==='ব্যবসায়'),'and its student stays on the sheet');

  // An exam of science subjects only: nobody else is waited for, counted or in the way of publishing.
  await CenterStudent.updateOne({_id:com._id},{$set:{group:'commerce'}});
  const physics=await make(['পদার্থবিজ্ঞান'],'পদার্থ');
  let only=await examDetailView(physics.id,scope,'bn');
  assert.deepEqual([only.students.length,only.notSitting.length],[2,3]);
  const examId=new mongoose.Types.ObjectId(physics.id);
  assert.equal((await notSittingCounts([examId],[ten._id])).get(physics.id),2,'the to-do counters skip them (guests are never counted there)');
  const mark=person=>({studentId:String(person._id),version:-1,marks:[{subject:only.subjects[0].id,obtained:70,absent:false}]});
  await setExamStudentSubjects(physics.id,String(com._id),[only.subjects[0].id],false,actor);
  only=await examDetailView(physics.id,scope,'bn');
  assert.equal(only.students.length,3,'a hand choice brings one student in');
  assert.equal((await notSittingCounts([examId],[ten._id])).get(physics.id),1);
  assert.equal((await saveCenterExamMarksBatch({examId:physics.id,rows:[mark(sci),mark(sci2),mark(com)]},actor)).saved,3);
  assert.equal(resultsReadiness(await examDetailView(physics.id,scope,'bn')).ready,true);
  assert.equal((await publishCenterExam(physics.id,actor)).published,true,'the strict check passes without the students who do not sit it');

  // The owner's own list replaces the built-in one.
  assert.deepEqual(await subjectPlan(),DEFAULT_SUBJECT_PLAN);
  await CenterSettings.updateOne({key:'main'},{$set:{subjectGroups:{...DEFAULT_SUBJECT_PLAN,commerce:['পদার্থবিজ্ঞান']}}},{upsert:true});
  assert.deepEqual((await subjectPlan()).commerce,['পদার্থবিজ্ঞান']);
  console.log('Subject groups in the database: rosters, marks, publishing, memory, counters and settings passed.');
}finally{await mongoose.disconnect();await mongo.stop()}
}
run().catch(error=>{console.error(error);process.exit(1)});
