import assert from 'node:assert/strict';
import {examOnlyFees,examOnlyPaymentAllowed,examOnlyStopAllowed} from '../src/lib/exams/exam-only-fees';
const one={plan:'one_time' as const,amount:700,startMonth:'2026-12',status:'active' as const};
assert.deepEqual(examOnlyFees(one,[],'2027-03').rows,[{month:'',charge:700,paid:0,due:700}],
  'one-time admission never accrues a second charge in later months');
assert.equal(examOnlyPaymentAllowed(one,[], '',300,'2027-03'),true);
assert.equal(examOnlyPaymentAllowed(one,[{month:'',amount:300}], '',401,'2027-03'),false,'overpayment refused');
assert.equal(examOnlyPaymentAllowed(one,[{month:'',amount:300}], '',400,'2027-03'),true,'installments allowed');
const monthly={plan:'monthly' as const,amount:250,startMonth:'2026-12',status:'active' as const};
const paid=[{month:'2026-12',amount:150},{month:'2026-12',amount:100},{month:'2027-02',amount:250}];
const report=examOnlyFees(monthly,paid,'2027-03');
assert.deepEqual(report.rows.map(r=>[r.month,r.charge,r.paid,r.due]),[
  ['2026-12',250,250,0],['2027-01',250,0,250],['2027-02',250,250,0],['2027-03',250,0,250],
]);
assert.equal(report.charged,1000);assert.equal(report.paid,500);assert.equal(report.due,500);
assert.equal(examOnlyPaymentAllowed(monthly,paid,'2026-12',1,'2027-03'),false,'settled month cannot receive another payment');
assert.equal(examOnlyPaymentAllowed(monthly,paid,'2027-01',200,'2027-03'),true);
assert.equal(examOnlyPaymentAllowed(monthly,paid,'2027-01',251,'2027-03'),false);
assert.equal(examOnlyPaymentAllowed(monthly,paid,'2026-11',100,'2027-03'),false,'no pre-admission bill');
assert.equal(examOnlyPaymentAllowed(monthly,paid,'2028-04',100,'2027-03'),false,'future payment window is bounded');
assert.equal(examOnlyStopAllowed(monthly,paid,'2027-02','2027-03'),false,'a prepaid future month cannot become unbilled');
assert.equal(examOnlyStopAllowed(monthly,paid,'2027-03','2027-03'),true,'the first unpaid future month can stop the plan');
assert.equal(examOnlyStopAllowed(monthly,[{month:'2027-02',amount:250,status:'void'}],'2027-02','2027-03'),true,'a void receipt does not block stopping');
assert.equal(examOnlyStopAllowed(one,[],'2027-02','2027-03'),false,'the one-time plan has no monthly stop');
const stopped=examOnlyFees({...monthly,status:'closed',endMonth:'2027-01'},paid,'2027-12');
assert.deepEqual(stopped.rows.map(r=>r.month),['2026-12','2027-01'],'stopping ends future monthly charges');
assert.equal(stopped.due,250,'old unpaid month remains owed');
assert.equal(examOnlyFees(monthly,[{month:'2026-12',amount:250,status:'void'}],'2026-12').due,250,'void payment is not counted');
assert.equal(examOnlyFees(monthly,[{month:'2027-01',amount:250}],'2026-12').due,250,'future prepayment does not erase this month’s unpaid charge');
console.log('Exam-only fees: one-time, monthly, partial receipts, future payments, overpayment, stop and void rules passed.');
