/**
 * The ONE list of classes. Every class dropdown in the app reads this file.
 * Pure and client-safe: no database, no 'server-only'.
 */
import {asciiDigits} from '@/lib/admin/format';
import {BANGLA_WORDS,examGrade,normalizeClassLabel} from '@/lib/leads/lead-class';
import {dhakaCalendar} from '@/lib/center/month-status';

export const CLASS_GRADES=['1','2','3','4','5','6','7','8','9','10','11','12'] as const;
/** What this center teaches (owner, 2026-12-28), so what every screen offers. Class 1-3 stay readable: old records may say them. */
export const TAUGHT_GRADES=['4','5','6','7','8','9','10','11','12'] as const;
/** The taught classes, and an older one where the record or link on screen already says it. */
export const offeredGrades=(...saved:unknown[])=>CLASS_GRADES.filter(grade=>(TAUGHT_GRADES as readonly string[]).includes(grade)||saved.some(value=>String(value)===grade));

/** "c9", "ssc-2027", "hsc-2028" or "special:old 10". Two texts with the same key are the same class. */
export type ClassKey=string;

const SPECIAL=['old 10','ssc model test','old hsc','hsc model test'];
// i18n-scan-allow-start — how people write a class on paper; read by the parser, never shown.
const EXAM=/(ssc|hsc|এসএসসি|এইচএসসি)\s*[-–]?\s*(?:batch|ব্যাচ)?\s*[-–]?\s*(\d{4}|\d{2})(?!\d)/i;
const NUMBERED=/(?:class|grade|std|শ্রেণি|ক্লাস)\s*[-–]?\s*(\d{1,2})(?!\d)(?!\s*(?:&|,|\/|-|–|and|to|ও|এবং)\s*\d)/i;
const SSC=/^(ssc|এসএসসি)$/i;
const MODEL_TEST=/^(ssc|hsc|এসএসসি|এইচএসসি)\s*(?:model\s*test|মডেল\s*টেস্ট)$/i;
const CLASS_WORD='class|grade|std|standard|শ্রেণি|শ্রেণী|ক্লাস';
const ORDINAL='st|nd|rd|th|ম|য়|র্থ|ষ্ঠ|শ';
const WHOLE_BATCH=/^(?:ssc|hsc|এসএসসি|এইচএসসি)\s*[-–]?\s*(?:(?:batch|ব্যাচ)\s*[-–]?\s*)?(?:\d{4}|\d{2})(?:\s*(?:batch|ব্যাচ))?$/i;
/** "Class 4 (Day)" is Class 4 in one of its shifts, never a class of its own (owner, 2026-12-28). In the order of the shift keys. */
const SHIFT_NAMES=['সকাল|morning','দুপুর|day|noon','বিকাল|বিকেল|সন্ধ্যা|afternoon|evening','রাত|night'];
const SHIFT_TAIL=new RegExp(`[\\s,|(–-]+(${SHIFT_NAMES.join('|')})(?:\\s*(?:শিফট|ব্যাচ|shift|batch))?\\s*\\)?$`.normalize('NFC'),'i');
// i18n-scan-allow-end
/** Which of the four shifts a class name ends with (0-3), or -1. */
export function shiftInName(raw:string|null|undefined):number{
  const word=SHIFT_TAIL.exec(String(raw||'').normalize('NFC').trim())?.[1].toLowerCase();
  return word?SHIFT_NAMES.findIndex(names=>names.normalize('NFC').split('|').includes(word)):-1;
}
const withoutShift=(text:string):string=>text.normalize('NFC').replace(SHIFT_TAIL,'');
const WORDS=['one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve'];
const WORDED=new RegExp(`^(?:class\\s+)?(${WORDS.join('|')})(?:\\s+class)?$`,'i');
const WHOLE_CLASS=new RegExp(`^(?:(?:${CLASS_WORD})\\s*[-–]?\\s*)?(?:\\d{1,2}(?:${ORDINAL})?|[ivx]{1,4}|${[...Object.keys(BANGLA_WORDS),...WORDS].join('|')})(?:\\s*(?:${CLASS_WORD}))?$`.normalize('NFC'),'i');

export function classKeyOf(raw:string|null|undefined,now:Date=new Date()):ClassKey|null{
  const text=withoutShift(asciiDigits(String(raw||'')).trim().replace(/\s+/g,' '));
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

/** Does the text say a class and nothing more? "Class 9" and "SSC 2027" do; "Class 9 A" is a section the center made itself. */
export function isPlainName(raw:string|null|undefined):boolean{
  const text=withoutShift(asciiDigits(String(raw||'')).trim().replace(/\s+/g,' '));
  return [WHOLE_CLASS,WHOLE_BATCH,MODEL_TEST].some(rule=>rule.test(text));
}
/** One of the fixed classes under its ordinary name, so two of them in one year are the same class saved twice. */
export const isPlainClass=(group:{name:{bn:string;en?:string}}):boolean=>isPlainName(group.name.bn)&&(!group.name.en||isPlainName(group.name.en));

export type ClassLike={id:string;name:{bn:string;en?:string};level?:string;year?:number};
/** A saved class. The Bangla name is what everybody reads, so when it says a class it wins; then the level, then the names. */
export function classKeyOfGroup(group:ClassLike,now?:Date):ClassKey|null{
  const level=classKeyOf(group.level,now),bn=classKeyOf(group.name.bn,now),en=classKeyOf(group.name.en,now);
  if(/^c/.test(bn||'')&&isPlainName(group.name.bn))return bn;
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
export const isClassPlace=(value:unknown):value is ClassPlace=>(CLASS_PLACES as readonly unknown[]).includes(value);
export function placeOf(group:ClassLike&{year:number}):ClassPlace|null{
  const key=classKeyOfGroup(group),exam=/^(ssc|hsc)-(\d+)$/.exec(key||'');
  if(exam&&Number(exam[2])===group.year)return exam[1] as 'ssc'|'hsc';
  const grade=gradeOfKey(key,group.year);
  return grade?`c${grade}`:null;
}
/** The one short word on a class's tile: 9, SSC, HSC, or the first letter of a class the center named itself. */
export function classBadge(group:ClassLike&{year:number}):string{
  const place=placeOf(group);
  return place?place.startsWith('c')?place.slice(1):place.toUpperCase():[...group.name.bn.trim()][0]||'•';
}
/** Rows in the order every list uses: Class 1-12, the Model Tests, the center's own classes; the newer year first. */
export function inClassOrder<T>(rows:readonly T[],classOf:(row:T)=>ClassLike&{year:number}):T[]{
  const rank=(row:T)=>{const group=classOf(row),place=placeOf(group);return [place?CLASS_PLACES.indexOf(place):99,-group.year]};
  return rows.map(row=>({row,at:rank(row)})).sort((a,b)=>a.at[0]-b.at[0]||a.at[1]-b.at[1]).map(({row})=>row);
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

/** The exam a class sits: class 9 of 2026 is SSC 2028. null below class 9. The two are ONE class, so no list shows both. */
export function examOfGrade(grade:string|number,now:Date=new Date()):{exam:'ssc'|'hsc';year:number}|null{
  const [,exam,year]=/^(ssc|hsc)-(\d+)$/.exec(cohortOf(`c${Number(grade)}`,dhakaCalendar(now).year)||'')||[];
  return exam?{exam:exam as 'ssc'|'hsc',year:Number(year)}:null;
}

/** Exam batches people write: this year and the next two. Moves forward by itself every 1 January.
 *  grade is the class these students are in now, or null in the exam year itself (class 10/12 is finished). */
export function examBatches(now:Date=new Date()):{key:ClassKey;value:string;exam:'ssc'|'hsc';year:number;grade:number|null}[]{
  const {year}=dhakaCalendar(now);
  return (['ssc','hsc'] as const).flatMap(exam=>[0,1,2].map(step=>({
    key:`${exam}-${year+step}`,value:`${exam.toUpperCase()} ${year+step}`,exam,year:year+step,
    grade:step?examGrade(exam,year+step,year):null})));
}

/** What the visitor list and its export accept as a class filter: "1"…"12", or an exam batch such as "ssc-2027" (old links, and the batch in its exam year). */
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
