import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {unpaidForMonth,type MonthRoll} from '../src/lib/center/this-month-unpaid';
const now=new Date('2026-01-05T04:00:00Z'); // Jan 5 in Dhaka, BEFORE fee due day
const month={year:2026,month:1};
const previous={year:2025,month:12};
const row=(n:number,changes:Partial<MonthRoll>={}):MonthRoll=>({_id:new mongoose.Types.ObjectId(String(n).padStart(24,'0')),name:{bn:`Student ${n}`},studentId:`T${n}`,startMonth:previous,feeHistory:[{effectiveFrom:previous,amount:800},{effectiveFrom:month,amount:1000}],holds:[],...changes});
const students=[row(1),row(2),row(3),row(4),row(5),row(6,{holds:[{start:month}]}),row(7,{startMonth:{year:2026,month:2}}),row(8,{feeHistory:[{effectiveFrom:previous,amount:0}]}),row(9)];
const pay=new Map([[String(students[1]._id),400],[String(students[2]._id),1000],[String(students[3]._id),1200]]);
const waived=new Set([String(students[4]._id)]);
const found=unpaidForMonth(students,pay,waived,now,10);
assert.deepEqual(found.map(r=>r.student.studentId),['T1','T2','T9']);
assert.deepEqual(found.map(r=>({fee:r.fee,paid:r.paid,due:r.due})),[{fee:1000,paid:0,due:1000},{fee:1000,paid:400,due:600},{fee:1000,paid:0,due:1000}]);
assert.equal(unpaidForMonth([row(1,{holds:[{start:previous,end:month}]})],new Map(),new Set(),now,10).length,0);
assert.equal(unpaidForMonth([row(1)],new Map([[String(students[0]._id),800]]),new Set(),now,10)[0].due,200,'Old price does not replace current price');
console.log('Current-month checklist rules passed: before due day, partial, waiver, hold, not enrolled, zero fee and full/overpaid.');
