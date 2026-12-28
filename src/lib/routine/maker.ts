/**
 * The routine maker's arithmetic: subjects, teachers and a clock in, one week out. Pure and client-safe.
 *
 * It never puts a teacher in two classes at the same minute: a lesson that fits nowhere is reported in
 * `left` rather than forced in, because the screen can say so and a person can decide.
 */
import {clockMinutes,clockOfMinutes,overlaps} from './time';

export interface MakerSubject{bn:string;en:string;teacher:string;perWeek:number}
export interface MakerSlot{start:string;end:string}
export interface MadePeriod extends MakerSlot{weekday:number;subjectBn:string;subjectEn:string;teacher:string}
export interface MadeWeek{periods:MadePeriod[];left:{bn:string;en:string;count:number}[];empty:number}
/** A period another class already has: whose it is and when. */
export interface BusySlot{weekday:number;start:string;end:string;teacher?:string|null}

/** The periods of one day: a start, a length, how many, and one break after the period it names (0 = none). */
export function daySlots({start,minutes,count,breakAfter,breakMinutes}:
  {start:string;minutes:number;count:number;breakAfter:number;breakMinutes:number}):MakerSlot[]{
  const slots:MakerSlot[]=[];let at=clockMinutes(start);
  for(let index=0;index<count&&at+minutes<24*60;index++){
    slots.push({start:clockOfMinutes(at),end:clockOfMinutes(at+minutes)});
    at+=minutes+(index+1===breakAfter?breakMinutes:0);
  }
  return slots;
}

/** Share `total` periods between subjects, the first ones getting the extra. */
export function sharePeriods(total:number,subjects:number):number[]{
  if(subjects<1)return [];
  return Array.from({length:subjects},(_,index)=>Math.floor(total/subjects)+(index<total%subjects?1:0));
}

/** A small repeatable random source, so "another arrangement" is a new number and the same number is the same week. */
function randomFrom(seed:number):()=>number{
  let state=(seed+1)*2654435761>>>0;
  return ()=>{
    state=state+0x6D2B79F5>>>0;
    let value=Math.imul(state^state>>>15,1|state);
    value=value+Math.imul(value^value>>>7,61|value)^value;
    return ((value^value>>>14)>>>0)/4294967296;
  };
}

const TRIES=60;

/**
 * One week. Every try places the hardest teachers first, each lesson in the cheapest free cell: not twice
 * on one day, the emptiest day, the earliest period. The best of the tries wins.
 * shortcut: random tries, not a full search; a nearly full week with very busy teachers may leave a lesson
 * out that a solver could still place. Upgrade when `left` shows up in weeks that a person can fill by hand.
 */
export function makeWeek({days,slots,subjects,busy,seed=0}:
  {days:readonly number[];slots:readonly MakerSlot[];subjects:readonly MakerSubject[];busy:readonly BusySlot[];seed?:number}):MadeWeek{
  const taken=(teacher:string,weekday:number,slot:MakerSlot):boolean=>!!teacher&&busy.some(other=>
    String(other.teacher||'')===teacher&&other.weekday===weekday&&overlaps(slot.start,slot.end,other.start,other.end));
  const open=subjects.map(subject=>days.map(day=>slots.map(slot=>!taken(subject.teacher,day,slot))));
  const room=open.map(week=>week.flat().filter(Boolean).length);
  const random=randomFrom(seed);
  let best:{cost:number;cells:(number|null)[][];left:number[]}|null=null;
  for(let attempt=0;attempt<TRIES&&(!best||best.cost>0);attempt++){
    const cells:(number|null)[][]=days.map(()=>slots.map(()=>null)),left=subjects.map(()=>0);
    const order=subjects.map((subject,index)=>({index,at:room[index]-subject.perWeek*2+random()*6})).sort((a,b)=>a.at-b.at);
    for(const {index} of order)for(let lesson=0;lesson<subjects[index].perWeek;lesson++){
      let pick:{day:number;slot:number;score:number}|null=null;
      cells.forEach((day,dayAt)=>day.forEach((cell,slotAt)=>{
        if(cell!==null||!open[index][dayAt][slotAt])return;
        const score=day.filter(own=>own===index).length*100+day.filter(own=>own!==null).length*10+slotAt+random()*8;
        if(!pick||score<pick.score)pick={day:dayAt,slot:slotAt,score};
      }));
      const chosen=pick as {day:number;slot:number}|null;
      if(chosen)cells[chosen.day][chosen.slot]=index;else left[index]++;
    }
    const cost=left.reduce((sum,count)=>sum+count*1000,0)+cells.reduce((sum,day)=>{
      const filled=day.filter(cell=>cell!==null),last=day.reduce<number>((at,cell,index)=>cell===null?at:index+1,0);
      // The same subject again on one day, then a hole between two periods.
      return sum+(filled.length-new Set(filled).size)*50+(last-filled.length)*20;
    },0);
    if(!best||cost<best.cost)best={cost,cells,left};
  }
  const cells=best?.cells||[];
  return {
    periods:cells.flatMap((day,dayAt)=>day.flatMap((cell,slotAt)=>cell===null?[]:[{weekday:days[dayAt],...slots[slotAt],
      subjectBn:subjects[cell].bn,subjectEn:subjects[cell].en,teacher:subjects[cell].teacher}])),
    left:(best?.left||[]).flatMap((count,index)=>count?[{bn:subjects[index].bn,en:subjects[index].en,count}]:[]),
    empty:cells.flat().filter(cell=>cell===null).length,
  };
}

/**
 * The subjects the maker opens with: what the week already teaches, else who is written down for this class,
 * else the usual subjects of such a class (0 a week: the screen shares the periods out).
 */
export function startRows(week:readonly {bn:string;en:string;teacher:string}[],assigned:readonly MakerSubject[],usual:readonly {bn:string;en:string}[]):MakerSubject[]{
  const rows=new Map<string,MakerSubject>();
  for(const period of week){
    const row=rows.get(period.bn)||{...period,perWeek:0};
    rows.set(period.bn,{...row,teacher:row.teacher||period.teacher,perWeek:row.perWeek+1});
  }
  if(!rows.size)for(const row of [...assigned,...usual.map(name=>({...name,teacher:'',perWeek:0}))])if(!rows.has(row.bn))rows.set(row.bn,row);
  return [...rows.values()].slice(0,20);
}
