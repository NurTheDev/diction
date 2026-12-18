import assert from 'node:assert/strict';
import {classFeeFingerprint,planClassFee,replacedClassHistory,type ClassFeeStudent} from '../src/lib/center/class-fee-change';
import {feeInMonth} from '../src/lib/center/student-changes';
import {calculateStudentDues} from '../src/lib/center/dues';
const old={year:2026,month:10},current={year:2026,month:12},future={year:2027,month:2},later={year:2027,month:4};
const students:ClassFeeStudent[]=[
 {id:'one',studentId:'A',name:'A',startMonth:old,revision:0,feeHistory:[{effectiveFrom:old,amount:1000},{effectiveFrom:future,amount:1300},{effectiveFrom:later,amount:1600}]},
 {id:'two',studentId:'B',name:'B',startMonth:later,revision:1,feeHistory:[{effectiveFrom:later,amount:900}]},
];
const rows=planClassFee(students,[],current,1200);
assert.equal(rows.length,2);
assert.equal(rows[0].before,1000);assert.equal(rows[0].from.month,12);
assert.deepEqual(rows[0].replaced,[future,later]);
assert.deepEqual(rows[1].from,later,'later enrolment begins at its own first month');
assert.equal(rows[1].before,900);
const now=new Date('2026-12-06T00:00:00Z');
const changed=replacedClassHistory(students[0].feeHistory,rows[0].from,1200,'Annual adjustment','507f1f77bcf86cd799439011',now);
assert.equal(changed.length,2,'later plans replaced rather than overriding this class price');
assert.equal(feeInMonth(changed,old),1000,'historic dues untouched');
assert.equal(feeInMonth(changed,current),1200);
assert.equal(feeInMonth(changed,later),1200);
assert.equal(changed[1].reason,'Annual adjustment');assert.equal(changed[1].changedAt,now);
const dues=calculateStudentDues({startMonth:old,feeHistory:changed,holds:[],status:'active',payments:{'2026-10':1000},waivers:new Set()},new Date('2026-12-20T10:00:00Z'),1);
assert.deepEqual(dues.months.map(m=>[m.year,m.month,m.due]),[[2026,11,1000],[2026,12,1200]],'dues engine preserves settled historic price and bills the new month at the class price');
assert.deepEqual(planClassFee(students,[{student:'one',year:2027,month:9}],current,1200).map(x=>x.paidMonth),['2027-09',null], 'even a later prepaid month blocks the entire class');
assert.deepEqual(planClassFee(students,[{student:'two',year:2027,month:4}],current,1200).map(x=>x.paidMonth),[null,'2027-04']);
const state={active:true,monthlyFee:1000};
const fp=classFeeFingerprint(state,students,[],current,1200);
assert.notEqual(fp,classFeeFingerprint(state,[{...students[0],revision:1},students[1]],[],current,1200));
assert.notEqual(fp,classFeeFingerprint(state,students,[{student:'one',year:2027,month:5}],current,1200));
assert.notEqual(fp,classFeeFingerprint(state,[...students].reverse(),[],current,1200));
assert.notEqual(fp,classFeeFingerprint(state,students,[],current,1300));
console.log('Class fee rules: individual exceptions, later enrolment, future planned steps, prior-month price, prepaid blockers and preview fingerprints.');
