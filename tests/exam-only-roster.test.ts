import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CenterExam} from '../src/models/CenterRecords';
import {examOnlyDraftShiftFilter} from '../src/lib/exams/exam-only-roster';
import {historicalExamOnlyCohortMatches} from '../src/lib/exams/exam-only-cohort';

assert.deepEqual(examOnlyDraftShiftFilter('দুপুর'),{$in:['',null,'দুপুর']},
  'a shifted student belongs to both the chosen shift and old class-wide exams without a saved shift');
assert.deepEqual(examOnlyDraftShiftFilter(''),{$in:['',null]},
  'an unshifted student must not enter a shift-specific exam');
assert.deepEqual(CenterExam.find({examShift:examOnlyDraftShiftFilter('দুপুর')}).getFilter(),
  {examShift:{$in:['',null,'দুপুর']}},'the Mongo query preserves the missing-shift case');
const registrations=[{exam:'published',classGroup:'class-a'},{exam:'draft',classGroup:'class-a'}];
const exams=[{_id:'published',classGroups:['class-a'],examShift:null},{_id:'draft',classGroups:['class-a'],examShift:'দুপুর'}];
assert.equal(historicalExamOnlyCohortMatches(registrations,exams,'class-a','দুপুর'),true,
  'classless legacy admission may adopt the class and shift of all its existing exam rows, even published ones');
assert.equal(historicalExamOnlyCohortMatches(registrations,exams,'class-a','সকাল'),false,
  'a different shift cannot silently move marks');
assert.equal(historicalExamOnlyCohortMatches(registrations,exams,'class-b','দুপুর'),false,
  'a different class cannot silently move marks');
assert.equal(historicalExamOnlyCohortMatches(registrations,exams.slice(0,1),'class-a','দুপুর'),false,
  'a missing exam is not evidence for reassignment');
assert.equal(historicalExamOnlyCohortMatches([{exam:'published',classGroup:'class-b'}],exams,'class-a','দুপুর'),false,
  'a registration in another class cannot be inferred from its exam alone');
const roster=readFileSync('src/lib/exams/exam-only-roster.ts','utf8');
assert.ok(roster.includes("status:'draft'")&&roster.includes('date:{$gte:`${admission.startMonth}-01`}'),
  'automatic registrations stay limited to drafts on or after the start month');
assert.ok(roster.includes('startMonth:{$lte:exam.date.slice(0,7)}')&&roster.includes('examShift:exam.examShift'),
  'a repaired draft uses the same date and shift rule as a new exam');
const actions=readFileSync('src/actions/exam-admissions.ts','utf8');
assert.ok(actions.includes("if(exam.status!=='draft')throw Error('DRAFT_ONLY')")&&
  actions.includes('scopeCovers(scope,exam.classGroups)')&&actions.includes('registerExamAdmissionsForNewDraft(exam,scope.userId,session)'),
  'an authorized repair cannot add participants to a published or out-of-scope exam');
console.log('Exam-only roster: missing legacy shifts are class-wide; draft-only date and scope rules protect sync.');
