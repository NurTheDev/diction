/**
 * The whole centre's week at once: every class, shift and department placed together, because a teacher is
 * free or busy across all of them. Pure and client-safe.
 *
 * It starts from a random week and keeps swapping two periods of one class while that makes the week better
 * (simulated annealing). A teacher is never booked twice: a period that cannot get its teacher is still in
 * the week, without a name, and is reported with the people who are free then.
 */
import {clockMinutes} from './time';
import {JOINT,SATURDAY,activeTracks,classDays,groupsOf,jointOf,slotsFrom,type ClassPlan,type Department} from './centre-plan';

export interface MadeLesson{classId:string;
  /** The shifts that sit in it: one, or all of them on a joint day. */
  shifts:string[];group:Department;weekday:number;start:string;end:string;subjectBn:string;subjectEn:string;teacher:string;room:string}
/** Time that is already taken: another class's period, or hours a teacher cannot come. */
export interface Taken{weekday:number;start:string;end:string;teacher?:string|null;room?:string;className?:string;away?:boolean}
/** `at` is the place of the period in `lessons`. */
export interface Unplaced{at:number;teacher:string;away:boolean;free:string[]}
export interface RoomClash{room:string;weekday:number;start:string;first:string;second:string}
export interface CentreWeek{lessons:MadeLesson[];unplaced:Unplaced[];rooms:RoomClash[];
  /** Periods asked for that the days of the class have no place for. */
  over:{classId:string;shift:string;group:Department;count:number}[]}
export interface SolveClass{id:string;name:string;plan:ClassPlan}

interface Cell{weekday:number;start:string;end:string;from:number;to:number}
interface Wish{bn:string;en:string;teacher:string}
interface Row{classId:string;className:string;shifts:string[];group:Department;room:string;days:number[][];cells:Cell[];wishes:(Wish|null)[]}
interface Busy{weekday:number;from:number;to:number}

function randomFrom(seed:number):()=>number{
  let state=(seed+1)*2654435761>>>0;
  return ()=>{
    state=state+0x6D2B79F5>>>0;
    let value=Math.imul(state^state>>>15,1|state);
    value=value+Math.imul(value^value>>>7,61|value)^value;
    return ((value^value>>>14)>>>0)/4294967296;
  };
}

/** One row for each week that is arranged on its own: a shift's own days, and each joint day. */
function rowsOf({id,name,plan}:SolveClass):{rows:Row[];over:CentreWeek['over']}{
  const rows:Row[]=[],over:CentreWeek['over']=[];
  const add=(shifts:string[],group:Department,room:string,days:{weekday:number;start:string}[],perDay:number,wishes:Wish[])=>{
    const cells:Cell[]=[],byDay:number[][]=[];
    for(const day of days)byDay.push(slotsFrom(day.start,plan.minutes,perDay).map(slot=>
      cells.push({weekday:day.weekday,...slot,from:clockMinutes(slot.start),to:clockMinutes(slot.end)})-1));
    if(wishes.length>cells.length)over.push({classId:id,shift:shifts.length===1?shifts[0]:'',group,count:wishes.length-cells.length});
    rows.push({classId:id,className:name,shifts,group,room,days:byDay,cells,wishes:cells.map((_,index)=>wishes[index]||null)});
  };
  const wishesFor=(group:Department,count:(row:ClassPlan['subjects'][number])=>number,column:string):Wish[]=>
    plan.subjects.filter(row=>row.group===group).flatMap(row=>Array.from({length:count(row)},()=>({bn:row.bn,en:row.en,teacher:row.teachers[column]||''})));
  for(const track of activeTracks(plan))add([track.shift],track.group,track.room,
    classDays(plan,track).map(weekday=>({weekday,start:track.start})),plan.perDay,wishesFor(track.group,row=>row.perWeek,track.shift));
  for(const group of groupsOf(plan)){
    const shifts=activeTracks(plan).filter(track=>track.group===group).map(track=>track.shift);
    for(const day of jointOf(plan,group)){
      const wishes=wishesFor(group,row=>day.weekday===SATURDAY?row.sat:row.fri,JOINT);
      // As many periods as were asked for: a joint day has no empty box.
      if(wishes.length)add(shifts,group,day.room||activeTracks(plan).find(track=>track.group===group)?.room||'',[day],Math.min(wishes.length,8),wishes);
    }
  }
  return {rows,over};
}

const crosses=(a:Busy,b:Busy):boolean=>a.weekday===b.weekday&&a.from<b.to&&b.from<a.to;
const CLASH=100,TWICE=9,HOLE=5,STEPS=150;

/** What one day costs besides its teachers: a subject twice on it, and a hole before a later period. */
function dayCost(row:Row,day:number[],week:(Wish|null)[]):number{
  let cost=0,last=-1;const seen=new Set<string>();
  day.forEach((cell,index)=>{const wish=week[cell];if(!wish)return;
    if(seen.has(wish.bn))cost+=TWICE;
    seen.add(wish.bn);cost+=(index-last-1)*HOLE;last=index});
  return cost;
}

export function solveCentre({classes,taken,teachers,seed=0,budget=2500}:{classes:readonly SolveClass[];taken:readonly Taken[];
  /** Everybody who can teach, with the subjects they already take: who to offer for a period without a teacher. */
  teachers:readonly {id:string;subjects:readonly string[]}[];seed?:number;
  /** The longest it may think, in milliseconds. */
  budget?:number}):CentreWeek{
  const made=classes.map(rowsOf),rows=made.flatMap(item=>item.rows).filter(row=>row.cells.length),over=made.flatMap(item=>item.over);
  const random=randomFrom(seed),until=Date.now()+budget;
  const fixed=new Map<string,(Busy&{away:boolean})[]>();
  for(const slot of taken){
    const teacher=String(slot.teacher||'');if(!teacher)continue;
    fixed.set(teacher,[...(fixed.get(teacher)||[]),{weekday:slot.weekday,from:clockMinutes(slot.start),to:clockMinutes(slot.end),away:!!slot.away}]);
  }
  const total=rows.reduce((sum,row)=>sum+row.cells.length,0);

  const attempt=(steps:number)=>{
    const week=rows.map(row=>{const list=[...row.wishes];
      for(let at=list.length-1;at>0;at--){const other=Math.floor(random()*(at+1));[list[at],list[other]]=[list[other],list[at]]}
      return list});
    /** Where each teacher is now: `row:cell`. */
    const held=new Map<string,Set<number>>(),spot=(row:number,cell:number)=>row*1000+cell;
    const put=(row:number,cell:number)=>{const who=week[row][cell]?.teacher;if(who)(held.get(who)||held.set(who,new Set()).get(who)!).add(spot(row,cell))};
    const lift=(row:number,cell:number)=>{const who=week[row][cell]?.teacher;if(who)held.get(who)?.delete(spot(row,cell))};
    rows.forEach((row,at)=>row.cells.forEach((_,cell)=>put(at,cell)));
    const clashes=(who:string|undefined,row:number,cell:number):number=>{
      if(!who)return 0;
      const here=rows[row].cells[cell];let count=0;
      for(const slot of fixed.get(who)||[])if(crosses(here,slot))count++;
      for(const at of held.get(who)||[])if(at!==spot(row,cell)&&crosses(here,rows[Math.floor(at/1000)].cells[at%1000]))count++;
      return count;
    };
    const dayAt=rows.map(row=>{const where:number[]=[];row.days.forEach((day,index)=>day.forEach(cell=>{where[cell]=index}));return where});
    const loose=()=>{const spots:[number,number][]=[];rows.forEach((row,at)=>row.cells.forEach((_,cell)=>{if(clashes(week[at][cell]?.teacher,at,cell))spots.push([at,cell])}));return spots};
    let bad=loose();
    for(let step=0;step<steps;step++){
      if(step%2000===1999){
        bad=loose();
        if(Date.now()>until)break;
      }
      // Hot enough to walk over a clash at the start, still at the end.
      const heat=14*(1-step/steps)**2+.05;
      const aim=bad.length&&random()<.4?bad[Math.floor(random()*bad.length)]:null;
      let at=aim?aim[0]:0,a=aim?aim[1]:0;
      if(!aim){let pick=Math.floor(random()*total);while(pick>=rows[at].cells.length){pick-=rows[at].cells.length;at++}a=pick}
      const row=rows[at],b=Math.floor(random()*row.cells.length),one=week[at][a],two=week[at][b];
      if(a===b||one===two||one&&two&&one.bn===two.bn&&one.teacher===two.teacher)continue;
      const days=[...new Set([dayAt[at][a],dayAt[at][b]])],soft=()=>days.reduce((sum,day)=>sum+dayCost(row,row.days[day],week[at]),0);
      const before=(clashes(one?.teacher,at,a)+clashes(two?.teacher,at,b))*CLASH+soft();
      lift(at,a);lift(at,b);week[at][a]=two;week[at][b]=one;put(at,a);put(at,b);
      const delta=(clashes(two?.teacher,at,a)+clashes(one?.teacher,at,b))*CLASH+soft()-before;
      if(delta>0&&random()>=Math.exp(-delta/heat)){lift(at,a);lift(at,b);week[at][a]=one;week[at][b]=two;put(at,a);put(at,b)}
    }
    const cost=loose().length*CLASH+rows.reduce((sum,row,at)=>sum+row.days.reduce((days,day)=>days+dayCost(row,day,week[at]),0),0);
    return {week,cost};
  };
  const steps=Math.max(20000,total*STEPS);
  let best=attempt(steps);
  for(let tries=1;tries<6&&best.cost>0&&Date.now()<until;tries++){const next=attempt(steps);if(next.cost<best.cost)best=next}

  // Whoever is still wanted twice keeps the first period; the other one waits for a teacher.
  const lessons:MadeLesson[]=[],unplaced:Unplaced[]=[],booked=new Map<string,Busy[]>();
  const spots=rows.flatMap((row,at)=>row.cells.map((cell,index)=>({row,cell,wish:best.week[at][index]}))).filter(spot=>spot.wish);
  const lost:{at:number;teacher:string;away:boolean;cell:Cell;bn:string}[]=[];
  for(const {row,cell,wish} of spots){
    const who=wish!.teacher,off=who?(fixed.get(who)||[]).find(slot=>crosses(cell,slot)):undefined;
    const twice=who&&(booked.get(who)||[]).some(slot=>crosses(cell,slot));
    if(who&&!off&&!twice)booked.set(who,[...(booked.get(who)||[]),cell]);
    else if(who)lost.push({at:lessons.length,teacher:who,away:!!off?.away,cell,bn:wish!.bn});
    lessons.push({classId:row.classId,shifts:row.shifts,group:row.group,weekday:cell.weekday,start:cell.start,end:cell.end,
      subjectBn:wish!.bn,subjectEn:wish!.en,teacher:off||twice?'':who,room:row.room});
  }
  for(const {at,teacher,away,cell,bn} of lost)unplaced.push({at,teacher,away,free:teachers.filter(person=>person.subjects.includes(bn)
    &&![...(fixed.get(person.id)||[]),...(booked.get(person.id)||[])].some(slot=>crosses(cell,slot))).map(person=>person.id)});
  return {lessons,unplaced,rooms:roomClashes(rows,taken),over};
}

/** Two classes in one room at the same time. A class keeps its room, so this never depends on the arrangement. */
function roomClashes(rows:readonly Row[],taken:readonly Taken[]):RoomClash[]{
  const slots=[...rows.flatMap(row=>row.room?row.cells.map(cell=>({...cell,room:row.room,who:[row.className,row.shifts.length===1?row.shifts[0]:''].filter(Boolean).join('|'),key:`${row.classId}|${row.shifts.join('+')}|${row.group}`})):[]),
    ...taken.filter(slot=>slot.room).map((slot,index)=>({weekday:slot.weekday,start:slot.start,end:slot.end,from:clockMinutes(slot.start),to:clockMinutes(slot.end),room:slot.room!,who:slot.className||'',key:`taken${index}`}))];
  const seen=new Set<string>(),out:RoomClash[]=[],same=(room:string)=>room.trim().toLowerCase().replace(/\s+/g,' ');
  slots.forEach((slot,index)=>{for(const other of slots.slice(index+1)){
    if(slot.key===other.key||slot.key.startsWith('taken')||same(slot.room)!==same(other.room)||!crosses(slot,other))continue;
    const key=[slot.key,other.who,slot.weekday].join('~');
    if(!seen.has(key)){seen.add(key);out.push({room:slot.room,weekday:slot.weekday,start:slot.start,first:slot.who,second:other.who})}
  }});
  return out;
}
