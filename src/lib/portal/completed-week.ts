import {dhakaDay} from '@/lib/admin/today';
const DAY=86400000;
export function weekDay(day:string,by:number):string{return new Date(Date.parse(`${day}T00:00:00Z`)+by*DAY).toISOString().slice(0,10)}
/** The last fully finished Mon–Sun period in Dhaka; Friday therefore reports the previous week. */
export function lastCompletedWeek(now=new Date()):{start:string;end:string}{
  const day=dhakaDay(now),weekday=(new Date(`${day}T00:00:00Z`).getUTCDay()+6)%7;
  const start=weekDay(day,-weekday-7);
  return {start,end:weekDay(start,6)};
}
/** Reject a fabricated, incomplete or non-Monday week from a link. */
export function completedWeek(start:string,now=new Date()):{start:string;end:string}|null{
  if(!/^\d{4}-\d{2}-\d{2}$/.test(start))return null;
  const parsed=new Date(`${start}T00:00:00Z`);
  if(!Number.isFinite(parsed.getTime())||parsed.toISOString().slice(0,10)!==start||parsed.getUTCDay()!==1)return null;
  const end=weekDay(start,6);
  return end<=lastCompletedWeek(now).end?{start,end}:null;
}
export function weeklyReportPath(locale:string,role:'parent'|'student',student:string,start:string){
  return `/${locale}/${role==='parent'?'parent':'dashboard'}/weekly?student=${student}&week=${start}`;
}
