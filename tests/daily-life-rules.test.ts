/** The small rules behind "can't come today", families at risk, own targets, the class finder and the policy text. */
import assert from 'node:assert/strict';
import {leaveDaysAllowed} from '../src/lib/family/leave-rules';
import {initialRollMarks} from '../src/lib/attendance/roll-draft';
import {markFall,needsCall,riskSignals,type RiskFacts} from '../src/lib/attendance/risk';
import {goalState,lastMarks,sameSubject,weakSubjects} from '../src/lib/portal/goals';
import {fittingGrade} from '../src/lib/content/class-finder';
import {policyBlocks,POLICY_KEYS,POLICY_MAX} from '../src/lib/content/policy-text';
import {POLICY_DRAFTS} from '../src/data/policy-drafts';

// A guardian: today up to a month ahead, two weeks at most.
const today='2026-12-29';
assert(leaveDaysAllowed(today,today,today));
assert(leaveDaysAllowed('2026-12-31','2027-01-02',today),'over the new year');
assert(leaveDaysAllowed(today,'2027-01-11',today),'fourteen days');
for(const [from,to] of [[today,'2027-01-12'],['2026-12-28',today],['2026-12-30',today],['2027-01-29','2027-01-29'],['tomorrow','tomorrow'],['','']])assert(!leaveDaysAllowed(from,to,today),`${from}..${to}`);

// The roll: a child whose guardian told us starts absent, a saved roll is never touched.
const row=(id:string,leave?:unknown)=>({id,onHold:false,mark:null,leave});
assert.deepEqual(initialRollMarks([row('a'),row('b',{reason:'sick'})],-1,true),{a:'present',b:'absent'});
assert.deepEqual(initialRollMarks([{...row('b',{reason:'sick'}),mark:'present' as const}],0,true),{b:'present'},'the child came after all');

// Families at risk: a long absence alone, or two signs together.
const calm:RiskFacts={streak:0,rolls:10,absent:1,marks:[80,78],dueMonths:0};
assert.deepEqual(riskSignals(calm),[]);assert(!needsCall(calm));
assert(needsCall({...calm,streak:3}));
assert(!needsCall({...calm,dueMonths:4}),'money alone is the dues list');
assert(!needsCall({...calm,marks:[20]}),'one bad exam alone is not a reason');
assert.deepEqual(riskSignals({...calm,absent:4,marks:[55,75,70],dueMonths:2}),['absent','marks','dues']);
assert(needsCall({...calm,marks:[55,75,70],dueMonths:2}));
assert.deepEqual(riskSignals({...calm,rolls:4,absent:4}),[],'too few rolls say nothing');
assert.equal(markFall([]),null);

// Targets: only exams after the target count, and another full mark is brought to the same scale.
const results=[{date:'2026-12-10',subjects:[{name:'Math',obtained:24,full:30,absent:false},{name:'English',obtained:null,full:30,absent:true}]},{date:'2026-11-01',subjects:[{name:'Math',obtained:29,full:30,absent:false},{name:'English',obtained:12,full:30,absent:false}]}];
assert.deepEqual(lastMarks(results).map((one)=>[one.subject,one.obtained]),[['Math',24],['English',12]]);
const goal={subject:'Math',from:20,full:30,target:25,since:'2026-11-01'};
assert.deepEqual(goalState(goal,results),{best:24,now:24,reached:false},'the 29 was before the target');
assert.deepEqual(goalState(goal,[{date:'2026-12-20',subjects:[{name:'Math',obtained:90,full:100,absent:false}]}]),{best:27,now:27,reached:true});
assert.deepEqual(goalState(goal,[]),{best:null,now:20,reached:false});
assert.deepEqual(weakSubjects([{name:'a',obtained:29,full:30,absent:false},{name:'b',obtained:10,full:30,absent:false},{name:'c',obtained:null,full:30,absent:true},{name:'d',obtained:0,full:30,absent:false}]).map((one)=>one.name),['d','b']);
assert(sameSubject('Bangla 1st paper','bangla'));assert(!sameSubject('Math','Higher Math'));assert(!sameSubject('','Math'));

assert.equal(fittingGrade('10','exam'),'ssc-model-test');assert.equal(fittingGrade('12','exam'),'hsc-model-test');
assert.equal(fittingGrade('10','weak'),'10');assert.equal(fittingGrade('8','exam'),'8');

// Policy text: headings, lists and paragraphs, and whatever is typed stays text.
assert.deepEqual(policyBlocks('Hello\nworld\n\nagain\n## Title\n- one\n- two\n<b>x</b>'),[{kind:'text',text:'Hello world'},{kind:'text',text:'again'},{kind:'title',text:'Title'},{kind:'list',items:['one','two']},{kind:'text',text:'<b>x</b>'}]);
for(const key of POLICY_KEYS)for(const language of ['bn','en'] as const){const text=POLICY_DRAFTS[key][language];assert(text.length>200&&text.length<POLICY_MAX);assert(policyBlocks(text).filter((block)=>block.kind==='title').length>=6);}
console.log('Daily life rules: leave days, roll draft, families at risk, targets, class finder and policy text.');
