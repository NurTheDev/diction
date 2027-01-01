/**
 * A month of exams from the class's own weekly exam day. Pure and client-safe. The order of the subjects is
 * the centre's own exam sheet (2026): three subjects on each date, and from Class 9 the departments sit side
 * by side, so everybody writes Bangla on the same day while Physics, Accounting and History share a place.
 */
import {DEFAULT_SUBJECT_PLAN,STUDENT_GROUPS,planSubjects,subjectKey,type StudentGroup,type SubjectPlan} from '@/lib/exams/subject-groups';

/** One place in the order. No departments means the whole class sits it. */
export interface ExamName{name:string;groups:StudentGroup[]}
export type ExamPlace=ExamName[];
export interface MonthRow extends ExamName{date:string}
export const ANY_DAY=-1,MOST_A_DAY=4;

const JUNIOR='bangla science bgs math religion english ict bangla science bgs math english';
const ORDER:Record<string,string>={'4':'bangla science bgs math religion english','5':'bangla science bgs math religion english','6':JUNIOR,'7':JUNIOR,'8':JUNIOR};
/** Science / Commerce / Arts where they differ. The subjects of everybody fall on one date for all three. */
const SENIOR='bangla english2 physics/accounting/history math chemistry/finance/geography bgs/science/science '
  +'biology/business/civics english1 higher_math/accounting/history physics/finance/geography math religion';
// i18n-scan-allow-start: how the centre writes the two papers on an exam.
export const PAPERS=['১ম পত্র','২য় পত্র'];
// i18n-scan-allow-end

/** The order for one class. A class without one of its own takes the centre's subject list as it stands. */
export function examOrder({grade,departments,plan,month}:{grade:number|null;departments:boolean;plan:SubjectPlan;month:string}):ExamPlace[]{
  const names=[...planSubjects(plan),...planSubjects(DEFAULT_SUBJECT_PLAN)],nameOf=(key:string)=>names.find(name=>subjectKey(name)===key);
  const say=(word:string):string=>{
    const paper=Number(/^english([12])$/.exec(word)?.[1]||0);
    // The two papers change places every month.
    return paper?`${nameOf('english')} ${PAPERS[(paper-1+(Number(month.slice(5))+1)%2)%2]}`:nameOf(word)||'';
  };
  if(departments&&(grade===9||grade===10))return SENIOR.split(' ').map(place=>{
    const words=place.split('/');
    if(words.length===1)return [{name:say(words[0]),groups:[]}];
    return [...new Set(words)].map(word=>({name:say(word),groups:STUDENT_GROUPS.filter((_,index)=>words[index]===word)}));
  });
  const own=ORDER[String(grade)];
  if(own)return own.split(' ').map(word=>[{name:say(word),groups:[]}]);
  if(!departments)return plan.common.map(name=>[{name,groups:[]}]);
  const side=Array.from({length:Math.max(...STUDENT_GROUPS.map(group=>plan[group].length))},(_,index)=>{
    const here=STUDENT_GROUPS.flatMap(group=>plan[group][index]?[{group,name:plan[group][index]}]:[]);
    return [...new Set(here.map(row=>row.name))].map(name=>({name,groups:here.filter(row=>row.name===name).map(row=>row.group)}));
  });
  return Array.from({length:Math.max(side.length,plan.common.length)}).flatMap((_,index)=>[...(plan.common[index]?[[{name:plan.common[index],groups:[]}]]:[]),...(side[index]?[side[index]]:[])]);
}

/** Every date of the month on one weekday, or every date. */
export function monthDates(month:string,weekday:number):string[]{
  const [year,number]=month.split('-').map(Number),days=new Date(Date.UTC(year,number,0)).getUTCDate();
  return Array.from({length:days},(_,index)=>`${month}-${String(index+1).padStart(2,'0')}`)
    .filter(date=>weekday===ANY_DAY||new Date(`${date}T00:00:00Z`).getUTCDay()===weekday);
}

/** One subject a day is one big exam: nobody sits a subject twice in it. */
function onceEach(order:readonly ExamPlace[]):ExamPlace[]{
  const seen=new Set<string>();
  return order.map(place=>place.flatMap(row=>{
    const groups=(row.groups.length?row.groups:[...STUDENT_GROUPS]).filter(group=>!seen.has(`${group}:${row.name}`));
    groups.forEach(group=>seen.add(`${group}:${row.name}`));
    return groups.length?[{name:row.name,groups:row.groups.length?groups:[]}]:[];
  })).filter(place=>place.length);
}

export function fillMonth(order:readonly ExamPlace[],dates:readonly string[],perDay:number):MonthRow[]{
  const places=perDay===1?onceEach(order):order;
  if(!places.length)return [];
  return [...dates].sort().flatMap((date,at)=>{
    const rows:MonthRow[]=[];
    for(let step=0;step<Math.min(perDay,places.length);step++)for(const row of places[(at*perDay+step)%places.length])
      if(!rows.some(had=>had.name===row.name))rows.push({...row,date});
    return rows;
  });
}

/** Which time this month a subject comes up, so the same exam of another shift is found again. */
export function numbered<T extends {date:string;name:string}>(rows:readonly T[]):(T&{key:string})[]{
  const seen=new Map<string,number>();
  return [...rows].sort((a,b)=>a.date.localeCompare(b.date)).map(row=>{
    const key=row.name.normalize('NFKC').trim().toLowerCase(),nth=(seen.get(key)||0)+1;
    seen.set(key,nth);return {...row,key:`${key}#${nth}`};
  });
}
