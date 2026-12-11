import type {ProgressScope} from './data';
import type {classList, roster} from './data';
import {progressStatusCounts} from './counts';

type Classes = Awaited<ReturnType<typeof classList>>;
type Roster = Awaited<ReturnType<typeof roster>>;
export type MonthlyRead =
  | {kind:'limit';entries:number}
  | {kind:'empty';entries:number}
  | {kind:'totals';entries:number;total:number;published:number;draft:number;notStarted:number;
      pending:{id:string;name:{bn:string;en?:string};shift:string;year:number;count:number}[]};

/** Reuse the monthly page's exact class/roster reads, with a bounded worker pool. No alternate data query. */
export async function readMonthlyCard(
  scope:ProgressScope, month:string, maxEntries:number, concurrency:number,
  reads:{classes:(scope:ProgressScope)=>Promise<Classes>;students:(scope:ProgressScope,id:string,month:string)=>Promise<Roster>},
  onEntries?:(count:number)=>void,
):Promise<MonthlyRead>{
  const entries=await reads.classes(scope);
  onEntries?.(entries.length);
  // Check before any roster call: totals must never silently omit an eligible class.
  if(entries.length>maxEntries)return {kind:'limit',entries:entries.length};
  if(!entries.length)return {kind:'empty',entries:0};
  const rows=new Array<Roster>(entries.length);
  let next=0,failed=false;
  await Promise.all(Array.from({length:Math.min(concurrency,entries.length)},async()=>{
    while(!failed&&next<entries.length){
      const index=next++;
      try{rows[index]=await reads.students(scope,entries[index].id,month)}
      catch(error){failed=true;throw error}
    }
  }));
  let total=0,published=0,draft=0,notStarted=0;
  const pending=[] as Extract<MonthlyRead,{kind:'totals'}>['pending'];
  for(let i=0;i<entries.length;i++){
    const counts=progressStatusCounts(rows[i]);
    if(!counts.total)continue;
    total+=counts.total;published+=counts.published;draft+=counts.draft;notStarted+=counts.notStarted;
    if(counts.total>counts.published)pending.push({id:entries[i].id,name:entries[i].name,shift:entries[i].shift,
      year:entries[i].year,count:counts.total-counts.published});
  }
  if(!total)return {kind:'empty',entries:entries.length};
  pending.sort((a,b)=>b.count-a.count||a.id.localeCompare(b.id));
  return {kind:'totals',entries:entries.length,total,published,draft,notStarted,pending:pending.slice(0,3)};
}

/** Deadline bounds the card response, not MongoDB work already started by roster() (it has no abort API). */
export async function withMonthlyDeadline<T>(operation:()=>Promise<T>,milliseconds:number):Promise<T>{
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{return await Promise.race([operation(),new Promise<never>((_,reject)=>{
    timer=setTimeout(()=>reject(new Error('MONTHLY_CARD_TIMEOUT')),milliseconds);
  })])}finally{if(timer)clearTimeout(timer)}
}
