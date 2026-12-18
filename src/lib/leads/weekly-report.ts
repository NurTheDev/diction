import 'server-only';
import {Lead} from '@/models/Lead';
import {LEAD_SOURCES,type LeadSource} from './vocab';
import {dhakaDay} from '@/lib/admin/today';
const shift=(day:string,by:number)=>new Date(Date.parse(`${day}T00:00:00Z`)+by*86400000).toISOString().slice(0,10);
export function lastCompletedVisitorWeek(now=new Date()){
 const today=dhakaDay(now),weekday=new Date(`${today}T00:00:00Z`).getUTCDay();
 const daysSinceSaturday=(weekday-6+7)%7;
 const start=shift(today,-daysSinceSaturday-7);
 return {start,end:shift(start,6)};
}
export function visitorWeek(start:string,now=new Date()){
 const m=/^\d{4}-\d{2}-\d{2}$/.exec(start),date=m?new Date(`${start}T00:00:00Z`):null;
 if(!date||Number.isNaN(date.getTime())||date.toISOString().slice(0,10)!==start||date.getUTCDay()!==6)return null;
 const latest=lastCompletedVisitorWeek(now);
 return start<=latest.start?{start,end:shift(start,6)}:null;
}
type SourceRow={source:string};
export function summarizeVisitorWeek(newVisitors:readonly SourceRow[],admitted:readonly SourceRow[]){
 const source=(item:SourceRow):LeadSource=>(LEAD_SOURCES as readonly string[]).includes(item.source)?item.source as LeadSource:'other';
 const rows=LEAD_SOURCES.map(key=>({source:key,newVisitors:newVisitors.filter(item=>source(item)===key).length,
  admitted:admitted.filter(item=>source(item)===key).length})).sort((a,b)=>b.admitted-a.admitted||b.newVisitors-a.newVisitors||a.source.localeCompare(b.source));
 return {newVisitors:newVisitors.length,admitted:admitted.length,rows,best:rows[0].admitted?rows[0].source:null};
}
/** The visitor date is the date they walked in, not when an operator entered the row.
 * A conversion belongs to the week its recorded event happened, even if the visit was earlier. */
export async function weeklyVisitorReport(start:string,now=new Date()){
 const week=visitorWeek(start,now);if(!week)throw Error('INVALID_COMPLETED_WEEK');
 const from=new Date(`${week.start}T00:00:00+06:00`),until=new Date(`${shift(week.end,1)}T00:00:00+06:00`);
 const [arrivals,conversions]=await Promise.all([
  Lead.find({date:{$gte:week.start,$lte:week.end},deletedAt:null}).select('source').limit(5001).lean<SourceRow[]>(),
  Lead.find({convertedAt:{$gte:from,$lt:until},deletedAt:null,$or:[{admission:{$ne:null}},{student:{$ne:null}}]})
   .select('source').limit(5001).lean<SourceRow[]>(),
 ]);
 if(arrivals.length>5000||conversions.length>5000)throw Error('WEEK_TOO_LARGE');
 return {...week,...summarizeVisitorWeek(arrivals,conversions)};
}
