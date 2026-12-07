import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import mongoose from 'mongoose';
import { CenterProgress, CenterProgressMeeting, CenterProgressObservation } from '../src/models/CenterProgress';
import { blankAssessment, comparableChange, componentChange, concerns, examEvidenceChanged, validObservationDate, monthDays, previousMonth, score, validateAssessment, WEIGHTS } from '../src/lib/progress/rules';
import { classDuring } from '../src/lib/progress/membership';
const input = blankAssessment();
assert.equal(Object.values(WEIGHTS).reduce((a,b) => a+b,0),100);
assert.equal(monthDays('2028-02'),29);
assert.equal(monthDays('2027-02'),28);
assert.equal(previousMonth('2027-01'),'2026-12');
assert.equal(score(input,[]).value,null,'missing evidence never becomes zero');
input.daysHeld=20;input.daysAttended=15;
input.ratings={homework:3,focus:4,behavior:5,writing:2};
validateAssessment(input,'2027-03');
const partial=score(input,[]);
assert.equal(partial.coverage,70,'no exam leaves exam weight out');
assert.equal(partial.components.attendance,75);
assert.equal(partial.components.homework,50);
const absent=score(input,[{id:'a',name:{bn:'',en:''},percentage:null,absent:true}]);
assert.deepEqual(absent,partial,'absent examination is never zero');
const all=score(input,[{id:'a',name:{bn:'',en:''},percentage:80,absent:false}]);
assert.equal(all.coverage,100);
assert.equal(all.components.exams,80);
assert.equal(comparableChange(all,partial),null,'different observed areas are not compared');
assert.equal(comparableChange(all,all),0);
assert.equal(comparableChange(all,{...all,weights:{...all.weights,exams:35}}),null,'index weights must match before comparing');
assert.throws(()=>validateAssessment({...input,daysAttended:21},'2027-03'),/INVALID_ATTENDANCE/);
assert.throws(()=>validateAssessment({...input,daysHeld:30},'2027-02'),/INVALID_ATTENDANCE/);
assert.throws(()=>validateAssessment({...input,ratings:{...input.ratings,writing:0}},'2027-03'),/INVALID_RATING/);
const indexes=CenterProgress.schema.indexes();
assert.ok(indexes.some(([fields, options])=>fields.student===1&&fields.month===1&&options.unique),'one report per student and month');
const id=new mongoose.Types.ObjectId(), document=new CenterProgress({student:id,classGroup:id,month:'2027-03',draft:input,draftBy:id,
  published:{assessment:input,exams:[],className:{bn:'Nine A',en:'Nine A'},asOf:'2027-03-31',index:partial,at:new Date(),by:id}});
assert.equal(document.validateSync(),undefined,'the published assessment is a valid retained snapshot');
const portal = readFileSync('src/lib/progress/data.ts','utf8');
assert.match(portal,/portalResultStudents\(user\)/);
assert.match(portal,/live.id !== user.id \|\| live.role !== user.role/);
assert.match(portal,/published: \{ \$ne: null \}/);
assert.match(portal,/selected \? await publishedHistory\(selected.id\)/);
assert.match(portal,/select\(family\)/);
assert.match(portal,/const family = 'month published\.assessment published\.exams/);
assert.doesNotMatch(portal,/const family = '[^']*(reason|by|internalSummary)/);
assert.doesNotMatch(portal,/\.select\('[^']*(feeHistory|guardianPhone|studentPhone|payments|dues)/);
const purge=readFileSync('src/lib/center/student-purge.ts','utf8');
assert.match(purge,/CenterProgress.deleteMany\(\{student:row._id\}\)/,'progress notes leave with a purged student');
const backup=readFileSync('src/lib/admin/backup.ts','utf8');
assert.match(backup,/name:'progressReports'/,'the full backup includes progress reports');
const proxy = readFileSync('src/proxy.ts','utf8');
assert.match(proxy,/\['\/model-tests', '\/practice-tests', '\/center-exams', '\/students\/progress', '\/students\/exam-routine'\]/,
  'exam managers must reach the page where they are allowed to publish');
const action = readFileSync('src/actions/center-progress.ts','utf8');
assert.match(action,/covers\(scope, classId\)/);
assert.match(action,/return `\/\$\{locale\}\/\$\{section\}\/progress/, 'post-save redirect keeps the chosen language');
assert.match(action,/revision: expected/);
assert.match(action,/if \(!scope.publish\)/);
assert.match(action,/\$push: \{ history: previous \}/);
console.log('Student progress: month math, partial coverage, missing/absent exams, comparison boundaries, attendance validation and scope/portal isolation guards passed.');

const month='2027-02';
assert.equal(validObservationDate('2027-02-28',month,'2027-03-01'),true);
assert.equal(validObservationDate('2027-02-29',month,'2027-03-01'),false);
assert.equal(validObservationDate('2027-02-27',month,'2027-02-26'),false);
assert.equal(validObservationDate('2027-03-01',month,'2027-03-01'),false);
assert.throws(()=>validateAssessment({...input,homeworkAssigned:3,homeworkCompleted:4},month),/INVALID_HOMEWORK/);
assert.throws(()=>validateAssessment({...input,homeworkAssigned:1,homeworkCompleted:null},month),/INVALID_HOMEWORK/);
assert.throws(()=>validateAssessment({...input,interruptsClass:'maybe' as never},month),/INVALID_INPUT/);
assert.equal(componentChange(all,partial,'exams'),null);
assert.equal(componentChange(all,{...all,components:{...all.components,exams:60}},'exams'),20);
assert.deepEqual(concerns({...input,interruptsClass:true,homeworkAssigned:10,homeworkCompleted:4},
  {...all,components:{...all.components,attendance:60,exams:70}},all),
  ['attendance','homework','examDrop','interruptions']);
const exam={id:'x',name:{bn:'A',en:'A'},percentage:80,absent:false,sourceRevision:1};
assert.equal(examEvidenceChanged([exam],[{...exam,sourceRevision:2}]),true);
assert.equal(examEvidenceChanged([exam],[exam]),false);
const membership={classGroup:'current',startMonth:{year:2025,month:1},classHistory:[
  {classGroup:'original',effectiveFrom:{year:2025,month:1}},
  {classGroup:'current',effectiveFrom:{year:2025,month:3}}]};
assert.equal(classDuring(membership,'2024-12'),null);
assert.equal(classDuring(membership,'2025-02'),'original');
assert.equal(classDuring(membership,'2025-03'),'current');
assert.ok(CenterProgressObservation.schema.indexes().some(([fields])=>fields.student===1&&fields.day===-1));
const observation=new CenterProgressObservation({student:id,classGroup:id,day:'2027-02-20',kind:'positive',visibility:'staff',note:'Clear steps',recordedBy:id});
assert.equal(observation.validateSync(),undefined);
const meeting=new CenterProgressMeeting({student:id,month,day:'2027-02-20',mode:'phone',studentAction:'One practice set',
  internalSummary:'Staff-only',recordedBy:id});
assert.equal(meeting.validateSync(),undefined);
const data=readFileSync('src/lib/progress/data.ts','utf8');
assert.match(data,/select\('month day mode studentAction teacherAction guardianAction nextReview acknowledgedAt'\)/);
assert.match(data,/select\('student day kind visibility note'\)/);
assert.doesNotMatch(data,/select\('[^']*(guardianPhone|feeHistory|payment|dues)/);
for(const collection of ['progressReports','progressObservations','progressMeetings'])
  assert.ok(backup.includes(`name:'${collection}'`));
assert.match(purge,/CenterProgressObservation.deleteMany/);
assert.match(purge,/CenterProgressMeeting.deleteMany/);
console.log('Progress A-Z: monthly totals, dated observations, component differences, concern cues, historical membership, changed exam evidence and privacy projections passed.');
