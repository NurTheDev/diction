import {TEACHER_CLASS_LEVELS,TEACHER_SUBJECTS,type TeacherSubject} from './vocab';

export interface TeachingAssignment{classLevel:string;subject:string}
export interface TeachingAssignmentGroup{levels:string[];subjects:string[];bundleKey:SubjectBundleKey|null}

export const CORE_SUBJECTS=['bangla','english','math','ict','religion'] as const satisfies readonly TeacherSubject[];
export const SCIENCE_SUBJECTS=['physics','chemistry','biology','higher_math'] as const satisfies readonly TeacherSubject[];
export const BUSINESS_SUBJECTS=['accounting','finance'] as const satisfies readonly TeacherSubject[];
export const HUMANITIES_SUBJECTS=['civics','history','geography'] as const satisfies readonly TeacherSubject[];
export const ALL_SUBJECTS=TEACHER_SUBJECTS.filter(subject=>subject!=='other');

export type SubjectBundleKey='all'|'core'|'science'|'business'|'humanities';
export const SUBJECT_BUNDLES:{key:SubjectBundleKey;subjects:readonly TeacherSubject[]}[]=[
  {key:'all',subjects:ALL_SUBJECTS},
  {key:'core',subjects:CORE_SUBJECTS},
  {key:'science',subjects:SCIENCE_SUBJECTS},
  {key:'business',subjects:BUSINESS_SUBJECTS},
  {key:'humanities',subjects:HUMANITIES_SUBJECTS},
];

export const SUBJECT_GROUPS:{key:'core'|'science'|'business'|'humanities'|'other';subjects:readonly TeacherSubject[]}[]=[
  {key:'core',subjects:CORE_SUBJECTS},
  {key:'science',subjects:SCIENCE_SUBJECTS},
  {key:'business',subjects:BUSINESS_SUBJECTS},
  {key:'humanities',subjects:HUMANITIES_SUBJECTS},
  {key:'other',subjects:['other']},
];

export type ClassStageKey='primary'|'junior'|'ssc'|'hsc';
export const CLASS_STAGES:{key:ClassStageKey;levels:readonly string[]}[]=[
  {key:'primary',levels:['1','2','3','4','5']},
  {key:'junior',levels:['6','7','8']},
  {key:'ssc',levels:['9','10']},
  {key:'hsc',levels:['11','12']},
];

const subjectOrder=(subject:string)=>TEACHER_SUBJECTS.indexOf(subject as TeacherSubject);

/** Keep general school (1–8), SSC (9–10), and HSC (11–12) as distinct cards even when subjects match. */
const tierOfClass=(level:string):'school'|'ssc'|'hsc'=>{
  const num=Number(level);
  if(num>=11)return 'hsc';
  if(num>=9)return 'ssc';
  return 'school';
};

/** A pair is the smallest unit of eligibility. Never infer a cross-product from two lists. */
export function parseTeachingAssignments(raw:unknown):TeachingAssignment[]|null{
  if(!Array.isArray(raw)||raw.length>TEACHER_CLASS_LEVELS.length*TEACHER_SUBJECTS.length)return null;
  const pairs=new Set<string>();
  for(const entry of raw){
    if(!entry||typeof entry!=='object')return null;
    const {classLevel,subject}=entry as Record<string,unknown>;
    if(typeof classLevel!=='string'||typeof subject!=='string'||
      !(TEACHER_CLASS_LEVELS as readonly string[]).includes(classLevel)||
      !(TEACHER_SUBJECTS as readonly string[]).includes(subject))return null;
    pairs.add(`${classLevel}:${subject}`);
  }
  return [...pairs].map(value=>{
    const [classLevel,subject]=value.split(':');return {classLevel,subject};
  }).sort((a,b)=>Number(a.classLevel)-Number(b.classLevel)||subjectOrder(a.subject)-subjectOrder(b.subject));
}

export function assignmentFacets(pairs:TeachingAssignment[]){
  return {subjects:[...new Set(pairs.map(pair=>pair.subject))],
    classLevels:[...new Set(pairs.map(pair=>pair.classLevel))]};
}

/** Detect an exact match to a standard academic bundle so summaries stay short and readable. */
export function matchSubjectBundle(subjects:readonly string[]):SubjectBundleKey|null{
  const unique=[...new Set(subjects)];
  for(const bundle of SUBJECT_BUNDLES){
    if(unique.length===bundle.subjects.length&&bundle.subjects.every(subject=>unique.includes(subject))){
      return bundle.key;
    }
  }
  return null;
}

/** Group classes within the same tier (1–8, 9–10, 11–12) that share the exact same confirmed subjects. */
export function groupAssignments(pairs:readonly TeachingAssignment[]):TeachingAssignmentGroup[]{
  const byClass=new Map<string,Set<string>>();
  for(const pair of pairs){
    let set=byClass.get(pair.classLevel);
    if(!set){set=new Set<string>();byClass.set(pair.classLevel,set)}
    set.add(pair.subject);
  }
  const bySignature=new Map<string,TeachingAssignmentGroup>();
  for(const level of TEACHER_CLASS_LEVELS){
    const set=byClass.get(level);
    if(!set||!set.size)continue;
    const subjects=TEACHER_SUBJECTS.filter(subject=>set.has(subject));
    const signature=`${tierOfClass(level)}::${subjects.join('|')}`;
    const existing=bySignature.get(signature);
    if(existing)existing.levels.push(level);
    else bySignature.set(signature,{levels:[level],subjects,bundleKey:matchSubjectBundle(subjects)});
  }
  return [...bySignature.values()].sort((a,b)=>Number(a.levels[0])-Number(b.levels[0]));
}

/** Collapse consecutive class numbers into readable ranges: ['4','5','6','7','8'] -> '4–8'. */
export function formatClassRanges(levels:readonly string[],formatDigit:(value:number)=>string=value=>String(value)):string{
  const nums=[...new Set(levels.map(Number).filter(Number.isFinite))].sort((a,b)=>a-b);
  if(!nums.length)return '';
  const parts:string[]=[];
  let start=nums[0],end=nums[0];
  for(let index=1;index<nums.length;index+=1){
    if(nums[index]===end+1){end=nums[index];continue}
    parts.push(start===end?formatDigit(start):`${formatDigit(start)}–${formatDigit(end)}`);
    start=nums[index];end=nums[index];
  }
  parts.push(start===end?formatDigit(start):`${formatDigit(start)}–${formatDigit(end)}`);
  return parts.join(', ');
}
