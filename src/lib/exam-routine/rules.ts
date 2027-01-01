/** Exam notices are scoped to an actual class shift and calendar month, never to a weekday. */
export const validMonth=(value:string)=>/^(19|20|21)\d{2}-(0[1-9]|1[0-2])$/.test(value);
export function validDate(date:string,month:string){
  if(!validMonth(month)||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!date.startsWith(month+'-'))return false;
  const parsed=new Date(date+'T00:00:00Z');return !Number.isNaN(+parsed)&&parsed.toISOString().slice(0,10)===date;
}
export const keyOf=(subject:string)=>subject.normalize('NFKC').trim().toLowerCase();
/** One line of a day: the subject, and the departments when only some of them sit it. */
export const lineKey=(subject:string,groups:readonly string[]=[])=>keyOf(subject)+(groups.length?`|${[...groups].sort().join('+')}`:'');
export type ShiftGroup={shift?:string;shifts?:string[]};
/** Existing single-shift records remain readable. A multi-shift child needs an explicit assignment. */
export function shiftsOf(group:ShiftGroup){return [...new Set((group.shifts?.length?group.shifts:[group.shift||'general']).filter(Boolean))];}
export function assignedShift(group:ShiftGroup,studentShift:string){
  const choices=shiftsOf(group);
  return studentShift&&choices.includes(studentShift)?studentShift:choices.length===1?choices[0]:null;
}
export function validateEntry(entry:{date:string;month:string;subject:string;syllabus:string;fullMarks:number;passMarks:number}){
  if(!validDate(entry.date,entry.month)||!entry.subject.trim()||entry.subject.length>100||entry.syllabus.length>1200||
    !Number.isSafeInteger(entry.fullMarks)||entry.fullMarks<1||entry.fullMarks>10000||
    !Number.isSafeInteger(entry.passMarks)||entry.passMarks<0||entry.passMarks>entry.fullMarks)throw Error('INVALID_ENTRY');
}
