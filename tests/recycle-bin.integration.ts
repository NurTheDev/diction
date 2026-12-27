// @ts-nocheck -- Recycle Bin engine against a disposable database; synthetic records only.
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import assert from 'node:assert/strict';
import {preflight,testDbName} from './helpers/env-preflight';
import {User} from '../src/models/User';
import {Editorial} from '../src/models/Editorial';
import {CenterClassGroup,CenterStudent,CenterExam,CenterExamAdmission,CenterExamResult,CenterSmsLog} from '../src/models/CenterRecords';
import {CenterExamRoutine} from '../src/models/CenterExamRoutine';
import {studentResultHistory} from '../src/lib/exams/student-results';
import {examListView} from '../src/lib/exams/exam-view';
import {GET as dailyJob} from '../src/app/api/admin/jobs/daily/route';
import {AdminAudit} from '../src/models/AdminAudit';
import {SiteSettingsContent} from '../src/models/PublicContent';
import {Student as AcademicStudent} from '../src/models/Academic';
import {purgeExpiredProofMilestones} from '../src/lib/admin/proof-bin';
import {softDelete,restoreRecord,binList,binCounts,purgeExpired} from '../src/lib/admin/recycle';
import {createPortalAccountRecord} from '../src/lib/academic/portal-account-create';
import {liveFilter,binFilter} from '../src/models/recycle';

async function run(){
  await preflight({mongo:true,test:'tests/recycle-bin.integration.ts — needs a MongoDB (or TEST_MONGO_URI from npm run test-mode)'});
  const shared=process.env.TEST_MONGO_URI||null;
  const mongo=shared?{getUri:()=>shared,stop:async()=>{}}:await MongoMemoryReplSet.create({replSet:{count:1}});
  await mongoose.connect(mongo.getUri(),{dbName:testDbName()});
  if(shared){for(const c of await mongoose.connection.db.listCollections().toArray()){await mongoose.connection.db.collection(c.name).deleteMany({}).catch(()=>{})}}
  try{
    const hash=await bcrypt.hash('Recycle-Only-2026!',12);
    const actor=await User.create({name:'Recycle Actor',email:'recycle-actor@example.test',passwordHash:hash,role:'admin',active:true});
    const actorId=String(actor._id);

    // 1. A class with students cannot be deleted: the message carries the real count.
    const group=await CenterClassGroup.create({name:{bn:'নমুনা ক্লাস',en:'Sample'},academicYear:2026});
    await CenterStudent.create([
      {studentId:'SYNTH-R1',name:{bn:'প্রথম'},classGroup:group._id,guardianPhone:'01711111111',startMonth:{year:2026,month:1},feeHistory:[{effectiveFrom:{year:2026,month:1},amount:1000}]},
      {studentId:'SYNTH-R2',name:{bn:'দ্বিতীয়'},classGroup:group._id,guardianPhone:'01722222222',startMonth:{year:2026,month:1},feeHistory:[{effectiveFrom:{year:2026,month:1},amount:1000}]},
    ]);
    const blocked=await softDelete('classGroup',String(group._id),actorId);
    assert.equal(blocked.status,'blocked');
    assert.ok(blocked.messageBn.includes('২')&&/মুছে ফেলা যাবে না/.test(blocked.messageBn),'the Bangla refusal carries the real count');
    assert.ok(blocked.messageEn.includes('2')&&/cannot be deleted/.test(blocked.messageEn),'and the English one agrees');
    assert.equal(await CenterClassGroup.countDocuments({...liveFilter,_id:group._id}),1,'a blocked delete changes nothing');
    assert.equal(await AdminAudit.countDocuments({action:'recycle.delete:classGroup'}),0,'a blocked delete writes no delete entry');

    // 2. Once the students are gone the class goes to the bin for exactly 30 days.
    await CenterStudent.updateMany({classGroup:group._id},{$set:{status:'removed'}});
    const before=new Date();
    const deleted=await softDelete('classGroup',String(group._id),actorId);
    assert.equal(deleted.status,'ok');
    assert.ok(deleted.purgeAt.getTime()-before.getTime()>=29*86400000&&deleted.purgeAt.getTime()-before.getTime()<=30*86400000+5000);
    const binned=await CenterClassGroup.findOne({_id:group._id,...binFilter}).lean();
    assert.ok(binned.deletedAt instanceof Date&&binned.purgeAt instanceof Date&&String(binned.deletedBy)===actorId);
    assert.equal((await binCounts()).classGroup,1);
    const entries=await binList('classGroup');
    assert.equal(entries.length,1);
    assert.equal(entries[0].name,'নমুনা ক্লাস 2026');

    // 2b. While binned, the record is invisible to ordinary reads and untouchable by
    // ordinary writes — the schema-level invariant every list and public page relies on.
    assert.equal(await CenterClassGroup.countDocuments({}),0,'a binned row leaves every plain query');
    assert.deepEqual(await CenterClassGroup.find({}).lean(),[]);
    assert.equal(await CenterClassGroup.countDocuments(binFilter),1,'the bin query still sees it');
    const untouched=await CenterClassGroup.updateOne({_id:group._id},{$set:{order:7}});
    assert.equal(untouched.matchedCount,0,'an unflagged write cannot touch a binned row');

    // 3. Restore brings it back with no bin fields left behind.
    assert.equal((await restoreRecord('classGroup',String(group._id),actorId)).status,'ok');
    const restored=await CenterClassGroup.findById(group._id).lean();
    assert.equal(restored.deletedAt,null);assert.equal(restored.purgeAt,null);
    assert.equal((await binCounts()).classGroup,0);
    assert.equal((await restoreRecord('classGroup',String(group._id),actorId)).status,'not-in-bin');
    assert.equal(await CenterClassGroup.countDocuments({}),1,'restored rows are visible to plain queries again');

    // 4. Simple content deletes straight to the bin, and purge respects the 30 days.
    const post=await Editorial.create({kind:'blog',slug:'recycle-sample',title:{bn:'নমুনা',en:'Sample'},body:{bn:'লেখা',en:'text'},published:false});
    assert.equal((await softDelete('editorial',String(post._id),actorId)).status,'ok');
    // The storage report is the one reader that must keep counting binned rows: it uses
    // estimatedDocumentCount, which cannot carry a filter (docs/R1-COVERAGE.md §1 and §4).
    const storedRows=await mongoose.connection.db.collection('editorials').countDocuments({});
    const liveRows=await Editorial.countDocuments({});
    assert.equal(await Editorial.estimatedDocumentCount(),storedRows,'estimatedDocumentCount counts stored rows, bin included');
    assert.ok(liveRows<storedRows,'the filtered count hides the binned row the storage report still sees');
    const tooEarly=await purgeExpired(new Date());
    assert.equal(tooEarly.find(r=>r.kind==='editorial').purged,0,'nothing purges before its 30 days are up');
    assert.equal(await Editorial.countDocuments({_id:post._id,...binFilter}),1,'still in the bin, waiting out its 30 days');
    assert.equal(await Editorial.countDocuments({_id:post._id}),0,'and already invisible to ordinary queries while it waits');
    const late=await purgeExpired(new Date(Date.now()+31*86400000));
    assert.equal(late.find(r=>r.kind==='editorial').purged,1);
    assert.equal(await Editorial.countDocuments({_id:post._id,...binFilter}),0,'purge is the only hard delete, and it is the job that does it');

    // 5. An exam with saved results is reference-blocked too.
    const exam=await CenterExam.create({name:{bn:'নমুনা পরীক্ষা'},type:'monthly',date:'2026-01-02',classGroups:[group._id],subjects:[{name:{bn:'বাংলা'},fullMarks:100,passMarks:33}],gradeBands:[{min:0,label:'F'},{min:80,label:'A+'}],status:'draft'});
    await CenterExamResult.create({exam:exam._id,student:(await CenterStudent.findOne({studentId:'SYNTH-R1'}).lean())._id,classGroup:group._id,marks:[{subject:exam.subjects[0]._id,obtained:80,absent:false}],total:80,fullTotal:100,percentage:80,grade:'A+',recordedBy:actor._id});
    // Exempt types are untouched by the rule, and the daily job trims expired proof milestones.
    await SiteSettingsContent.create({key:'main',name:{bn:'n',en:'n'},address:{bn:'a',en:'a'},logoUrl:'/x.png',social:{youtube:'https://youtube.com/@dictioncoaching',facebook:'https://facebook.com/dictioncoaching'},theme:{primary:'#123456',action:'#123456',success:'#123456',info:'#123456'},proof:{published:false,studentCount:null,studentMinimum:false,rating:null,ratingCount:null,milestones:[
      {year:2024,title:{bn:'l',en:'l'}},
      {year:2023,title:{bn:'d',en:'d'},deletedAt:new Date(Date.now()-31*86400000),purgeAt:new Date(Date.now()-86400000)},
      {year:2025,title:{bn:'f',en:'f'},deletedAt:new Date(),purgeAt:new Date(Date.now()+29*86400000)}]}});
    assert.equal(await purgeExpiredProofMilestones(new Date()),1,'the daily job purges only expired milestones');
    const keptMilestones=(await SiteSettingsContent.findOne({key:'main'}).lean())?.proof?.milestones||[];
    assert.equal(keptMilestones.length,2,'the live and the still-restorable milestone survive the purge');

    // The exam goes with its marks, out of every reader's sight, and one restore brings all of it back.
    const actorOid=actor._id;
    await CenterExamRoutine.create({requestId:'11111111-1111-4111-8111-111111111111',classGroup:group._id,shift:'morning',month:'2026-01',date:'2026-01-02',subject:'বাংলা',subjectKey:'বাংলা',syllabus:'১ম অধ্যায়',fullMarks:100,passMarks:33,exam:exam._id,createdBy:actorOid,updatedBy:actorOid});
    const sat=String((await CenterStudent.findOne({studentId:'SYNTH-R1'}).lean())._id);
    await CenterExam.updateOne({_id:exam._id},{$set:{status:'published'}});
    assert.equal((await studentResultHistory(sat,'bn')).results.length,1);
    assert.equal((await softDelete('centerExam',String(exam._id),actorId)).status,'ok','an exam with marks and a routine line can be deleted');
    assert.equal((await studentResultHistory(sat,'bn')).results.length,0,'a binned exam shows no result');
    assert.equal((await examListView({role:'admin',userId:actorId,classGroups:null},{},1,'bn')).exams.some(row=>row.id===String(exam._id)),false);
    assert.equal(await CenterExamRoutine.countDocuments({}),0,'its routine line goes with it');
    assert.equal(await CenterExamResult.countDocuments({exam:exam._id}),1,'the marks themselves wait untouched');
    assert.equal((await restoreRecord('centerExam',String(exam._id),actorId)).status,'ok');
    assert.equal((await studentResultHistory(sat,'bn')).results[0].total,80,'the same result is back');
    assert.equal((await CenterExamRoutine.findOne({exam:exam._id}).lean())?.syllabus,'১ম অধ্যায়','and so is the routine line');
    // After 30 days the marks go too, so nothing is left pointing at an exam that no longer exists.
    assert.equal((await softDelete('centerExam',String(exam._id),actorId)).status,'ok');
    await purgeExpired(new Date(Date.now()+31*86400000));
    assert.equal(await CenterExamResult.countDocuments({exam:exam._id}),0);
    // 6. Every successful move wrote its audit row; bin queries never see live rows.
    for(const action of ['recycle.delete:classGroup','recycle.restore:classGroup','recycle.delete:editorial']){
      assert.equal(await AdminAudit.countDocuments({action}),1,`audit row for ${action}`);
    }
    assert.equal(await Editorial.countDocuments(binFilter),0);

    // 7. Every query shape hides the bin: aggregate, distinct, bulkWrite and populate. Kept after
    //    the audit-count section so its extra rows do not change those counts.
    const group3=await CenterClassGroup.create({name:{bn:'তৃতীয় ক্লাস'},academicYear:2027});
    const examShape={type:'monthly',subjects:[{name:{bn:'গণিত'},fullMarks:50,passMarks:20}],gradeBands:[{min:0,label:'F'}],status:'draft'};
    const exam3=await CenterExam.create({...examShape,name:{bn:'populate নমুনা'},date:'2026-02-02',classGroups:[group3._id]});
    const livePopulated=await CenterExam.findById(exam3._id).populate('classGroups').lean();
    assert.equal((livePopulated!.classGroups as unknown[]).length,1,'populate of a live reference still works');
    const guest=await CenterExamAdmission.create({requestId:'22222222-2222-4222-8222-222222222222',name:'অতিথি',guardianPhone:'01733333333',classGroup:group3._id,plan:'one_time',amount:500,startMonth:'2026-01',admittedBy:actor._id});
    const held=await softDelete('classGroup',String(group3._id),actorId);
    assert.equal(held.status,'blocked','an exam-only student still holds the class');
    assert.match(held.messageBn,/১ জন শুধু-পরীক্ষার/);
    await CenterExamAdmission.updateOne({_id:guest._id},{$set:{status:'closed'}});
    assert.equal((await softDelete('classGroup',String(group3._id),actorId)).status,'ok','old exams never hold an empty class');
    const listed=(await examListView({role:'admin',userId:actorId,classGroups:null},{},1,'bn')).exams.find(row=>row.id===String(exam3._id));
    assert.deepEqual(listed.classes,['তৃতীয় ক্লাস'],'the old exam still says which class sat it');

    const group4=await CenterClassGroup.create({name:{bn:'চতুর্থ ক্লাস'},academicYear:2027});
    assert.equal((await softDelete('classGroup',String(group4._id),actorId)).status,'ok');
    const exam4=await CenterExam.create({...examShape,name:{bn:'binned populate নমুনা'},date:'2026-03-03',classGroups:[group4._id]});
    const populated=await CenterExam.findById(exam4._id).populate('classGroups').lean();
    assert.deepEqual(populated!.classGroups as unknown[],[],'populate of a binned reference returns nothing');
    assert.deepEqual(await CenterClassGroup.aggregate([{$match:{_id:group4._id}},{$count:'n'}]),[],'aggregate skips binned rows');
    const withBin=await CenterClassGroup.aggregate([{$match:{_id:group4._id}},{$count:'n'}],{recycleAny:true} as never);
    assert.equal(withBin[0]?.n,1,'aggregate opts out only when asked');
    assert.deepEqual(await CenterClassGroup.distinct('academicYear',{_id:group4._id}),[],'distinct skips binned rows');
    const bulk=await CenterClassGroup.bulkWrite([{updateOne:{filter:{_id:group4._id},update:{$set:{order:9}}}}]);
    assert.equal(bulk.modifiedCount,0,'bulkWrite filters are rewritten too');

    // 8. The daily job (§E5) end to end: refused without the bearer secret, and when it runs it
    //    purges only expired rows and trims logs past the retention window.
    const jobSecret='j'.repeat(40);
    process.env.CRON_SECRET=jobSecret;
    const jobUrl='http://localhost:3111/api/admin/jobs/daily';
    const expired=await Editorial.create({kind:'blog',slug:'recycle-expired',title:{bn:'মেয়াদ শেষ নমুনা',en:'Expired sample'},body:{bn:'লেখা',en:'text'},published:true});
    assert.equal((await softDelete('editorial',String(expired._id),actorId)).status,'ok');
    const thirteenMonths=new Date(Date.now()-13*30*24*60*60*1000),lastWeek=new Date(Date.now()-7*24*60*60*1000);
    await Editorial.updateOne({_id:expired._id,...binFilter},{$set:{purgeAt:new Date(Date.now()-60_000),deletedAt:thirteenMonths}});
    // Written straight into the collection: the log schema requires a batch and a student, and the
    // trim only cares about createdAt.
    await mongoose.connection.db.collection('centersmslogs').insertMany([
      {phone:'01711111111',message:'synthetic old',segments:1,status:'sent',createdAt:thirteenMonths},
      {phone:'01722222222',message:'synthetic recent',segments:1,status:'sent',createdAt:lastWeek},
    ]);
    const fresh=await Editorial.create({kind:'blog',slug:'recycle-fresh',title:{bn:'তাজা নমুনা',en:'Fresh sample'},body:{bn:'লেখা',en:'text'},published:true});
    assert.equal((await softDelete('editorial',String(fresh._id),actorId)).status,'ok');

    const refused=await dailyJob(new Request(jobUrl));
    assert.equal(refused.status,401,'the job refuses an unauthenticated call');
    assert.equal(await Editorial.countDocuments({_id:expired._id,...binFilter}),1,'a refused job purges nothing');

    const ran=await dailyJob(new Request(jobUrl,{headers:{authorization:`Bearer ${jobSecret}`}}));
    assert.equal(ran.status,200,await ran.clone().text());
    const report=await ran.json() as {ok:boolean;purged:number;trim:{smsLog:number;activityLog:number}};
    assert.equal(report.ok,true);
    assert.equal(report.purged,1,'only the expired row was purged');
    assert.deepEqual(report.trim,{smsLog:1,activityLog:0,proofMilestones:0},'only the 13-month-old SMS log was trimmed; no milestone was due');
    assert.equal(await Editorial.countDocuments({_id:expired._id,...binFilter}),0,'the expired row is gone');
    assert.equal(await mongoose.connection.db!.collection('editorials').countDocuments({_id:expired._id}),0,'gone from storage, not just from queries');
    assert.equal(await Editorial.countDocuments({_id:fresh._id,...binFilter}),1,'a row still inside its 30 days survives');
    assert.equal(await CenterSmsLog.countDocuments({}),1,'the recent SMS log survives');
    // 8. R1 leftovers, closed: the testimonials list is an ordinary editorial kind, so the whole bin
    //    contract covers it — delete hides it from the public list at query time, restore puts it back.
    const testimonial=await Editorial.create({kind:'testimonial',slug:'recycle-testimonial',title:{bn:'মতামত',en:'Thanks'},body:{bn:'ভালো',en:'Good'},published:true});
    assert.equal(await Editorial.countDocuments({kind:'testimonial',published:true}),1);
    assert.equal((await softDelete('editorial',String(testimonial._id),actorId)).status,'ok');
    assert.equal(await Editorial.countDocuments({kind:'testimonial',published:true}),0,'a binned testimonial leaves the public list at query time');
    assert.equal((await restoreRecord('editorial',String(testimonial._id),actorId)).status,'ok');
    assert.equal(await Editorial.countDocuments({kind:'testimonial',published:true}),1,'restore puts the testimonial back on the public list');

    // 9. The two account reference blocks: a managed staff role, and a legacy student profile, make an
    //    account disable-only — the bin refuses with the reason, in both languages, and writes nothing.
    const staff=await User.create({name:'Staff Holder',email:'staff-holder@example.test',passwordHash:hash,role:'staff',active:true});
    const staffBlock=await softDelete('portalAccount',String(staff._id),actorId);
    assert.equal(staffBlock.status,'blocked');
    assert.deepEqual(staffBlock.refs.map(r=>r.messageKey),['recycleBin.kinds.accountStaffRole']);
    assert.match(staffBlock.messageEn,/disable/);
    const parent=await User.create({name:'Legacy Parent',email:'legacy-parent@example.test',passwordHash:hash,role:'parent',active:true});
    await AcademicStudent.create({user:parent._id,grade:'Grade 9'});
    const parentBlock=await softDelete('portalAccount',String(parent._id),actorId);
    assert.equal(parentBlock.status,'blocked');
    assert.deepEqual(parentBlock.refs.map(r=>r.messageKey),['recycleBin.kinds.accountStudentProfiles']);
    assert.equal(await User.countDocuments({_id:{$in:[staff._id,parent._id]},deletedAt:null}),2,'a blocked bin changes nothing');
    const plain=await User.create({name:'Plain Parent',email:'plain-parent@example.test',passwordHash:hash,role:'parent',active:true});
    assert.equal((await softDelete('portalAccount',String(plain._id),actorId)).status,'ok','an account with no role and no profile bins normally');
    assert.equal((await restoreRecord('portalAccount',String(plain._id),actorId)).status,'ok');

    // 10. Creating a portal login refuses an email that a hidden account already holds, and names the
    //     holder. The two invisible cases are a staff account (the portal list only shows student,
    //     teacher and parent) and a binned one (every list hides it) — the operator used to get a bare
    //     "this email already has an account" and no way to find it.
    const heldByStaff=await createPortalAccountRecord({name:'Fresh Parent',email:'staff-holder@example.test',passwordHash:hash,role:'parent',phone:''});
    assert.equal(heldByStaff.status,'conflict','a staff account still holds its email');
    assert.deepEqual(heldByStaff.holder,{name:'Staff Holder',role:'staff',email:'staff-holder@example.test',binned:false},'the refusal names the live staff holder');
    const binnedHolder=await User.create({name:'Binned Holder',email:'binned-holder@example.test',passwordHash:hash,role:'parent',active:true});
    assert.equal((await softDelete('portalAccount',String(binnedHolder._id),actorId)).status,'ok');
    const heldByBin=await createPortalAccountRecord({name:'Fresh Parent',email:'binned-holder@example.test',passwordHash:hash,role:'parent',phone:''});
    assert.equal(heldByBin.status,'conflict','a binned account keeps its email and blocks a second one');
    assert.deepEqual(heldByBin.holder,{name:'Binned Holder',role:'parent',email:'binned-holder@example.test',binned:true},'the refusal says the holder is in the Recycle Bin');
    const free=await createPortalAccountRecord({name:'Fresh Parent',email:'fresh-parent@example.test',passwordHash:hash,role:'parent',phone:'01700000091'});
    assert.equal(free.status,'ok','an email nobody holds still creates the account');
    assert.equal((await User.findOne({email:'fresh-parent@example.test'}).lean())?.phone,'01700000091','the number that joins a parent to a child is saved');
    assert.deepEqual(await createPortalAccountRecord({name:'Second Parent',email:'second-parent@example.test',passwordHash:hash,role:'parent',phone:'01700000091'}),{status:'error',message:'errPhoneTaken'},'a used number is named as the reason');

    console.log('Recycle Bin engine: reference-blocked delete with exact counts, 30-day bin, restore, purge, audit rows, every query shape hidden, and the daily job (401 without the secret; purges only expired rows and trims old logs) passed.');
  }finally{
    await mongoose.disconnect();
    await mongo.stop();
  }
}
run().then(()=>process.exit(0)).catch(e=>{console.error(e);process.exit(1)});
