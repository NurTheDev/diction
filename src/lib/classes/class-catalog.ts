/**
 * The ONE list of classes. Every class dropdown in the app reads this file.
 * Pure and client-safe: no database, no 'server-only'.
 */
import {asciiDigits} from '@/lib/admin/format';
import {examGrade,normalizeClassLabel} from '@/lib/leads/lead-class';
import {dhakaCalendar} from '@/lib/center/month-status';

export const CLASS_GRADES=['1','2','3','4','5','6','7','8','9','10','11','12'] as const;

/** "c9", "ssc-2027", "hsc-2028" or "special:old 10". Two texts with the same key are the same class. */
export type ClassKey=string;

const SPECIAL=['old 10','ssc model test','old hsc','hsc model test'];
// i18n-scan-allow-start — how people write a class on paper; read by the parser, never shown.
const EXAM=/(ssc|hsc|এসএসসি|এইচএসসি)\s*[-–]?\s*(?:batch|ব্যাচ)?\s*[-–]?\s*(\d{4}|\d{2})(?!\d)/i;
const NUMBERED=/(?:class|grade|std|শ্রেণি|ক্লাস)\s*[-–]?\s*(\d{1,2})(?!\d)(?!\s*(?:&|,|\/|-|–|and|to|ও|এবং)\s*\d)/i;
const SSC=/^(ssc|এসএসসি)$/i;
// i18n-scan-allow-end
const WORDS=['one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve'];
const WORDED=new RegExp(`^(?:class\\s+)?(${WORDS.join('|')})(?:\\s+class)?$`,'i');

export function classKeyOf(raw:string|null|undefined,now:Date=new Date()):ClassKey|null{
  const text=asciiDigits(String(raw||'')).trim().replace(/\s+/g,' ');
  if(!text)return null;
  if(SPECIAL.includes(text.toLowerCase()))return `special:${text.toLowerCase()}`;
  const exam=EXAM.exec(text);
  if(exam)return `${SSC.test(exam[1])?'ssc':'hsc'}-${exam[2].length===2?`20${exam[2]}`:exam[2]}`;
  const read=normalizeClassLabel(text,now).classGroup;
  if(read)return `c${read}`;
  const grade=Number(NUMBERED.exec(text)?.[1]||0)||WORDS.indexOf(WORDED.exec(text)?.[1].toLowerCase()||'')+1;
  return grade>=1&&grade<=12?`c${grade}`:null;
}

export type ClassLike={id:string;name:{bn:string;en?:string};level?:string;year?:number};
/** A saved class: its level is asked first, then its names. */
export function classKeyOfGroup(group:ClassLike,now?:Date):ClassKey|null{
  const level=classKeyOf(group.level,now),bn=classKeyOf(group.name.bn,now),en=classKeyOf(group.name.en,now);
  // "Class 9" in one language and "Class 10" in the other: never guess which one is meant.
  if(!level&&bn!==en&&/^c/.test(bn||'')&&/^c/.test(en||''))return null;
  return level||bn||en;
}

/** The students behind a class in one year. Class 10 of 2026 and SSC 2027 are the SAME students: "ssc-2027". */
export function cohortOf(key:ClassKey|null,year:number):ClassKey|null{
  const grade=Number(/^c(\d+)$/.exec(key||'')?.[1]||0);
  if(grade===9||grade===10)return `ssc-${year+11-grade}`;
  if(grade===11||grade===12)return `hsc-${year+13-grade}`;
  return key;
}

/** The class 1-12 behind a key in one year, or null when it has none (a custom or finished batch). */
export function gradeOfKey(key:ClassKey|null,year:number):number|null{
  const [,kind,value]=/^(c|ssc-|hsc-)(\d+)$/.exec(key||'')||[];
  if(!kind)return null;
  if(kind==='c')return Number(value);
  const exam=kind==='ssc-'?'ssc':'hsc',grade=examGrade(exam,Number(value),year);
  return Number(value)>=year&&grade>=1?grade:null;
}

/** The class 1-12 of a saved class in its own year, or null for a custom class. */
export const gradeOfGroup=(group:ClassLike&{year:number}):number|null=>gradeOfKey(classKeyOfGroup(group),group.year);

/**
 * Running classes that fit what a visitor said: the same name first, then the same students under another
 * name (SSC 2027 fits "Class 10" of 2026). Select one automatically ONLY when exactly one comes back.
 */
export function matchClasses<T extends ClassLike>(label:string,groups:readonly T[],now:Date=new Date()):T[]{
  const key=classKeyOf(label,now);
  if(!key)return [];
  const cohort=cohortOf(key,dhakaCalendar(now).year);
  const exact=groups.filter(group=>classKeyOfGroup(group,now)===key);
  const same=groups.filter(group=>group.year&&!exact.includes(group)&&/^(ssc|hsc)-/.test(cohort||'')
    &&cohortOf(classKeyOfGroup(group,now),group.year)===cohort);
  return [...exact,...same];
}

/** Exam batches offered now: this year and the next two. Moves forward by itself every 1 January.
 *  grade is the class these students are in now, or null in the exam year itself (class 10/12 is finished). */
export function examBatches(now:Date=new Date()):{key:ClassKey;value:string;exam:'ssc'|'hsc';year:number;grade:number|null}[]{
  const {year}=dhakaCalendar(now);
  return (['ssc','hsc'] as const).flatMap(exam=>[0,1,2].map(step=>({
    key:`${exam}-${year+step}`,value:`${exam.toUpperCase()} ${year+step}`,exam,year:year+step,
    grade:step?examGrade(exam,year+step,year):null})));
}

/** What the visitor list and its export accept as a class filter: "1"…"12" or an exam batch such as "ssc-2027". */
export const classFilterValues=(now:Date=new Date()):string[]=>[...CLASS_GRADES,...examBatches(now).map(batch=>batch.key)];

/** Where a class goes at New Year: the same students from class 9 up, the next number below that. */
export function isNextClass(from:{key:ClassKey|null;year:number},to:{key:ClassKey|null;year:number}):boolean{
  if(!from.key||to.year!==from.year+1)return false;
  const grade=Number(/^c([1-8])$/.exec(from.key)?.[1]||0);
  return grade?cohortOf(to.key,to.year)===cohortOf(`c${grade+1}`,to.year):cohortOf(to.key,to.year)===cohortOf(from.key,from.year);
}
