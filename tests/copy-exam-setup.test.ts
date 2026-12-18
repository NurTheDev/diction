import assert from 'node:assert/strict';
import {copiedExamSetup} from '../src/lib/exams/copy-setup';
const past={name:{bn:'পুরোনো পরীক্ষা',en:'Old exam'},type:'term',date:'2026-03-01',classGroups:['active','archived'],
 subjects:[{name:{bn:'গণিত',en:'Math'},fullMarks:100,passMarks:34,parts:[{name:{bn:'লিখিত',en:'Written'},marks:70},{name:{bn:'এমসিকিউ',en:'MCQ'},marks:30}]}],
 gradeBands:[{min:80,label:'A+',point:5},{min:0,label:'F',point:0}]};
const copy=copiedExamSetup(past,['active'],'2026-12-06','en');
assert.deepEqual(copy,{id:'',name:'',type:'term',date:'2026-12-06',scaleName:'',classIds:['active'],
 subjects:[{name:'Math',full:100,pass:34,parts:[{name:'Written',marks:70},{name:'MCQ',marks:30}]}],bands:[{min:80,label:'A+',point:5},{min:0,label:'F',point:0}]},
 'full setup and grading snapshot, but no old title/date, unavailable class, marks, results, publication or request ID');
assert.equal(copiedExamSetup(past,['active'],'2026-12-06','bn').subjects[0].name,'গণিত');
assert.equal(past.date,'2026-03-01','source remains untouched');
console.log('Copy last exam: full selected setup and exact grading bands, only active classes, new date/title and no marks or status.');
