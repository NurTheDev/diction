/**
 * One student's months, read from what the center already writes down: the roll, published exams, homework
 * and the teacher's ratings. Nobody has to fill or publish a report first. Missing is never zero, and two
 * months are only compared in the areas BOTH of them have.
 */
import {WEIGHTS} from './rules';

export const LIVE_PARTS=['attendance','exams','homework','classwork'] as const;
export type LivePart=(typeof LIVE_PARTS)[number];
export type Parts=Partial<Record<LivePart,number>>;
/** `rated`: homework is the teacher's rating, not the number handed in. */
export type LiveMonth={month:string;parts:Parts;value:number|null;rated:boolean;
  counts:{held:number;attended:number;exams:number;missed:number;given:number;done:number}};
/** The same weights as the monthly report; class work is its focus, behaviour and writing together. */
export const LIVE_WEIGHTS:Record<LivePart,number>={attendance:WEIGHTS.attendance,exams:WEIGHTS.exams,homework:WEIGHTS.homework,
  classwork:WEIGHTS.focus+WEIGHTS.behavior+WEIGHTS.writing};
const round=(value:number)=>Math.round(value*10)/10;
const mean=(parts:Parts,keys:readonly LivePart[]):number|null=>{
  const total=keys.reduce((sum,key)=>sum+LIVE_WEIGHTS[key],0);
  return total?keys.reduce((sum,key)=>sum+parts[key]!*LIVE_WEIGHTS[key],0)/total:null;
};
const has=(parts:Parts)=>LIVE_PARTS.filter(key=>parts[key]!==undefined);

export type MonthFacts={rolls:readonly string[];exams:readonly (number|null)[];homework:readonly boolean[];
  /** What a teacher typed. Numbers count only where the roll or the homework list says nothing; a homework
   *  rating counts first, so a rated month has the same homework here as in its report. */
  typed?:{daysHeld?:number|null;daysAttended?:number|null;homeworkAssigned?:number|null;homeworkCompleted?:number|null;
    ratings?:{homework?:number|null;focus?:number|null;behavior?:number|null;writing?:number|null}}|null};
export function liveMonth(month:string,{rolls,exams,homework,typed}:MonthFacts):LiveMonth{
  const held=rolls.length||typed?.daysHeld||0,attended=rolls.length?rolls.filter(mark=>mark!=='absent').length:typed?.daysAttended||0;
  const given=homework.length||typed?.homeworkAssigned||0,done=homework.length?homework.filter(Boolean).length:typed?.homeworkCompleted||0;
  const taken=exams.filter((mark):mark is number=>mark!==null),stars=(rating:number|null|undefined)=>rating==null?[]:[(rating-1)*25];
  const work=[...stars(typed?.ratings?.focus),...stars(typed?.ratings?.behavior),...stars(typed?.ratings?.writing)],home=stars(typed?.ratings?.homework);
  const average=(list:number[])=>round(list.reduce((sum,value)=>sum+value,0)/list.length);
  const parts:Parts={
    ...(held?{attendance:round(100*attended/held)}:{}),
    ...(taken.length?{exams:average(taken)}:{}),
    ...(home.length?{homework:home[0]}:given?{homework:round(100*done/given)}:{}),
    ...(work.length?{classwork:average(work)}:{}),
  };
  const value=mean(parts,has(parts));
  return {month,parts,rated:home.length>0,value:value===null?null:Math.round(value),counts:{held,attended,exams:taken.length,missed:exams.length-taken.length,given,done}};
}

export type Verdict='better'|'same'|'care'|'first'|'none';
export type LiveChange={now:LiveMonth|null;before:LiveMonth|null;change:number|null;parts:Parts;verdict:Verdict};
/** The newest month with something in it against the newest earlier one that shares an area with it. */
export function liveChange(months:readonly LiveMonth[]):LiveChange{
  const known=months.filter(row=>row.value!==null).sort((a,b)=>b.month.localeCompare(a.month)),now=known[0]||null;
  // Handed-in homework of one month and a rating of another are two different things.
  const shared=(row:LiveMonth)=>has(row.parts).filter(key=>now.parts[key]!==undefined&&(key!=='homework'||row.rated===now.rated));
  const before=known.slice(1).find(row=>shared(row).length)||null;
  if(!now)return {now,before:null,change:null,parts:{},verdict:'none'};
  if(!before)return {now,before,change:null,parts:{},verdict:'first'};
  const keys=shared(before),change=Math.round(mean(now.parts,keys)!-mean(before.parts,keys)!);
  return {now,before,change,parts:Object.fromEntries(keys.map(key=>[key,Math.round(now.parts[key]!-before.parts[key]!)])),
    verdict:change>=3?'better':change<=-3?'care':'same'};
}
