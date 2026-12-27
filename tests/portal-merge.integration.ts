/**
 * Roadmap #44 · Portal learner merge against a disposable MongoDB replica set.
 *
 * Proves what only a real database can:
 *   - an account linked to a `CenterStudent` sees the centre class, its localized schedule and
 *     `CenterAttendance` marks (present/late/absent), and legacy batches/attendance never merge in;
 *   - an account with no linked `CenterStudent` still sees the legacy `Student`/`Batch`/`Attendance`;
 *   - a parent sees linked centre children and falls back to legacy children only when none link;
 *   - a class with no level uses its localized name as the grade.
 *
 * Run: npm run test:portal:merge:db (uses TEST_MONGO_URI when set, else in-memory replica set)
 */
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import {preflight,testDbName} from './helpers/env-preflight';
import {User} from '../src/models/User';
import {Student,Batch,Attendance} from '../src/models/Academic';
import {CenterClassGroup,CenterStudent} from '../src/models/CenterRecords';
import {CenterAttendance} from '../src/models/CenterAttendance';
import {studyProfile} from '../src/lib/study-profile';
import {attendanceHistory,portalLearnerViews} from '../src/lib/academic-read';
import {portalResultStudents} from '../src/lib/exams/student-results';

async function run(){
  await preflight({mongo:true,browser:false,test:'tests/portal-merge.integration.ts — run with TEST_MONGO_URI or a local mongod'});
  const shared=process.env.TEST_MONGO_URI||null;
  const mongo=shared?{getUri:()=>shared,stop:async()=>{}}:await MongoMemoryReplSet.create({replSet:{count:1}});
  await mongoose.connect(mongo.getUri(),{dbName:testDbName()});
  if(shared){for(const c of await mongoose.connection.db!.listCollections().toArray()){await mongoose.connection.db!.collection(c.name).deleteMany({}).catch(()=>{})}}
  try{
    await CenterAttendance.init();
    const teacher=await User.create({name:'Portal Teacher',email:'portal-teacher@example.test',passwordHash:'x',role:'teacher',active:true});
    const group=await CenterClassGroup.create({
      name:{bn:'নবম শ্রেণি',en:'Class Nine'},level:'9',shift:'morning',shifts:['morning','evening'],room:'201',academicYear:2026,active:true,
    });
    const otherGroup=await CenterClassGroup.create({
      name:{bn:'দশম শ্রেণি',en:'Class Ten'},academicYear:2026,active:true,
    });
    const base={admissionDate:'2026-01-01',startMonth:{year:2026,month:1},feeHistory:[{effectiveFrom:{year:2026,month:1},amount:1000}]};

    // Linked student: exact account ref, a legacy shadow profile and 22 days of centre rolls.
    const linked=await CenterStudent.create({...base,studentId:'P-1',name:{bn:'সংযুক্ত শিক্ষার্থী',en:'Linked Learner'},classGroup:group._id,roll:'1',school:'Centre School',guardianPhone:'01711000001',studentPhone:'01711000002'});
    const linkedUser=await User.create({name:'Linked Account',passwordHash:'x',role:'student',centerStudent:linked._id,phone:'01711000002'});
    const shadowBatch=await Batch.create({titleBn:'পুরনো ব্যাচ',titleEn:'Old Batch',grade:'7',scheduleBn:'পুরনো সময়সূচি',scheduleEn:'Old schedule',teacher:teacher._id});
    const shadowProfile=await Student.create({user:linkedUser._id,grade:'7',school:'Old School',batches:[shadowBatch._id]});
    await Attendance.create({student:shadowProfile._id,batch:shadowBatch._id,day:'2026-01-05',status:'present',recordedBy:teacher._id});
    await CenterAttendance.create(Array.from({length:22},(_,index)=>{
      const day=String(index+1).padStart(2,'0');
      const status=index+1===20?'absent':index+1===21?'late':'present';
      return {classGroup:group._id,day:`2026-12-${day}`,marks:[{student:linked._id,status}],recordedBy:teacher._id};
    }));

    const linkedIdentities=await portalResultStudents({id:String(linkedUser._id),role:'student'});
    assert.deepEqual(linkedIdentities.map(student=>student.id),[String(linked._id)],'identity resolution still comes from the results rule');
    const [linkedEn]=await portalLearnerViews({id:String(linkedUser._id),role:'student'},'en','2026-12-16');
    assert.equal(linkedEn.id,String(linked._id));
    assert.equal(linkedEn.name,'Linked Learner');
    assert.equal(linkedEn.grade,'9','grade comes from the class level');
    assert.equal(linkedEn.school,'Centre School');
    // Self-study: the old record keeps its points, the class is the centre's; a centre-only student has one too.
    const mixed=await studyProfile(String(linkedUser._id));
    assert.deepEqual([String(mixed?._id),mixed?.grade,mixed?.old],[String(shadowProfile._id),'9',true]);
    const fresh=await CenterStudent.create({...base,studentId:'P-9',name:{bn:'নতুন'},classGroup:group._id,guardianPhone:'01711000055'});
    const onlyCentre=await User.create({name:'Only centre',passwordHash:'x',role:'student',centerStudent:fresh._id});
    assert.deepEqual(await studyProfile(String(onlyCentre._id)),{_id:fresh._id,grade:'9',old:false});
    const nobody=await User.create({name:'Nobody',passwordHash:'x',role:'student'});
    assert.equal(await studyProfile(String(nobody._id)),null);
    const firstPage=await attendanceHistory({id:String(linkedUser._id),role:'student'},'en',1),lastPage=await attendanceHistory({id:String(linkedUser._id),role:'student'},'en',2);
    assert.deepEqual([firstPage.total,firstPage.rows.length,lastPage.rows.length],[22,20,2],'the history page reads the same centre rolls as the home, page by page');
    assert.deepEqual([firstPage.rows[0].day,firstPage.rows[1].status,firstPage.rows[0].batch],['2026-12-22','late','Class Nine'],'newest day first, with the class it was in');
    assert.deepEqual(linkedEn.batches,[{id:String(group._id),name:'Class Nine',schedule:'Morning, Afternoon · Room 201'}],'centre class and localized schedule, no legacy batch');
    assert.equal(linkedEn.attendance.length,20,'only the latest 20 centre rolls');
    assert.equal(linkedEn.attendance[0].day,'2026-12-22');
    assert.equal(linkedEn.attendance[19].day,'2026-12-03');
    assert.deepEqual(linkedEn.attendance.slice(0,3).map(row=>row.status),['present','late','absent'],'present/late/absent marks show');
    assert.ok(linkedEn.attendance.every(row=>row.batch==='Class Nine'&&row.id));
    assert.ok(!linkedEn.attendance.some(row=>row.day==='2026-01-05'),'legacy attendance never merges with centre rows');
    assert.equal(linkedEn.streak?.current,2,'centre streak counts back from the latest mark and late counts as present');
    assert.equal(linkedEn.streak?.best,19,'best run is computed over all centre marks, not just the 20 shown');
    assert.deepEqual(linkedEn.streak?.badges,{streak5:true,streak10:true,streak20:false,fullMonth:false});

    const [linkedBn]=await portalLearnerViews({id:String(linkedUser._id),role:'student'},'bn');
    assert.equal(linkedBn.name,'সংযুক্ত শিক্ষার্থী');
    assert.equal(linkedBn.batches[0].name,'নবম শ্রেণি');
    assert.equal(linkedBn.batches[0].schedule,'সকাল, বিকাল · রুম 201');
    assert.equal(linkedBn.attendance[0].batch,'নবম শ্রেণি');

    // Unlinked student: no centre identity, so the legacy profile/batch/attendance remains readable.
    const legacyUser=await User.create({name:'Legacy Learner',passwordHash:'x',role:'student',phone:'01711000003'});
    const legacyBatch=await Batch.create({
      titleBn:'লিগ্যাসি ব্যাচ',titleEn:'Legacy Batch',grade:'8',scheduleBn:'রবি-বৃহস্পতি সকাল',scheduleEn:'Sun-Thu morning',teacher:teacher._id,
      subjectAssignments:[{subjectBn:'গণিত',subjectEn:'Mathematics',teachers:[teacher._id]}],
    });
    const legacyProfile=await Student.create({user:legacyUser._id,grade:'8',school:'Legacy School',batches:[legacyBatch._id]});
    await Attendance.create([
      {student:legacyProfile._id,batch:legacyBatch._id,day:'2026-12-02',status:'late',recordedBy:teacher._id},
      {student:legacyProfile._id,batch:legacyBatch._id,day:'2026-12-01',status:'present',recordedBy:teacher._id},
    ]);
    const [legacyView]=await portalLearnerViews({id:String(legacyUser._id),role:'student'},'en','2026-12-16');
    assert.equal(legacyView.id,String(legacyProfile._id));
    assert.equal(legacyView.name,'Legacy Learner');
    assert.equal(legacyView.grade,'8');
    assert.equal(legacyView.school,'Legacy School');
    assert.deepEqual(legacyView.batches,[{id:String(legacyBatch._id),name:'Legacy Batch',schedule:'Sun-Thu morning',subjects:[{name:'Mathematics',teachers:['Portal Teacher']}]}]);
    assert.deepEqual(legacyView.attendance.map(row=>[row.day,row.batch,row.status]),[
      ['2026-12-02','Legacy Batch','late'],
      ['2026-12-01','Legacy Batch','present'],
    ]);
    assert.equal(legacyView.streak?.current,2,'legacy attendance also computes a streak with late as present');
    assert.equal(legacyView.streak?.best,2);
    assert.equal(legacyView.streak?.badges.streak5,false);
    assert.equal(legacyView.streak?.fullMonth,null,'November has no legacy classes recorded');

    // Linked parent: two centre children; a legacy child on the same account is not merged.
    const linkedParent=await User.create({name:'Linked Parent',phone:'01711000001',passwordHash:'x',role:'parent'});
    const second=await CenterStudent.create({...base,studentId:'P-2',name:{bn:'দ্বিতীয় সন্তান',en:'Second Child'},classGroup:otherGroup._id,guardianPhone:'01711000001'});
    const legacyKidUser=await User.create({name:'Legacy Kid',passwordHash:'x',role:'student'});
    const legacyKid=await Student.create({user:legacyKidUser._id,parent:linkedParent._id,grade:'6',school:'Old',batches:[]});
    const parentViews=await portalLearnerViews({id:String(linkedParent._id),role:'parent'},'en');
    assert.deepEqual(parentViews.map(view=>view.id).sort(),[String(linked._id),String(second._id)].sort(),'only linked centre children show');
    assert.ok(!parentViews.some(view=>view.id===String(legacyKid._id)),'legacy child never merges with centre children');
    const secondView=parentViews.find(view=>view.id===String(second._id))!;
    assert.equal(secondView.name,'Second Child');
    assert.equal(secondView.grade,'Class Ten','no level means the localized class name is the grade');
    assert.equal(secondView.batches[0].name,'Class Ten');
    assert.equal(secondView.batches[0].schedule,'');
    assert.deepEqual(secondView.attendance,[]);

    // Unlinked parent: no centre phone match, so the legacy child still shows.
    const unlinkedParent=await User.create({name:'Legacy Parent',phone:'01711000009',passwordHash:'x',role:'parent'});
    await Student.updateOne({_id:legacyProfile._id},{$set:{parent:unlinkedParent._id}});
    const legacyParentViews=await portalLearnerViews({id:String(unlinkedParent._id),role:'parent'},'en');
    assert.equal(legacyParentViews.length,1);
    assert.equal(legacyParentViews[0].id,String(legacyProfile._id));
    assert.equal(legacyParentViews[0].name,'Legacy Learner');
    assert.equal(legacyParentViews[0].batches[0].name,'Legacy Batch');

    console.log(
      'Portal merge DB: linked student sees centre class/schedule/attendance (latest 20, present/late/absent) ' +
        'without legacy merge; unlinked student sees legacy data; linked parent sees centre children only; ' +
        'unlinked parent falls back to legacy children.',
    );
  }finally{
    await mongoose.disconnect();
    await mongo.stop();
  }
}

run().catch(error=>{
  console.error(String((error as Error).message||error));
  process.exitCode=1;
});
