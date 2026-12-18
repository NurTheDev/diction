import assert from 'node:assert/strict';
import {monthEndWindow,monthEndFamilies,type MonthEndRow} from '../src/lib/center/month-end-snapshot';
for(const [instant,year,month] of [
 ['2026-02-28T17:55:00Z',2026,2],['2028-02-29T17:59:00Z',2028,2],
 ['2026-12-31T17:55:00Z',2026,12],['2026-04-30T17:57:00Z',2026,4]] as const)
 assert.deepEqual(monthEndWindow(new Date(instant)),{year,month});
for(const instant of ['2026-02-27T17:55:00Z','2026-02-28T17:54:00Z','2026-02-28T18:00:00Z','2028-02-28T17:55:00Z','2026-12-30T17:55:00Z'])
 assert.equal(monthEndWindow(new Date(instant)),null,`do not backfill outside actual last five minutes: ${instant}`);
const row=(student:string,phone:string,amountDue:number):MonthEndRow=>({student,studentId:student,nameBn:student,classGroup:'class',classNameBn:'Class',guardianPhone:phone,amountDue});
const families=monthEndFamilies([row('1','01711111111',500),row('2','+8801711111111',700),row('3','not a phone',900),row('4','',600)]);
assert.deepEqual(families.map(f=>[f.total,f.members.map(m=>m.student)]),[[1200,['1','2']],[900,['3']],[600,['4']]],'validated shared phone joins family; missing or invalid phone never joins different students');
assert.throws(()=>monthEndFamilies([row('invalid','',0)]),/INVALID_DUE/);
console.log('Month-end window covers real last five Dhaka minutes including leap year; family totals group validated phones only.');
