import {z} from 'zod';

export const dayWord=z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/).refine(s=>{const d=new Date(`${s}T00:00:00Z`);return !Number.isNaN(d.getTime())&&d.toISOString().slice(0,10)===s});
export const feedbackText=z.string().trim().max(500);
export const trialDays=z.array(dayWord).refine(days=>(days.length===3||days.length===5)&&new Set(days).size===days.length&&days.every((day,i)=>!i||days[i-1]<day));
export function validTrialDates(days:string[],today:string){return trialDays.safeParse(days).success&&days.every(day=>day>=today&&day<=new Date(Date.parse(`${today}T00:00:00Z`)+90*86400000).toISOString().slice(0,10))}
export type TrialDayCheck={date:string;present:boolean|null;staffFeedback?:{liked:boolean}|null;selfFeedback?:{liked:boolean}|null};
export function positiveFeedback(days:TrialDayCheck[]){
  const final=[...days].reverse().find(d=>d.present===true);
  // The family's answer wins if both sides recorded an opinion on the last attended day.
  return final?.selfFeedback?.liked??final?.staffFeedback?.liked??false;
}
export function readyForEnrollment(days:TrialDayCheck[],today:string){return (days.length===3||days.length===5)&&days.every(d=>d.date<=today&&d.present!==null&&(d.present===false||!!(d.staffFeedback||d.selfFeedback)))&&positiveFeedback(days)}
