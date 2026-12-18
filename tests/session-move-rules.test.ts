import assert from 'node:assert/strict';
import {sessionRows,promotedHistories,sessionFingerprint,type SessionStudent} from '../src/lib/center/session-move-rules';
import {feeInMonth} from '../src/lib/center/student-changes';
const old={year:2026,month:1},next={year:2027,month:1},future={year:2027,month:4};
const now=new Date('2026-12-06T00:00:00Z');
const a:SessionStudent={id:'a',studentId:'A',name:'A',status:'active',startMonth:old,revision:0,updatedAt:now,
 feeHistory:[{effectiveFrom:old,amount:800},{effectiveFrom:future,amount:900}],
 classHistory:[{classGroup:'old',effectiveFrom:old,name:{bn:'Eight'}}]};
const held:SessionStudent={...a,id:'held',status:'on_hold',feeHistory:[{effectiveFrom:old,amount:500}]};
const excluded:SessionStudent={...a,id:'excluded'};
const students=[a,held,excluded];
const rows=sessionRows(students,['a','held'],[{student:'held',year:2027,month:5}],next,1200);
assert.equal(rows.length,3);assert.equal(rows[0].before,800);assert.equal(rows[0].after,1200);
assert.deepEqual(rows[0].replacedFees,[future]);assert.equal(rows[1].status,'on_hold');
assert.equal(rows[1].paidMonth,'2027-05');assert.equal(rows[2].selected,false);
const histories=promotedHistories(a,next,'target',{bn:'Nine'},1200,'Session starts','507f1f77bcf86cd799439011',now);
assert.equal(feeInMonth(histories.feeHistory,old),800,'earlier months retain their fee');
assert.equal(feeInMonth(histories.feeHistory,future),1200,'future fee plan replaced');
assert.equal(histories.classHistory.length,2);assert.equal(histories.classHistory[0].classGroup,'old');
assert.equal(histories.classHistory[1].classGroup,'target');assert.deepEqual(histories.classHistory[1].effectiveFrom,next);
const plan={source:{active:true},target:{fee:1200}};
const fingerprint=sessionFingerprint(plan,students,['a','held'],[],next);
assert.notEqual(fingerprint,sessionFingerprint(plan,students,['a'],[],next),'unselecting a student invalidates preview');
assert.notEqual(fingerprint,sessionFingerprint(plan,[{...a,revision:1},held,excluded],['a','held'],[],next));
assert.notEqual(fingerprint,sessionFingerprint(plan,students,['a','held'],[{student:'a',year:2027,month:2}],next));
assert.notEqual(fingerprint,sessionFingerprint({source:{active:true},target:{fee:1300}},students,['a','held'],[],next));
const laterStep:SessionStudent={...a,classHistory:[...a.classHistory,{classGroup:'other',effectiveFrom:future}]};
assert.equal(sessionRows([laterStep],['a'],[],next,1200)[0].futureClassPlan,true,'a future class move blocks promotion');
console.log('Session move rules: active and held rows, excluded students, paid future months, historic fees, future plans and stale-preview fingerprints.');
