import assert from 'node:assert/strict';
import {rosterFilter} from '../src/lib/exams/exam-roster';
import {readFileSync} from 'node:fs';
import mongoose from 'mongoose';
import {CenterExamRoutine} from '../src/models/CenterExamRoutine';
import {CenterExam} from '../src/models/CenterRecords';
import {assignedShift,keyOf,shiftsOf,validDate,validateEntry} from '../src/lib/exam-routine/rules';
import {plannedDayType} from '../src/lib/routine/read';
const id=new mongoose.Types.ObjectId();
const row=new CenterExamRoutine({requestId:'86606b70-7877-4657-a7da-ef6b5214ad84',classGroup:id,shift:'morning',month:'2027-02',date:'2027-02-25',subject:'Science',subjectKey:keyOf('Science'),syllabus:'Chapter 4\nLesson 5',fullMarks:80,passMarks:30,exam:id,createdBy:id,updatedBy:id});
assert.equal(row.validateSync(),undefined);
assert.ok(CenterExamRoutine.schema.indexes().some(([fields,options])=>fields.classGroup===1&&fields.shift===1&&fields.date===1&&fields.subjectKey===1&&options.unique));
assert.ok(CenterExam.schema.path('examShift'));
assert.equal(keyOf(' SCIENCE '),'science');
assert.equal(validDate('2027-02-29','2027-02'),false);
assert.equal(validDate('2028-02-29','2028-02'),true);
for(const bad of [{date:'2027-03-01'}, {subject:' '}, {syllabus:' '}, {fullMarks:0}, {passMarks:81}, {passMarks:1.5}])
 assert.throws(()=>validateEntry({...row.toObject(),...bad}),/INVALID_ENTRY/);
const group={shifts:['morning','evening']};
assert.deepEqual(shiftsOf(group),['morning','evening']);
assert.equal(assignedShift(group,''),null,'never guess one shift for a multi-shift class');
assert.equal(assignedShift(group,'day'),null);
assert.equal(assignedShift(group,'evening'),'evening');
assert.equal(assignedShift({shifts:['morning']},''),'morning','legacy single-shift records remain readable');
assert.deepEqual(shiftsOf({}),['general']);
assert.equal(plannedDayType('exam','2026-11-20'),'exam','retained historical exam days');
assert.equal(plannedDayType('exam','2027-02-25'),'exam','a recurring exam weekday remains available alongside dated exams');
const action=readFileSync('src/actions/exam-routine.ts','utf8');
assert.match(action,/session\.withTransaction/);
assert.match(action,/CenterExam\.create\(/);
assert.match(action,/status:'draft'/);
assert.match(action,/examShift:shift/);
assert.doesNotMatch(action,/status:'published'/);
const reader=readFileSync('src/lib/exam-routine/data.ts','utf8');
assert.match(reader,/\.select\('date subject syllabus fullMarks passMarks exam revision history'\)/);
assert.match(reader,/portalResultStudents\(\{id:userId,role\}\)/);
assert.doesNotMatch(reader,/\.select\('[^']*(guardianPhone|fees|payments|dues)/);
assert.match(readFileSync('src/lib/admin/backup.ts','utf8'),/name:'examRoutines'/);
assert.match(readFileSync('src/lib/admin/recycle.ts','utf8'),/bin:id=>CenterExamRoutine.deleteMany\(\{exam:id\}\)/,
  'recycling an exam takes its public schedule line with it, so no student is sent to a deleted exam');
const marksEngine=readFileSync('src/lib/center/exam-batch.ts','utf8');
assert.deepEqual(rosterFilter({examShift:'morning'},['c']),{classGroup:{$in:['c']},examShift:'morning'},'an exam of one shift finds only that shift');
assert.doesNotMatch(marksEngine,/CenterStudent\.find\w*\(\{[^;]*classGroup:\{\$in:reachable\(/,'no marks read goes round the roster rule');
assert.match(marksEngine,/status:'active',\.\.\.rosterFilter\(ex,reachable\(ex,p\.allowedClasses\)\)/,
  'marks writes cannot target a child in another shift');
const importAction=readFileSync('src/actions/center-exams.ts','utf8');
assert.match(importAction,/rosterFilter\(exam,classes\)/,
  'upload previews cannot display other shifts either');
console.log('Monthly exam routine: date and shift scope, syllabus, marks, draft-only linkage, family projections, history and backup passed.');
