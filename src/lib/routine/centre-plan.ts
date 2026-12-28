/**
 * What one class needs before its week can be made: its times, rooms, days, and who teaches what how often.
 * Pure and client-safe. The defaults are the centre's own routine sheet (April 2026): three periods of fifty
 * minutes one after another, one weekly exam day, and every shift of a class together on Saturday (from
 * Class 8 also on Friday), at a start time of its own.
 */
import {STUDENT_GROUPS,subjectKey,type StudentGroup} from '@/lib/exams/subject-groups';
import {CLASS_SHIFT_KEYS,SAVED_SHIFT_WORDS} from '@/lib/classes/class-shared';
import {clockMinutes,clockOfMinutes} from './time';

export type Department=''|StudentGroup;
/** 0 = Sunday … 6 = Saturday. The routine reads from Saturday, as the sheet does. */
export const WEEK_ORDER=[6,0,1,2,3,4,5] as const;
export const SATURDAY=6,FRIDAY=5;
/** The days on which every shift of a class sits together. */
export const JOINT_DAYS=[SATURDAY,FRIDAY] as const;
export const JOINT='joint';

/** One shift of a class (or one department of a shift): it has its own start, room, exam day and days off. */
export interface PlanTrack{shift:string;group:Department;on:boolean;start:string;room:string;exam:number;off:number[]}
export interface PlanJoint{weekday:number;group:Department;on:boolean;start:string;room:string}
/** `teachers` is keyed by the shift's word, and by `joint` for the days all shifts sit together. */
export interface PlanSubject{group:Department;bn:string;en:string;perWeek:number;sat:number;fri:number;teachers:Record<string,string>}
export interface ClassPlan{on:boolean;split:boolean;perDay:number;minutes:number;tracks:PlanTrack[];joint:PlanJoint[];subjects:PlanSubject[]}

/** Subject and periods a week on the class's own days, then Saturday, then Friday. */
const LESSONS:Record<string,string>={
  '4':'math3 english3 bangla2 science2 bgs1 religion1|math1 english1 science1',
  '5':'math4 bangla2 bgs2 science2 religion1 english1|english2 science1',
  '6':'math4 bangla2 science2 english1 bgs1 religion1 ict1|english2 science1',
  '7':'math4 bangla2 science2 english1 bgs1 religion1 ict1|english2 science1',
  '8':'math2 bangla2 science2 ict1 religion1 bgs1|math1 science1 english1|math1 english2',
  '9science':'math3 higher_math2 english2 bangla1 biology1|physics1 chemistry1 bgs1|physics1 chemistry1 biology1',
  '10science':'math3 higher_math2 english2 bangla1 bgs1|biology1 chemistry1 physics1|chemistry1 biology1 physics1',
  '9commerce':'math3 bangla2 english2 science1 business1|science1 business1 finance1|accounting2 finance1',
  '10commerce':'math3 bangla2 english2 science1 business1|science1 business1 finance1|accounting2 finance1',
  '9arts':'math3 english2 bangla2 geography2 history1 science1 civics1|science1 history1 geography1',
  '10arts':'math3 english2 bangla2 geography2 history1 science1 civics1|science1 history1 geography1',
  '11science':'higher_math4 physics2 chemistry2 biology2',
  '12science':'higher_math2 bangla2 english2 biology2 physics2',
  '11commerce':'accounting3 finance2 business2 english2 bangla1','12commerce':'accounting3 finance2 business2 english2 bangla1',
  '11arts':'civics2 history2 geography2 economics1 english2 bangla1','12arts':'civics2 history2 geography2 economics1 english2 bangla1',
};
const STARTS:Record<string,string[]>={'4':['09:20','11:20','15:30'],'5':['09:20','11:20','15:30'],'9':['09:20','12:30','15:30'],
  '9commerce':['08:30','12:30','15:30'],'10':['08:30','12:30','15:30'],'11':['11:00','11:00','15:30'],'12':['15:30','15:30','15:30']};
const SATURDAY_STARTS:Record<string,string>={'4':'09:30','5':'15:00','6':'12:50','7':'12:00','8':'09:30','9science':'14:00','9commerce':'10:20','9arts':'13:10',
  '10science':'15:30','10commerce':'09:20','10arts':'13:10'};
/** Weekly exam day and day off, by grade: morning, day, evening. */
const EXAMS:Record<string,number[]>={'4':[0,0,0],'5':[2,1,1],'6':[2,3,3],'7':[3,2,2],'8':[1,2,4],'9':[1,1,1],'10':[3,3,3]};
const OFFS:Record<string,number[]>={'8':[2,1,2],'9':[0,0,0],'10':[2,2,1]};

/** The words the defaults need from the catalogs: a subject key to its two names. */
export type NameOf=(key:string)=>{bn:string;en:string};
const lessonsOf=(text='')=>new Map(text.split(' ').filter(Boolean).map(word=>[word.slice(0,-1),Number(word.slice(-1))]));

/** The plan a class starts with, before anybody has changed a thing. `shifts` are the words a routine is saved under. */
export function defaultPlan({grade,shifts,split,departments,room='',usual}:{grade:number|null;shifts:readonly string[];split:boolean;
  /** Departments that have students, by shift word; a department with nobody starts switched off. */
  departments?:(shift:string,group:StudentGroup)=>boolean;room?:string;usual:readonly {bn:string;en:string}[]},nameOf:NameOf):ClassPlan{
  const groups:Department[]=split?[...STUDENT_GROUPS]:[''],college=!!grade&&grade>=11,perDay=college?2:3,minutes=college?60:50;
  const list=(group:Department)=>LESSONS[`${grade}${group}`]?.split('|');
  const at=(shift:string)=>Math.max(0,Math.min(2,(SAVED_SHIFT_WORDS as readonly string[]).indexOf(shift)));
  const friday=!!grade&&grade>=8&&grade<=10;
  const tracks=shifts.flatMap(shift=>groups.map((group):PlanTrack=>{
    const own=SAVED_SHIFT_WORDS.indexOf(shift)===CLASS_SHIFT_KEYS.indexOf('night')?'18:30'
      :(STARTS[`${grade}${group}`]||STARTS[String(grade)]||['09:20','12:00','15:30'])[at(shift)];
    const arts=group==='arts'&&friday;
    return {shift,group,on:!group||!departments||departments(shift,group),start:own,room:groups.length>1?'':room,
      exam:EXAMS[String(grade)]?.[at(shift)]??-1,
      off:college||!grade?[FRIDAY,SATURDAY]:friday&&!arts?[OFFS[String(grade)][at(shift)]]:[FRIDAY]};
  }));
  const joint=groups.flatMap(group=>JOINT_DAYS.map((weekday):PlanJoint=>({weekday,group,
    on:!!list(group)?.[weekday===SATURDAY?1:2],start:weekday===SATURDAY?SATURDAY_STARTS[`${grade}${group}`]||'09:30':'09:30',room:''})));
  const subjects=groups.flatMap((group):PlanSubject[]=>{
    const parts=list(group);
    if(!parts){
      // A class of the centre's own making: its usual subjects, the first ones getting the extra period.
      const cells=perDay*5,names=usual.slice(0,10);
      return names.map((name,index)=>({group,...name,perWeek:Math.floor(cells/names.length)+(index<cells%names.length?1:0),sat:0,fri:0,teachers:{}}));
    }
    const [week,sat,fri]=parts.map(lessonsOf),keys=[...new Set([week,sat,fri].flatMap(map=>[...(map?.keys()||[])]))];
    return keys.map(key=>({group,...nameOf(key),perWeek:week.get(key)||0,sat:sat?.get(key)||0,fri:fri?.get(key)||0,teachers:{}}));
  });
  return {on:true,split,perDay,minutes,tracks,joint,subjects};
}

/** Bring a saved plan up to the class of today: a new shift gets a row, a shift that is gone loses its row. */
export function fitPlan(saved:ClassPlan,fresh:ClassPlan):ClassPlan{
  const split=saved.split,same=split===fresh.split;
  const like=<T extends {group:Department}>(rows:readonly T[],match:(row:T)=>boolean,row:T):T=>rows.find(match)||row;
  if(!same)return {...saved,tracks:saved.tracks.filter(row=>fresh.tracks.some(now=>now.shift===row.shift))};
  return {...saved,tracks:fresh.tracks.map(row=>like(saved.tracks,old=>old.shift===row.shift&&old.group===row.group,row)),
    joint:fresh.joint.map(row=>like(saved.joint,old=>old.weekday===row.weekday&&old.group===row.group,row))};
}

/** Write the teachers a class already has beside its subjects, where nobody is chosen yet. */
export function withTeachers(plan:ClassPlan,known:readonly {bn:string;teacher:string;shift?:string;group?:string}[]):ClassPlan{
  const columns=[...new Set(plan.tracks.map(track=>track.shift)),JOINT];
  return {...plan,subjects:plan.subjects.map(row=>{
    const mine=known.filter(item=>item.teacher&&subjectKey(item.bn)===subjectKey(row.bn)&&(!item.group||item.group===row.group));
    if(!mine.length)return row;
    return {...row,teachers:Object.fromEntries(columns.map(column=>[column,
      row.teachers[column]||mine.find(item=>item.shift===column)?.teacher||mine.find(item=>!item.shift)?.teacher||mine[0].teacher]))};
  })};
}

export const activeTracks=(plan:ClassPlan):PlanTrack[]=>plan.tracks.filter(track=>track.on);
export const groupsOf=(plan:ClassPlan):Department[]=>[...new Set(activeTracks(plan).map(track=>track.group))];
export const jointOf=(plan:ClassPlan,group:Department):PlanJoint[]=>plan.joint.filter(row=>row.on&&row.group===group);

/** The class days of a track: not its exam day, not a day off, not a day all shifts sit together. */
export function classDays(plan:ClassPlan,track:PlanTrack):number[]{
  const joint=jointOf(plan,track.group).map(row=>row.weekday);
  return WEEK_ORDER.filter(day=>day!==track.exam&&!track.off.includes(day)&&!joint.includes(day));
}

export interface PlanSlot{start:string;end:string}
/** The periods of one day: one after another, no break. */
export function slotsFrom(start:string,minutes:number,count:number):PlanSlot[]{
  const at=clockMinutes(start),slots:PlanSlot[]=[];
  for(let index=0;index<count&&at+minutes*(index+1)<24*60;index++)slots.push({start:clockOfMinutes(at+minutes*index),end:clockOfMinutes(at+minutes*(index+1))});
  return slots;
}

/** How many periods a department asks for in a week, and how many its days have. */
export function weekCount(plan:ClassPlan,track:PlanTrack):{asked:number;cells:number}{
  return {asked:plan.subjects.filter(row=>row.group===track.group).reduce((sum,row)=>sum+row.perWeek,0),cells:classDays(plan,track).length*plan.perDay};
}

/** What each weekday of a shift is once the week is written. A day with classes of one department and the exam of another keeps both. */
export function dayTypesOf(plan:ClassPlan,shift:string,taught:ReadonlySet<number>):('class'|'off'|'exam')[]{
  const tracks=activeTracks(plan).filter(track=>track.shift===shift);
  return Array.from({length:7},(_,day)=>tracks.some(track=>track.exam===day)?'exam':taught.has(day)?'class':'off');
}
