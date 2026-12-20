import {MAX_TRIAL_WINDOW_DAYS,trialGroupGrade,trialYearEnd} from './trial-program-rules';

/** Dhaka weekdays use JavaScript's Sunday=0 … Saturday=6; one time applies on each chosen day. */
export const trialWeekdays=[0,1,2,3,4,5,6] as const;
export function validWeeklySchedule(days:unknown,start:unknown,end:unknown):boolean{
  if(!Array.isArray(days)||!days.length||days.length>7||days.some(day=>!Number.isInteger(day)||day<0||day>6)||new Set(days).size!==days.length)return false;
  const clock=/^([01]\d|2[0-3]):[0-5]\d$/;
  return typeof start==='string'&&typeof end==='string'&&clock.test(start)&&clock.test(end)&&start<end;
}
export function batchMatchesClass(grade:string,group:{name:{bn:string;en:string};active:boolean}|null):boolean{
  return !!group?.active&&trialGroupGrade(group.name)===Number(grade);
}
/** Date-only arithmetic uses UTC so the Dhaka calendar day cannot drift with server timezone. */
export function trialBatchDates(days:number[],from:string,today:string,limit=45,windowDays=MAX_TRIAL_WINDOW_DAYS):string[]{
  if(!/^(?:\d{4})-\d{2}-\d{2}$/.test(from)||!validWeeklySchedule(days,'08:00','09:00')||limit<1)return [];
  const start=Date.parse(`${from}T00:00:00Z`),base=Date.parse(`${today}T00:00:00Z`);
  if(!Number.isFinite(start)||!Number.isFinite(base)||new Date(start).toISOString().slice(0,10)!==from)return [];
  const dates:string[]=[];
  for(let step=0;step<=windowDays&&dates.length<limit;step++){
    const date=new Date(start+step*86400000);
    if(date.getTime()<base||date.getTime()>base+windowDays*86400000||date.toISOString().slice(0,10)>trialYearEnd(today))continue;
    if(days.includes(date.getUTCDay()))dates.push(date.toISOString().slice(0,10));
  }
  return dates;
}
export function validBatchTrialDates(selected:string[],weekdays:number[],today:string):boolean{
  if(selected.length<1||selected.length>30||new Set(selected).size!==selected.length||
    selected.some((day,i)=>i>0&&day<=selected[i-1]))return false;
  return selected.every(date=>trialBatchDates(weekdays,date,today,1)[0]===date);
}
