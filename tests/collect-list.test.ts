import assert from 'node:assert/strict';
import {collectRow} from '../src/lib/center/collect-list';

const student={_id:'s1',name:{bn:'রাফি',en:'Rafi'},studentId:'D-101',guardianPhone:'01711111111'};
const cls={id:'c1',name:{bn:'নবম',en:'Class 9'}};

// Months arrive in any order across a year boundary; the oldest OWED month is the one the desk collects first.
const row=collectRow({student,total:1500,months:[
  {year:2027,month:1,due:500,status:'DUE'},
  {year:2026,month:11,due:0,status:'PAID'},
  {year:2026,month:12,due:500,status:'PARTIAL'},
  {year:2026,month:10,due:500,status:'DUE'},
]},cls);
assert.ok(row);
assert.deepEqual(row.oldest,{year:2026,month:10});
assert.equal(row.months,3,'paid months are not counted');
assert.equal(row.total,1500,'the dues engine total is passed through unchanged');
assert.equal(row.id,'s1');assert.equal(row.classId,'c1');assert.equal(row.phone,'01711111111');

assert.equal(collectRow({student,total:0,months:[{year:2026,month:10,due:0,status:'PAID'}]},cls),null,'a student who owes nothing is not listed');
assert.equal(collectRow({student,total:0,months:[]},cls),null);
assert.equal(collectRow({student,total:-50,months:[{year:2026,month:10,due:50,status:'DUE'}]},cls),null,'a credit is never shown as a due');

console.log('Collect list: only students who owe are listed, months are counted from owed months only, the oldest owed month (across years) is pre-picked, and totals pass through unchanged.');
