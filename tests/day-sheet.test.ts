import assert from 'node:assert/strict';
import {daySheetReceipts} from '../src/lib/reports/day-sheet';
import {dailyBreakdown,type PaymentRow} from '../src/lib/reports/collections';
const row=(id:string,extra:Partial<PaymentRow>={}):PaymentRow=>({id,studentKey:'studentA',studentId:'A',studentName:'Student A',classLabel:'Nine',
  type:'monthly',otherLabel:'',monthKey:'2026-11',amount:1000,receiptNo:'10',groupId:'requestA',paidOn:'2026-12-06',operatorId:'cashierA',operatorName:'Cashier A',note:'',...extra});
const rows=[
  row('a'),row('b',{monthKey:'2026-12',amount:800}),row('c',{type:'other',monthKey:null,otherLabel:'Books',amount:200}),
  row('d',{studentKey:'studentB',studentId:'B',studentName:'Student B',amount:500}), // same printed number, different child
  row('e',{groupId:'requestB',amount:250}), // separate receipt even for same student and number
  row('f',{paidOn:'2026-12-07',amount:100}),row('g',{operatorId:'cashierB',operatorName:'Cashier B',amount:300}),
  row('h',{receiptNo:'',amount:150}),row('i',{receiptNo:'',amount:100}), // cannot group unknown receipts
];
const scope=dailyBreakdown(rows.filter(r=>r.paidOn==='2026-12-06'),'cashierA');
const result=daySheetReceipts(scope.rows);
assert.equal(result.receipts.length,5);
assert.deepEqual(result.receipts[0].months,['2026-11','2026-12']);
assert.deepEqual(result.receipts[0].extras,[{type:'other',otherLabel:'Books'}]);
assert.equal(result.receipts[0].amount,2000,'cash after discount comes from payment rows, not the face fee');
assert.deepEqual(result.receipts.slice(1).map(r=>r.amount),[500,250,150,100]);
assert.equal(result.total,scope.total,'receipt-level total equals the existing filtered money report');
assert.equal(daySheetReceipts([]).total,0);
assert.throws(()=>daySheetReceipts([row('bad',{amount:NaN})]),/DAY_SHEET_INVALID_AMOUNT/);
assert.throws(()=>daySheetReceipts([row('bad',{amount:-1})]),/DAY_SHEET_INVALID_AMOUNT/);
console.log('Day sheet passed: line grouping, shared number split, discounts, unknown numbers, operator/date filter and existing cash total.');
