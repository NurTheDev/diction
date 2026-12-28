import {clockMinutes} from './time';

export type DayOfTimes={dayType?:string;periods:{start:string;end:string;deletedAt?:Date|null}[]};
export interface UsualTime{start:string;end:string;days:number}

/** When a class usually sits: the first start and last end that most of its class days share. Exam days and days off do not count. */
export function usualTime(week:readonly DayOfTimes[]):UsualTime|null{
  const seen=new Map<string,number>();let days=0;
  for(const day of week){
    const live=(day.dayType||'class')==='class'?day.periods.filter(period=>!period.deletedAt):[];
    if(!live.length)continue;
    days++;
    const start=live.reduce((a,b)=>clockMinutes(b.start)<clockMinutes(a.start)?b:a).start,end=live.reduce((a,b)=>clockMinutes(b.end)>clockMinutes(a.end)?b:a).end;
    seen.set(`${start}|${end}`,(seen.get(`${start}|${end}`)||0)+1);
  }
  const top=[...seen].sort((a,b)=>b[1]-a[1])[0];
  if(!top)return null;
  const [start,end]=top[0].split('|');
  return {start,end,days};
}
