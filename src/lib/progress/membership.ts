/** A report belongs to the class the student was in during that month, not their current class. */
export type Month = {year:number;month:number};
export type ClassStep = {classGroup:unknown; effectiveFrom:Month};
export type Membership = {classGroup:unknown;startMonth:Month;classHistory?:ClassStep[]};
const key = (month:Month) => month.year * 12 + month.month;
export function classDuring(student:Membership, month:string):string|null {
  const at={year:Number(month.slice(0,4)),month:Number(month.slice(5,7))};
  if(key(at)<key(student.startMonth)) return null;
  const steps=(student.classHistory || []).slice().sort((a,b)=>key(a.effectiveFrom)-key(b.effectiveFrom));
  if(!steps.length) return String(student.classGroup);
  const step=steps.filter(item=>key(item.effectiveFrom)<=key(at)).at(-1);
  return step ? String(step.classGroup) : null; // Never guess a class before the first recorded step.
}
