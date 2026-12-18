import {createHash} from 'node:crypto';
import {feeInMonth,monthIndexOf,monthWordOf,type FeeStepRow,type ClassStepRow} from './student-changes';
import type {YearMonth} from './month-status';
export type SessionStudent={id:string;studentId:string;name:string;status:'active'|'on_hold';startMonth:YearMonth;
  revision:number;updatedAt:Date;feeHistory:FeeStepRow[];classHistory:ClassStepRow[]};
export type SessionRow={id:string;studentId:string;name:string;status:string;from:YearMonth;before:number;after:number;
  futureClassPlan:boolean;replacedFees:YearMonth[];paidMonth:string|null;selected:boolean};
export type SessionPayment={student:string;year:number;month:number};
export function sessionRows(students:SessionStudent[],selected:string[],payments:SessionPayment[],month:YearMonth,amount:number):SessionRow[]{
 const chosen=new Set(selected);
 return students.map(s=>{
  const from=monthIndexOf(s.startMonth)>monthIndexOf(month)?s.startMonth:month;
  const paid=payments.filter(p=>p.student===s.id&&monthIndexOf({year:p.year,month:p.month})>=monthIndexOf(month))
    .map(p=>monthWordOf({year:p.year,month:p.month})).sort()[0]||null;
  return {id:s.id,studentId:s.studentId,name:s.name,status:s.status,from,before:feeInMonth(s.feeHistory,from),after:amount,
    futureClassPlan:s.classHistory.some((step,i)=>i>0&&monthIndexOf(step.effectiveFrom)>=monthIndexOf(from)),
    replacedFees:s.feeHistory.filter(step=>monthIndexOf(step.effectiveFrom)>=monthIndexOf(from)).map(step=>step.effectiveFrom),
    paidMonth:paid,selected:chosen.has(s.id)};
 });
}
export function promotedHistories(s:SessionStudent,from:YearMonth,source:string,sourceName:{bn:string;en?:string},
 target:string,targetName:{bn:string;en?:string},amount:number,reason:string,actor:string,now:Date){
 const before=monthIndexOf(from);
 // Legacy student records may have no class timeline. Backfill the source so the old months do not
 // disappear from the history when this move writes its first dated step.
 const history=s.classHistory.length?s.classHistory:monthIndexOf(s.startMonth)<before
   ?[{classGroup:source,name:sourceName,effectiveFrom:s.startMonth}]:[];
 return {
  feeHistory:[...s.feeHistory.filter(step=>monthIndexOf(step.effectiveFrom)<before),
    {effectiveFrom:from,amount,reason,changedBy:actor,changedAt:now}],
  classHistory:[...history.filter(step=>monthIndexOf(step.effectiveFrom)<before),
    {classGroup:target,name:targetName,effectiveFrom:from,reason,changedBy:actor,changedAt:now}],
 };
}
export function sessionFingerprint(classes:unknown,students:SessionStudent[],selected:string[],payments:SessionPayment[],month:YearMonth){
 const chosen=new Set(selected);
 return createHash('sha256').update(JSON.stringify({classes,month,selected:[...chosen].sort(),students:students.map(s=>({
  id:s.id,status:s.status,startMonth:s.startMonth,revision:s.revision,updatedAt:s.updatedAt,
  feeHistory:s.feeHistory,classHistory:s.classHistory})),payments:payments.filter(p=>chosen.has(p.student)).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)))})).digest('hex');
}
