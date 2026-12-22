import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {confirmedMarkRows,missingRowCells,unchangedConfirmedMarkRows} from '../src/lib/exams/marks-save';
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

/* The last student of a mixed-subject exam may be the only one taking a subject whose component
   columns sit past the right edge of the grid. Those empty cells must be named and flagged rather than
   letting the whole row disappear into "nothing to save". */
const fourPartSubjects=['ef54','ef55','ef56','ef57'].map(id=>({id,parts:[{name:'লিখিত'},{name:'এমসিকিউ'}]}));
const guest={id:'esha',applicable:['ef55','ef56','ef57']};
const guestParts={esha:{'esha::ef55':{0:'10',1:'30'},'esha::ef56':{0:'15',1:'20'}}};
assert.deepEqual(
  missingRowCells({student:guest,subjects:fourPartSubjects,cells:{esha:{ef55:'40',ef56:'35'}},partCells:guestParts}),
  [{subjectId:'ef57',part:0},{subjectId:'ef57',part:1}],
  'an unfilled applicable subject is listed cell by cell, and non-applicable subjects are ignored');
assert.deepEqual(
  missingRowCells({student:guest,subjects:fourPartSubjects,cells:{esha:{ef55:'40',ef56:'35',ef57:'37'}},
    partCells:{esha:{...guestParts.esha,'esha::ef57':{0:'12',1:'25'}}}}),[],
  'filling the remaining component cells completes the row');
assert.deepEqual(
  missingRowCells({student:guest,subjects:fourPartSubjects,cells:{esha:{ef55:'40',ef56:'35',ef57:'A'}},partCells:guestParts}),
  [],'a subject marked absent does not demand component marks');
assert.deepEqual(
  missingRowCells({student:{id:'w',applicable:['single']},subjects:[{id:'single',parts:[]}],cells:{w:{}},partCells:{}}),
  [{subjectId:'single',part:null}],'a subject without components reports its own empty cell');
assert.deepEqual(
  missingRowCells({student:{id:'q',applicable:['p']},subjects:[{id:'p',parts:[{name:'a'},{name:'b'}]}],
    cells:{q:{}},partCells:{q:{'q::p':{0:'A'}}}}),
  [{subjectId:'p',part:1}],'a component marked absent counts as filled while its empty sibling is still missing');

const gridSource=readFileSync('src/components/exams/marks-grid.tsx','utf8');
assert.ok(gridSource.includes('missingRowCells')&&gridSource.includes('data-cell-missing')&&gridSource.includes('data-row-missing'),
  'the grid flags empty cells and names them on the row');
assert.ok(gridSource.includes("key:'grid.status.incomplete'")&&gridSource.includes('revealCell('),
  'a row that cannot be written yet says which cell is empty and reveals it instead of only saying nothing is complete');
for(const locale of ['bn','en']){
  const catalog=JSON.parse(readFileSync(`src/messages/${locale}.json`,'utf8')) as {exams:{grid:{rowMissing?:string;status:{incomplete?:string}}}};
  assert.ok(catalog.exams.grid.rowMissing&&catalog.exams.grid.status.incomplete,
    `the missing-cell guidance is translated in ${locale}`);
}
console.log('Exam marks save: action refusals cannot erase typed marks; saved single-score subjects publish, unmarked guests do not; unfilled cells in a mixed-subject row are named and revealed.');
