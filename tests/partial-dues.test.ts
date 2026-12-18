import assert from 'node:assert/strict';
import {calculateStudentDues} from '../src/lib/center/dues';
import {partlyPaidMonths,sortPartlyPaidFirst} from '../src/lib/center/partial-dues';
const now=new Date('2026-12-20T10:00:00Z');
const start={year:2025,month:12};
const input={startMonth:start,feeHistory:[{effectiveFrom:start,amount:1000}],holds:[],status:'active' as const,waivers:new Set<string>()};
const partial=calculateStudentDues({...input,payments:{'2025-12':400,'2026-10':1000}},now,1);
assert.equal(partial.months[0].status,'DUE','the overdue label alone does not reveal partial cash');
assert.deepEqual(partlyPaidMonths(partial.months,{'2025-12':400,'2026-10':1000}).map(m=>[m.year,m.month,m.paid,m.due]),[[2025,12,400,600]],'prior-year partial monthly cash and remaining balance');
assert.deepEqual(partlyPaidMonths(partial.months,{'2025-12':0,'2026-10':1000}),[],'no payment => no partly-paid badge');
const rows=[
 {student:{name:{bn:'B'}},total:9999,partialMonths:[]},
 {student:{name:{bn:'Z'}},total:400,partialMonths:[{year:2025,month:12}]},
 {student:{name:{bn:'A'}},total:800,partialMonths:[{year:2026,month:11}]},
 {student:{name:{bn:'A'}},total:12000,partialMonths:[]},
];
assert.deepEqual(sortPartlyPaidFirst(rows).map(r=>[r.student.name.bn,r.total]),[['A',800],['Z',400],['A',12000],['B',9999]],'partials first; within both groups highest total first');
console.log('Partial dues: valid cash on an owed month, even overdue in an earlier year, with partial-first total-descending worklist order.');
