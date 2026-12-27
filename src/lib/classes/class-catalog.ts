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
const MODEL_TEST=/^(ssc|hsc|এসএসসি|এইচএসসি)\s*(?:model\s*test|মডেল\s*টেস্ট)$/i;
// i18n-scan-allow-end
const WORDS=['one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve'];
const WORDED=new RegExp(`^(?:class\\s+)?(${WORDS.join('|')})(?:\\s+class)?$`,'i');

export function classKeyOf(raw:string|null|undefined,now:Date=new Date()):ClassKey|null{
  const text=asciiDigits(String(raw||'')).trim().replace(/\s+/g,' ');
  if(!text)return null;
  if(SPECIAL.includes(text.toLowerCase()))return `special:${text.toLowerCase()}`;
  const model=MODEL_TEST.exec(text);
  if(model)return `special:${SSC.test(model[1])?'ssc':'hsc'} model test`;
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
  const key=level||bn||en,model=/^special:(ssc|hsc) model test$/.exec(key||'');
  // A class called "SSC Model Test" is the batch that sits the exam in its own year.
  return model&&group.year?`${model[1]}-${group.year}`:key;
}

/** "Class 9" in one language and "Class 10" in the other: nobody can tell which class this is. */
export function namesClash(name:{bn:string;en?:string}):boolean{
  const bn=classKeyOf(name.bn),en=classKeyOf(name.en);
  return bn!==en&&/^c/.test(bn||'')&&/^c/.test(en||'');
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
 * The fixed list every screen shows, without a year: Class 1-12, then the two Model Test batches.
 * null for a class the center made itself, and for a batch whose exam year is over.
 */
export type ClassPlace=`c${number}`|'ssc'|'hsc';
export const CLASS_PLACES:readonly ClassPlace[]=[...CLASS_GRADES.map(grade=>`c${Number(grade)}` as const),'ssc','hsc'];
export function placeOf(group:ClassLike&{year:number}):ClassPlace|null{
  const key=classKeyOfGroup(group),exam=/^(ssc|hsc)-(\d+)$/.exec(key||'');
  if(exam&&Number(exam[2])===group.year)return exam[1] as 'ssc'|'hsc';
  const grade=gradeOfKey(key,group.year);
  return grade?`c${grade}`:null;
}
/** Where the students of a class go on 1 January. After the SSC or the HSC there is no next class. */
export function nextPlace(place:ClassPlace|null):ClassPlace|null{
  if(place==='c10')return 'ssc';
  if(place==='c12')return 'hsc';
  return place?.startsWith('c')?`c${Number(place.slice(1))+1}`:null;
}

/** Do students of this class have Science, Commerce or Arts? Yes from class 9 up, no below; null for a custom class. */
export function splitsIntoGroups(group:ClassLike&{year:number}):boolean|null{
  const key=classKeyOfGroup(group);
  if(!key)return null;
  const grade=gradeOfKey(key,group.year);
  return grade===null||grade>=9;
}

/**
 * Running classes that fit what a visitor said: the same name first, then the same students under another
 * name (SSC 2027 fits "Class 10" of 2026). Next year's classes exist before the year starts and last
 * year's stay open for a while after it, so a fit in the running year wins over the others.
 * Select one automatically ONLY when exactly one comes back.
 */
export function matchClasses<T extends ClassLike>(label:string,groups:readonly T[],now:Date=new Date()):T[]{
  const {year}=dhakaCalendar(now),read=classKeyOf(label,now),model=/^special:(ssc|hsc) model test$/.exec(read||'');
  const key=model?`${model[1]}-${year}`:read;
  if(!key)return [];
  const cohort=cohortOf(key,year);
  const exact=groups.filter(group=>classKeyOfGroup(group,now)===key);
  const same=groups.filter(group=>group.year&&!exact.includes(group)&&/^(ssc|hsc)-/.test(cohort||'')
    &&cohortOf(classKeyOfGroup(group,now),group.year)===cohort);
  const all=[...exact,...same],running=all.filter(group=>group.year===year);
  return running.length?running:all;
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

/**
 * The batches a class may be given: its own, and the ones without a class that name this class.
 * `others` are the ones without a class whose own words do not say where they belong. A batch of another
 * class is in neither list, so nobody takes it away by mistake.
 */
export function batchesFor<T extends {classId:string;grade:string;name:string}>(group:{id:string;key:ClassKey|null;year:number},batches:readonly T[]):{mine:T[];others:T[]}{
  const own=cohortOf(group.key,group.year),keyOf=(batch:T)=>cohortOf(classKeyOf(batch.grade)||classKeyOf(batch.name),group.year);
  const free=batches.filter(batch=>!batch.classId);
  return {mine:batches.filter(batch=>batch.classId===group.id||(!batch.classId&&keyOf(batch)===own)),
    others:free.filter(batch=>keyOf(batch)!==own&&(own===null||keyOf(batch)===null))};
}
