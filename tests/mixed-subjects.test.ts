import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {applicableSubjects,subjectSelectionConfirmed} from '../src/lib/exams/subject-selection';
import {calculateExam} from '../src/lib/center/exam-marks';
import {positionOf} from '../src/lib/exams/grading';
import {resultMessage} from '../src/lib/exams/result-message';
import {previewMarksSheet} from '../src/lib/exams/grid';
import {resultsReadiness} from '../src/lib/exams/results-ready';
import type {ExamDetailView} from '../src/lib/exams/exam-view';

const subjects=[{id:'math',name:'Math',full:100,pass:33},{id:'physics',name:'Physics',full:100,pass:33},
  {id:'accounting',name:'Accounting',full:50,pass:17}];
const science=applicableSubjects(subjects,'science',[{student:'science',subjects:['math','physics']}]);
const commerce=applicableSubjects(subjects,'commerce',[{student:'commerce',subjects:['math','accounting']}]);
assert.deepEqual(science,['math','physics']);
assert.equal(subjectSelectionConfirmed(true,false,['math','physics']),true,'previously saved marks count as the student’s subject selection');
assert.equal(subjectSelectionConfirmed(true,false,[]),false,'an unmarked student must choose their subjects');
assert.equal(subjectSelectionConfirmed(true,true,[]),true,'an explicit selection is valid even before marks arrive');
assert.deepEqual(commerce,['math','accounting']);
assert.deepEqual(applicableSubjects(subjects,'new',[],['Math','Accounting']),commerce);
assert.deepEqual(applicableSubjects(subjects,'unknown',[],['Biology']),[],
  'unmatched defaults require an explicit choice rather than treating every subject as applicable');
assert.deepEqual(applicableSubjects(subjects,'existing',[],['Physics'],['math','accounting']),commerce,
  'an expanded draft preserves saved subject IDs until the operator overrides them');
assert.deepEqual(applicableSubjects(subjects,'science',[{student:'science',subjects:['math','physics']}],['Accounting'],['math','accounting']),science,
  'the exam override wins over the default and old results');
const bands=[{min:0,label:'F'},{min:80,label:'A'}];
const scienceGrade=calculateExam(subjects.filter(s=>science.includes(s.id)),bands,[{subject:'math',obtained:85,absent:false},{subject:'physics',obtained:70,absent:false}]);
const commerceGrade=calculateExam(subjects.filter(s=>commerce.includes(s.id)),bands,[{subject:'math',obtained:90,absent:false},{subject:'accounting',obtained:40,absent:false}]);
assert.equal(scienceGrade.fullTotal,200);
assert.equal(commerceGrade.fullTotal,150);
assert.equal(scienceGrade.percentage,77.5);
assert.equal(Math.round(commerceGrade.percentage*100)/100,86.67);
assert.equal(positionOf([{student:'science',total:scienceGrade.percentage,grade:scienceGrade.grade},{student:'commerce',total:commerceGrade.percentage,grade:commerceGrade.grade}]).get('commerce'),1,
  'the smaller raw total gets first place when its percentage is higher');
const text=resultMessage({examName:'Term',subjects:subjects.filter(s=>commerce.includes(s.id)),
  marks:[{subject:'math',obtained:90,absent:false},{subject:'accounting',obtained:40,absent:false}],total:130,fullTotal:150,position:1});
assert.equal(text?.marks,'Math ৯০/১০০, Accounting ৪০/৫০');
assert.equal(text?.total,'১৩০/১৫০');
assert.ok(!text?.marks.includes('Physics'));
const imported=previewMarksSheet([{name:'marks',grid:[['Student ID','Math','Physics','Accounting'],
  ['SCI',85,70,''],['COM',90,'',40]]}],{fileLabel:'marks.csv',subjects,roster:[
  {id:'science',studentId:'SCI',name:'Science',nameEn:'',roll:'1',applicable:science},
  {id:'commerce',studentId:'COM',name:'Commerce',nameEn:'',roll:'2',applicable:commerce},
]});
assert.deepEqual(imported.rows.map(row=>row.status),['ready','ready']);
assert.deepEqual(imported.rows[1].cells.map(cell=>cell.subject),commerce);
const missing=previewMarksSheet([{name:'marks',grid:[['Student ID','Math'],['COM',90]]}],{
  fileLabel:'marks.csv',subjects,roster:[{id:'commerce',studentId:'COM',name:'Commerce',nameEn:'',roll:'2',applicable:commerce}]});
assert.equal(missing.rows[0].status,'incomplete','a missing applicable subject blocks import');
const readySubject=subjects.map(s=>({...s,parts:[]}));
const view:Pick<ExamDetailView,'subjects'|'students'|'results'|'tooMany'>={subjects:readySubject,tooMany:false,
  students:[{id:'science',studentId:'SCI',name:'Science',roll:'1',version:0,applicable:science,marks:{}},
    {id:'commerce',studentId:'COM',name:'Commerce',roll:'2',version:0,applicable:commerce,marks:{}}],
  results:[{id:'r1',studentId:'science',name:'Science',classId:'a',marks:{math:{obtained:85,absent:false,parts:[]},physics:{obtained:70,absent:false,parts:[]}},total:155,fullTotal:200,percentage:77.5,grade:'C',point:0,position:2},
    {id:'r2',studentId:'commerce',name:'Commerce',classId:'a',marks:{math:{obtained:90,absent:false,parts:[]},accounting:{obtained:40,absent:false,parts:[]}},total:130,fullTotal:150,percentage:86.67,grade:'A',point:0,position:1}]};
assert.equal(resultsReadiness({...view,students:view.students.map(student=>({...student,subjectsAssigned:subjectSelectionConfirmed(true,false,Object.keys(view.results.find(row=>row.studentId===student.id)?.marks||{}))}))}).ready,true,
  'previously marked science and commerce students do not have to reselect their saved subjects');
assert.equal(resultsReadiness(view).ready,true,'not-applicable cells do not block publishing');
assert.equal(resultsReadiness({...view,students:[{...view.students[0],subjectsAssigned:false},view.students[1]]}).ready,false,
  'an expanded marked exam must explicitly assign every student before publishing');
assert.equal(resultsReadiness({...view,results:[view.results[0],{...view.results[1],marks:{math:{obtained:90,absent:false,parts:[]}}}]}).ready,false);

for(const locale of ['bn','en']){
  const catalog=JSON.parse(readFileSync(`src/messages/${locale}.json`,'utf8')) as {exams:{errors:{resultsNotReady?:string};grid:{errors:{resultsNotReady?:string}}}};
  assert.ok(catalog.exams.errors.resultsNotReady,'publication refusal resolves in the actual exam-error namespace');
  assert.equal(catalog.exams.grid.errors.resultsNotReady,undefined,'the message is not hidden under grid errors');
}
console.log('Mixed subjects: defaults, overrides, preserved IDs, percent ranking, SMS, import and readiness passed.');
