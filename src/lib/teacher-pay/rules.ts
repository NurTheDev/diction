/** What one class is worth, and when an admin has to look at it first. Pure: no database, no clock of its own. */
import {clockMinutes} from '@/lib/routine/time';

export interface PayRules{lateMinutes:number;shortMinutes:number;longMinutes:number;streak:number}
export interface ClassFacts{day:string;start:string;end:string;extra:boolean;absent:boolean;startedAt:Date|null;endedAt:Date|null;
  startOk:boolean;endOk:boolean;rate:number|null;longRate:number|null;pay:number|null;paid:number|null}
/** Why a class is not paid by itself. `running` is not a fault: it has not ended yet. */
export type Flag='running'|'noStart'|'noEnd'|'late'|'short'|'place'|'extra'|'noRate'|'streak';
export interface Judged{/** Minutes after the planned start, never below 0. */late:number;/** Minutes really taught. */taught:number;planned:number;
  flags:Flag[];/** What the rules say it is worth, flags aside. */full:number|null;/** What will be paid; null waits for an admin. */pay:number|null}

/** A wall-clock time of a Dhaka day as an instant. */
export const instant=(day:string,clock:string):Date=>new Date(`${day}T${clock}:00+06:00`);
const gap=(from:Date,to:Date)=>Math.floor((to.getTime()-from.getTime())/60000);

export function judge(row:ClassFacts,rules:PayRules,now:Date,streak=false):Judged{
  const planned=row.end?clockMinutes(row.end)-clockMinutes(row.start):0,begins=instant(row.day,row.start);
  const late=row.startedAt&&!row.extra?Math.max(0,gap(begins,row.startedAt)):0;
  // Coming early is not teaching longer.
  const from=row.startedAt&&(row.extra||row.startedAt>begins)?row.startedAt:begins;
  const taught=row.startedAt&&row.endedAt?Math.max(0,gap(from,row.endedAt)):0;
  const full=(planned||taught)>=rules.longMinutes&&row.longRate!==null?row.longRate:row.rate;
  const base={late,taught,planned,full};
  if(row.paid!==null)return {...base,flags:[],pay:row.paid};
  if(row.absent)return {...base,flags:[],pay:row.pay??0};
  const flags:Flag[]=[];
  if(!row.startedAt)flags.push('noStart');
  else if(!row.endedAt)flags.push(now.getTime()<(row.end?instant(row.day,row.end):row.startedAt).getTime()+(row.end?60:240)*60000?'running':'noEnd');
  else if(planned&&taught<planned-rules.shortMinutes)flags.push('short');
  if(late>rules.lateMinutes)flags.push('late');
  if(row.startedAt&&!row.startOk||row.endedAt&&!row.endOk)flags.push('place');
  if(row.extra)flags.push('extra');
  if(streak)flags.push('streak');
  if(full===null)flags.push('noRate');
  return {...base,flags,pay:row.pay??(flags.length?null:full)};
}

/** Each class that is the last of `streak` late ones in a row; the count then starts again. Rows of one teacher, oldest first. */
export function lateStreaks(rows:readonly ClassFacts[],rules:PayRules):boolean[]{
  let run=0;
  return rows.map(row=>{
    if(row.absent||!row.startedAt||row.extra)return false;
    run=gap(instant(row.day,row.start),row.startedAt)>rules.lateMinutes?run+1:0;
    if(!rules.streak||run<rules.streak)return false;
    run=0;
    return true;
  });
}

export interface PaySum{/** Classes taught. */classes:number;/** Ready to pay, with their taka. */ready:number;amount:number;/** Waiting for an admin. */waiting:number;absent:number}
/** Unpaid classes only. */
export function paySum(rows:readonly {facts:ClassFacts;judged:Judged}[]):PaySum{
  const sum:PaySum={classes:0,ready:0,amount:0,waiting:0,absent:0};
  for(const {facts,judged} of rows){
    if(facts.paid!==null)continue;
    if(facts.absent)sum.absent++;else if(facts.startedAt)sum.classes++;
    if(judged.pay!==null){sum.ready++;sum.amount+=judged.pay}
    else if(!judged.flags.includes('running'))sum.waiting++;
  }
  return sum;
}
