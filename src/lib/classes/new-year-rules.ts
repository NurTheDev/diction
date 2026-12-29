/**
 * What happens to one student on 1 January, as pure rules (owner, 2026-12-27).
 *
 *  - Class 7 becomes Class 8. Class 10 goes to the SSC Model Test batch and Class 12 to the HSC one.
 *  - The fee becomes the new class's fee. A student who paid something else than the old class's normal
 *    fee has a special price and keeps it. While the new class has no fee, everybody keeps the old one.
 *  - A month that is already paid is never priced again: the new fee starts after the last paid month.
 */
import {monthAt,monthIndexOf,feeInMonth,type ClassName,type ClassStepRow,type FeeStepRow} from '@/lib/center/student-changes';
import type {YearMonth} from '@/lib/center/month-status';

/** The normal fee of a class: 0 when it is free, null while nobody has set it. */
export const normalFee=(group:{monthlyFee?:number;feeFree?:boolean}):number|null=>
  Number(group.monthlyFee)>0?Number(group.monthlyFee):group.feeFree?0:null;

/** What the office said about one 1 January. */
export type NewYearAnswer={year:number;stays:boolean};
export type NewYearStudent={startMonth:YearMonth;feeHistory:FeeStepRow[];classHistory:ClassStepRow[];newYear?:NewYearAnswer|null};

/** A student who joins (or was moved into) the class only from this year on already sits in the right class: Class 8 stays Class 8. */
export function joinsThisYear(student:Pick<NewYearStudent,'startMonth'|'classHistory'>,year:number):boolean{
  const january=monthIndexOf({year,month:1}),last=student.classHistory.at(-1);
  return monthIndexOf(student.startMonth)>=january||(!!last&&monthIndexOf(last.effectiveFrom)>=january);
}

/** The first month this student sat in the class they are in. */
const joinedAt=(student:Pick<NewYearStudent,'startMonth'|'classHistory'>):number=>{
  const last=student.classHistory.at(-1);
  return Math.max(monthIndexOf(student.startMonth),last?monthIndexOf(last.effectiveFrom):0);
};
/** From November the school exams are over, and a family calls a child who finished Class 8 "Class 9". */
export const newIntake=(student:Pick<NewYearStudent,'startMonth'|'classHistory'>,year:number):boolean=>joinedAt(student)>=monthIndexOf({year:year-1,month:11});
/**
 * 1 January of `year` for one student: one class up, or already in the right class. Who came from November on may be
 * either, and only the office knows (owner, 2026-12-29): 'ask' moves nobody until somebody has answered.
 */
export function newYearStep(student:Pick<NewYearStudent,'startMonth'|'classHistory'|'newYear'>,year:number):'up'|'stays'|'ask'{
  if(student.newYear?.year===year)return student.newYear.stays?'stays':'up';
  return joinsThisYear(student,year)?'stays':newIntake(student,year)?'ask':'up';
}

type Stamp={reason:string;actor:string;now:Date};
/** The new-fee line, or null when the price stays as it is. `paid` is the last month already paid. */
export function newFeeStep(history:FeeStepRow[],oldFee:number|null,newFee:number,month:YearMonth,paid:YearMonth|null,by:Stamp):FeeStepRow|null{
  const at=Math.max(monthIndexOf(month),paid?monthIndexOf(paid)+1:0);
  // A price already planned for a later month was typed by a person: it wins.
  if(oldFee===null||history.some(step=>monthIndexOf(step.effectiveFrom)>=monthIndexOf(month)))return null;
  if(feeInMonth(history,month)!==oldFee||oldFee===newFee)return null;
  return {effectiveFrom:monthAt(at),amount:newFee,reason:by.reason,changedBy:by.actor,changedAt:by.now};
}

export type NewYearClass={id:string;name:ClassName;fee:number|null};
/** The histories of one student after the move, and whether they still wait for the new class's fee. */
export function newYearStudent(student:NewYearStudent,from:NewYearClass,to:NewYearClass,
  input:{same:boolean;month:YearMonth;year:number;paid:YearMonth|null}&Stamp):{feeHistory:FeeStepRow[];classHistory:ClassStepRow[];feeWaiting:boolean}{
  // Who came for the new year never sat in last year's class; who repeats a class did.
  const at=input.same&&newIntake(student,input.year)?joinedAt(student):monthIndexOf(input.month);
  const history=student.classHistory.length?student.classHistory:[{classGroup:from.id,name:from.name,effectiveFrom:student.startMonth}];
  const classHistory=[...history.filter(step=>monthIndexOf(step.effectiveFrom)<at),
    {classGroup:to.id,name:to.name,effectiveFrom:monthAt(at),reason:input.reason,changedBy:input.actor,changedAt:input.now}];
  if(input.same)return {feeHistory:student.feeHistory,classHistory,feeWaiting:false};
  const normal=from.fee!==null&&feeInMonth(student.feeHistory,input.month)===from.fee
    &&!student.feeHistory.some(step=>monthIndexOf(step.effectiveFrom)>=monthIndexOf(input.month));
  const step=to.fee===null?null:newFeeStep(student.feeHistory,from.fee,to.fee,input.month,input.paid,input);
  return {feeHistory:step?[...student.feeHistory,step]:student.feeHistory,classHistory,feeWaiting:to.fee===null&&normal};
}

/** How long a move can be taken back: a day, or a week when the site made it and nobody was watching. */
export const sessionUndoMs=(auto?:boolean):number=>(auto?7:1)*24*60*60*1000;

/** The shift a student keeps in the new class: their own, or the only one the old class ran. */
export function keptShift(own:string|undefined,ran:readonly string[]):string{
  const set=own&&own!=='general'?own:'';
  return set||(ran.length===1&&ran[0]!=='general'?ran[0]:'');
}
