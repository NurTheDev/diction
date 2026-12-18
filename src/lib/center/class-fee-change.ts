import {createHash} from 'node:crypto';
import {feeInMonth,monthIndexOf,monthWordOf,type FeeStepRow} from './student-changes';
import type {YearMonth} from './month-status';

export type ClassFeeStudent={id:string;studentId:string;name:string;startMonth:YearMonth;revision:number;
  feeHistory:FeeStepRow[]};
export type ClassFeeRow={id:string;studentId:string;name:string;from:YearMonth;before:number;after:number;
  replaced:YearMonth[];paidMonth:string|null};
export type PaymentMonth={student:string;year:number;month:number};

/** Preview and save use exactly the same plan; never silently skip a paid or late-starting child. */
export function planClassFee(students:ClassFeeStudent[],payments:PaymentMonth[],month:YearMonth,amount:number){
  const paid=new Map<string,string>();
  for(const payment of payments){
    const key=monthWordOf({year:payment.year,month:payment.month});
    if(monthIndexOf({year:payment.year,month:payment.month})>=monthIndexOf(month)
      &&(!paid.has(payment.student)||key<paid.get(payment.student)!))paid.set(payment.student,key);
  }
  const rows:ClassFeeRow[]=students.map(student=>{
    const from=monthIndexOf(student.startMonth)>monthIndexOf(month)?student.startMonth:month;
    return {id:student.id,studentId:student.studentId,name:student.name,from,
      before:feeInMonth(student.feeHistory,from),after:amount,
      replaced:student.feeHistory.filter(step=>monthIndexOf(step.effectiveFrom)>=monthIndexOf(from)).map(step=>step.effectiveFrom),
      paidMonth:paid.get(student.id)||null};
  });
  return rows;
}
export function replacedClassHistory(history:FeeStepRow[],from:YearMonth,amount:number,reason:string,actorId:string,now:Date):FeeStepRow[]{
  return [...history.filter(step=>monthIndexOf(step.effectiveFrom)<monthIndexOf(from)),
    {effectiveFrom:from,amount,reason,changedBy:actorId,changedAt:now}];
}
/** The preview is a consent to *this* roll, history, payments and class preset, not merely a count. */
export function classFeeFingerprint(classState:unknown,students:ClassFeeStudent[],payments:PaymentMonth[],month:YearMonth,amount:number){
  return createHash('sha256').update(JSON.stringify({classState,students:students.map(s=>({
    id:s.id,revision:s.revision,startMonth:s.startMonth,feeHistory:s.feeHistory})),
    payments:payments.sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b))),month,amount})).digest('hex');
}
