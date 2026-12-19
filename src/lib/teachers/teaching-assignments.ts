import {TEACHER_CLASS_LEVELS,TEACHER_SUBJECTS} from './vocab';

export interface TeachingAssignment{classLevel:string;subject:string}
export const SCIENCE_SUBJECTS=['physics','chemistry','biology','higher_math'] as const;
export const ALL_SUBJECTS=TEACHER_SUBJECTS.filter(subject=>subject!=='other');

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
  }).sort((a,b)=>Number(a.classLevel)-Number(b.classLevel)||
    TEACHER_SUBJECTS.indexOf(a.subject as typeof TEACHER_SUBJECTS[number])-TEACHER_SUBJECTS.indexOf(b.subject as typeof TEACHER_SUBJECTS[number]));
}

export function assignmentFacets(pairs:TeachingAssignment[]){
  return {subjects:[...new Set(pairs.map(pair=>pair.subject))],
    classLevels:[...new Set(pairs.map(pair=>pair.classLevel))]};
}
