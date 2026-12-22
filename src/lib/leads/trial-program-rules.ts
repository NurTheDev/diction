import {z} from 'zod';

/** A teacher chooses the length for this visitor; 3 and 5 are examples, not fixed programs. */
export const DEFAULT_TRIAL_DAYS=3;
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
/** 'ready' is an old saved word; it means the same as 'active'. */
export const OPEN_TRIAL=['active','ready'];
export const isOpenTrial=(status:string):boolean=>OPEN_TRIAL.includes(status);
/** The next class dates from `from` (included). UTC arithmetic, so no server timezone moves a day. */
export function nextClassDays({from,count,weekdays,offDays=[],holidays=[]}:{from:string;count:number;weekdays?:number[];offDays?:number[];holidays?:string[]}):string[]{
  const start=Date.parse(`${from}T00:00:00Z`),out:string[]=[];
  for(let step=0;Number.isFinite(start)&&step<60&&out.length<count;step++){
    const at=new Date(start+step*86400000),day=at.toISOString().slice(0,10),weekday=at.getUTCDay();
    if((!weekdays?.length||weekdays.includes(weekday))&&!offDays.includes(weekday)&&!holidays.includes(day))out.push(day);
  }
  return out;
}
export type TrialDayCheck={date:string;present:boolean|null;staffFeedback?:{liked:boolean}|null;selfFeedback?:{liked:boolean}|null};
export function positiveFeedback(days:TrialDayCheck[]){
  const final=[...days].reverse().find(d=>d.present===true);
  // The family's answer wins if both sides recorded an opinion on the last attended day.
  return final?.selfFeedback?.liked??final?.staffFeedback?.liked??false;
}
export function trialReviewDue(days:Pick<TrialDayCheck,'date'>[],today:string){return !!days.length&&days[days.length-1].date<today}
