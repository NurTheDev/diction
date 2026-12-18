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

import {matchesDue,nextReceipt} from '../src/lib/center/collect-list';
const r={name:{bn:'রাফি আহমেদ',en:'Rafi Ahmed'},studentId:'D-101',phone:'01711111111'};
assert.ok(matchesDue(r,''),'an empty filter shows everyone');
assert.ok(matchesDue(r,'rafi'),'English name, any case');
assert.ok(matchesDue(r,'রাফি'),'Bangla name');
assert.ok(matchesDue(r,'d-101'),'student ID');
assert.ok(matchesDue(r,'০১৭১১'),'phone typed in Bangla digits');
assert.ok(!matchesDue(r,'karim'),'no match');
assert.equal(nextReceipt('7704'),'7705');
assert.equal(nextReceipt('৭৭০৪'),'7705','Bangla digits are read');
assert.equal(nextReceipt('0099'),'0100','the book width is kept');
assert.equal(nextReceipt('999'),'1000');
assert.equal(nextReceipt(''),'');assert.equal(nextReceipt(null),'');assert.equal(nextReceipt('12A'),'','a receipt that is not a number gets no suggestion');
console.log('Collect list filter and receipt suggestion: name/ID/phone filter in either script; next receipt keeps the book width.');

import {repeatMonthlyOffer} from '../src/lib/center/collect-list';
const unpaid={year:2026,month:10,due:1200};
const monthly=(amount:number,status='valid',discount=0)=>({type:'monthly',status,amount,discount});
const source={status:'active',nextUnpaid:unpaid,ledger:[monthly(1000,'valid',100)]};
assert.deepEqual(repeatMonthlyOffer(source),{year:2026,month:10,due:1200,amount:1000},
  'draft copies the previous monthly line before discount, even when the current due differs');
assert.deepEqual(repeatMonthlyOffer({...source,ledger:[{type:'other',status:'valid',amount:8000},monthly(1600,'void'),monthly(900)]}),
  {year:2026,month:10,due:1200,amount:900},'skip extras and voids; use newest valid monthly line');
assert.deepEqual(repeatMonthlyOffer({...source,nextUnpaid:{year:2025,month:12,due:200}}),
  {year:2025,month:12,due:200,amount:1000},'old arrears take precedence across years');
for(const empty of [
  {...source,status:'on_hold'}, {...source,nextUnpaid:null},
  {...source,ledger:[{type:'admission',status:'valid',amount:500}]},
  {...source,ledger:[monthly(600,'void')]}, {...source,ledger:[monthly(0)]},
  {...source,nextUnpaid:{year:2026,month:10,due:0}},
])assert.equal(repeatMonthlyOffer(empty),null,'no valid monthly amount or eligible unpaid month => no shortcut');
console.log('Repeat monthly payment: last valid face amount, oldest outstanding month, no copied extras or discount, no unsafe offer.');
