/** The subjects a routine may name, in both languages, and the ones a class usually has. From the catalogs, so a routine and a course say the same word. */
import bn from '@/messages/bn.json';
import en from '@/messages/en.json';
import {gradeOfGroup,placeOf,splitsIntoGroups,type ClassLike} from '@/lib/classes/class-catalog';

/** Does the routine of this class have Science, Commerce and Arts? */
export const hasDepartments=(group:{id:string;nameBn:string;nameEn:string;level?:string;year?:number}):boolean=>
  splitsIntoGroups({id:group.id,name:{bn:group.nameBn,en:group.nameEn},level:group.level,year:group.year||new Date().getFullYear()})===true;

export interface SubjectName{bn:string;en:string}
type Key=Exclude<keyof typeof bn.courseCms.subjectLabels,'all_subjects'|'other'>;
const nameOf=(key:Key):SubjectName=>({bn:bn.courseCms.subjectLabels[key],en:en.courseCms.subjectLabels[key]});
/** The two names behind a key of the catalog, such as "higher_math". */
export const subjectNameOf=(key:string):SubjectName=>nameOf(key as Key);
const KEYS=(Object.keys(bn.courseCms.subjectLabels) as (Key|'all_subjects'|'other')[]).filter((key):key is Key=>key!=='all_subjects'&&key!=='other');
export const SUBJECT_NAMES:readonly SubjectName[]=KEYS.map(nameOf);

/** A first guess the office corrects: the most taught subjects first, because those get the extra period. */
export function usualSubjects(group:ClassLike&{year:number}):SubjectName[]{
  const place=placeOf(group),grade=place==='ssc'?10:place==='hsc'?12:gradeOfGroup(group);
  const keys:Key[]=!grade||grade<=8?['math','english','bangla','science','bgs','religion',...(grade&&grade>=6?['ict'] as Key[]:[])]
    :grade<=10?['math','english','bangla','physics','chemistry','biology','higher_math','ict']
      :['english','bangla','physics','chemistry','higher_math','biology','ict'];
  return keys.map(nameOf);
}
