import assert from 'node:assert/strict';
import {resultsReadiness} from '../src/lib/exams/results-ready';
import type {ExamDetailView} from '../src/lib/exams/exam-view';
const subject={id:'math',name:'Math',full:100,pass:33,parts:[{name:'Paper',marks:100}]};
const a={id:'a',name:'A',studentId:'A',roll:'1',version:0,marks:{}};
const b={id:'b',name:'B',studentId:'B',roll:'2',version:0,marks:{}};
const c={id:'c',name:'C',studentId:'',roll:'3',version:0,examOnly:true,marks:{}};
const row=(studentId:string,obtained:number|null,absent=false,part:number|null=obtained)=>({id:studentId,studentId,name:studentId,classId:'class',marks:{math:{obtained,absent,parts:[{name:'Paper',obtained:part,absent}]}},total:obtained||0,fullTotal:100,percentage:0,grade:absent?'ABSENT':'PASS',point:0,position:absent?null:1});
const view:Pick<ExamDetailView,'students'|'results'|'subjects'|'tooMany'>={students:[a,b,c],subjects:[subject],results:[],tooMany:false};
assert.deepEqual(resultsReadiness(view),{ready:false,missing:3,students:3,
  blockers:['a','b','c'].map(id=>({id,name:id.toUpperCase(),reason:'marks'}))});
assert.deepEqual(resultsReadiness({...view,results:[row('a',70),row('b',null,true)]}),{ready:false,missing:1,students:3,blockers:[{id:'c',name:'C',reason:'marks'}]},'exam-only participants also need explicit completion');
assert.deepEqual(resultsReadiness({...view,results:[row('a',70),row('b',null,true),row('c',55)]}),{ready:true,missing:0,students:3,blockers:[]},'saved scored and explicit absent marks count');
assert.equal(resultsReadiness({...view,results:[row('a',70),row('b',null,true),row('c',55,false,null)]}).ready,false,'missing component is not complete');
assert.equal(resultsReadiness({...view,students:[],results:[]}).ready,false,'an empty cohort is never ready');
assert.equal(resultsReadiness({...view,results:[row('a',70),row('b',null,true),row('c',55)],tooMany:true}).ready,false,'truncated roster cannot claim readiness');
console.log('Result readiness: all enrolled and exam-only participants must have every saved component or explicit absence; no empty or truncated false-ready banner.');
