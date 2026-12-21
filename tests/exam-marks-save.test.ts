import assert from 'node:assert/strict';
import {confirmedMarkRows,unchangedConfirmedMarkRows} from '../src/lib/exams/marks-save';
import {resultsReadiness} from '../src/lib/exams/results-ready';
import type {ExamDetailView} from '../src/lib/exams/exam-view';

const attempted=['first','second'];
assert.deepEqual(confirmedMarkRows(attempted,{status:'error',messageKey:'errors.examUnavailable'}),[],
  'a whole-action refusal has no per-row list, but does not mean every mark was saved');
assert.deepEqual(confirmedMarkRows(attempted,{status:'error',refusals:[{studentId:'second',reason:'STALE_RESULT',messageKey:'errors.staleResult'}],saved:1}),['first'],
  'a partial save clears only its confirmed row');
assert.deepEqual(confirmedMarkRows(attempted,{status:'ok',saved:2}),attempted);
assert.deepEqual(confirmedMarkRows(attempted,{status:'ok',saved:0}),[],
  'a mismatched count is not enough proof to discard typed work');
assert.deepEqual(unchangedConfirmedMarkRows(attempted,{status:'ok',saved:2},
  {first:1,second:3},{first:1,second:4}),['first'],
  'a 6.5 typed into the second row during a slow save is still pending after the older response');
assert.deepEqual(unchangedConfirmedMarkRows(['second'],{status:'ok',saved:1},
  {second:4},{second:4}),['second'],
  'the subsequent save can finally clear that row');

const subject={id:'bn',name:'বাংলা',full:100,pass:33,parts:[]};
const student={id:'first',name:'Student',studentId:'ST-1',roll:'1',version:0,subjectsAssigned:true,applicable:['bn'],marks:{}};
const result={id:'row',studentId:'first',name:'Student',classId:'class',marks:{bn:{obtained:40,absent:false}},total:40,fullTotal:100,percentage:40,grade:'C',point:2,position:1};
const view:Pick<ExamDetailView,'students'|'results'|'subjects'|'tooMany'>={students:[student],results:[result],subjects:[subject],tooMany:false};
assert.equal(resultsReadiness(view).ready,true,'a saved single-score subject without a parts field is complete');
const withGuest={...view,students:[student,{...student,id:'guest',name:'Guest',examOnly:true,subjectsAssigned:false}]};
assert.equal(resultsReadiness(withGuest).ready,false,
  'a blank exam-only participant still blocks publication until scored or marked absent');
assert.deepEqual(resultsReadiness(withGuest).blockers,[{id:'guest',name:'Guest',reason:'subjects'}],
  'the publish screen points to the participant who needs an explicit subject choice');
assert.deepEqual(resultsReadiness({...withGuest,students:[student,{...student,id:'guest',name:'Guest',examOnly:true}]}).blockers,
  [{id:'guest',name:'Guest',reason:'marks'}], 'once subjects are chosen, the screen points to missing marks');
assert.equal(resultsReadiness({...view,results:[{...result,marks:{bn:{obtained:null,absent:true}}}]}).ready,true,
  'a recorded absence is complete, not a missing mark');
console.log('Exam marks save: action refusals cannot erase typed marks; saved single-score subjects publish, unmarked guests do not.');
