import {z} from 'zod';
import {asciiDigits} from '@/lib/admin/format';
import {normalizeClassLabel} from './lead-class';

/** A teacher chooses the length for this visitor; 3 and 5 are examples, not fixed programs. */
export const MAX_TRIAL_DAYS=30;
export const MAX_TRIAL_WINDOW_DAYS=366;
export const dayWord=z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/).refine(s=>{const d=new Date(`${s}T00:00:00Z`);return !Number.isNaN(d.getTime())&&d.toISOString().slice(0,10)===s});
export const feedbackText=z.string().trim().max(500);
export const trialDays=z.array(dayWord).min(1).max(MAX_TRIAL_DAYS).refine(days=>new Set(days).size===days.length&&days.every((day,i)=>!i||days[i-1]<day));
/** The anniversary of a Dhaka date, clamped to February 28 after leap day. */
export function trialYearEnd(today:string):string{
  const date=new Date(`${today}T00:00:00Z`);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(today)||!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==today)return '';
  const year=date.getUTCFullYear()+1,month=date.getUTCMonth();
  return new Date(Date.UTC(year,month,Math.min(date.getUTCDate(),new Date(Date.UTC(year,month+1,0)).getUTCDate()))).toISOString().slice(0,10);
}
export function validTrialDates(days:string[],today:string){return trialDays.safeParse(days).success&&days.every(day=>day>=today&&day<=trialYearEnd(today))}
export type TrialDayCheck={date:string;present:boolean|null;staffFeedback?:{liked:boolean}|null;selfFeedback?:{liked:boolean}|null};
export function positiveFeedback(days:TrialDayCheck[]){
  const final=[...days].reverse().find(d=>d.present===true);
  // The family's answer wins if both sides recorded an opinion on the last attended day.
  return final?.selfFeedback?.liked??final?.staffFeedback?.liked??false;
}
export function readyForEnrollment(days:TrialDayCheck[],today:string){return days.length>=1&&days.length<=MAX_TRIAL_DAYS&&days.every(d=>d.date<=today&&d.present!==null&&(d.present===false||!!(d.staffFeedback||d.selfFeedback)))&&positiveFeedback(days)}
export function trialReviewDue(days:Pick<TrialDayCheck,'date'>[],today:string){return !!days.length&&days[days.length-1].date<today}

export type TrialClassOption={id:string;name:{bn:string;en:string};year:number};
/** Visitors store a grade, not a CenterClassGroup id. Never guess a group from that grade when
 * multiple active groups match. A unique match is safe to carry into the trial automatically. */
export function trialGroupGrade(name:{bn:string;en:string}):number|null{
  const numeric=/^(?:(?:class|grade|std|standard)\s*)?(\d{1,2})(?:\s*[- ]\s*[a-z]{1,3})?$/i;
  const english=/^(?:(?:class|grade)\s+)?(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?:\s+[a-z]{1,3})?$/i;
  const words=['one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve'];
  const grades=[name.bn,name.en].filter(Boolean).map(raw=>{
    const normalized=normalizeClassLabel(raw).classGroup;
    if(normalized)return normalized;
    const value=asciiDigits(raw.trim());
    const digits=numeric.exec(value);
    if(digits){const grade=Number(digits[1]);return grade>=1&&grade<=12?grade:null}
    const word=english.exec(value);
    return word?words.indexOf(word[1].toLowerCase())+1:null;
  }).filter((grade):grade is number=>grade!==null);
  return grades.length&&grades.every(grade=>grade===grades[0])?grades[0]:null;
}
export function matchingTrialClasses(grade:number|null,groups:TrialClassOption[]):TrialClassOption[]{
  return grade===null?[]:groups.filter(group=>trialGroupGrade(group.name)===grade);
}
