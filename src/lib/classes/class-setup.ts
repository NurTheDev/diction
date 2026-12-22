/** What "Set up classes for a year" offers, and which rows already exist. Pure and client-safe. */
import {CLASS_GRADES,classKeyOfGroup,cohortOf,gradeOfKey,type ClassKey,type ClassLike} from './class-catalog';

type YearClass=ClassLike&{year:number;active:boolean;fee?:number};

/** Class 1–12, then the one SSC and one HSC batch that sit their exam in that year. */
export const setupKeys=(year:number):ClassKey[]=>[...CLASS_GRADES.map(grade=>`c${grade}`),`ssc-${year}`,`hsc-${year}`];

/** The students behind every running class of the year. An old "SSC 2027" saved under 2026 is Class 10 of 2026. */
export const yearCohorts=(classes:readonly YearClass[],year:number):Set<ClassKey|null>=>new Set(classes
  .filter(group=>group.active&&group.year===year).map(group=>cohortOf(classKeyOfGroup(group),year)));

/** Last year's running classes as this year's rows, each with the fee it had (0 = none). */
export function lastYearRows(classes:readonly YearClass[],year:number):Map<ClassKey,number>{
  const rows=new Map<ClassKey,number>();
  for(const group of classes.filter(item=>item.active&&item.year===year-1)){
    const key=classKeyOfGroup(group),exam=/^(ssc|hsc)-(\d+)$/.exec(key||'');
    const row=exam&&Number(exam[2])===year-1?`${exam[1]}-${year}`:`c${gradeOfKey(key,year-1)}`;
    if(setupKeys(year).includes(row))rows.set(row,rows.get(row)||group.fee||0);
  }
  return rows;
}
