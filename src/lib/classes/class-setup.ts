/** What "Set up classes for a year" offers, and which rows already exist. Pure and client-safe. */
import {TAUGHT_GRADES,classKeyOfGroup,cohortOf,gradeOfKey,type ClassKey,type ClassLike} from './class-catalog';

type YearClass=ClassLike&{year:number;active:boolean;fee?:number};

/** Class 4–12, then the one SSC and one HSC batch that sit their exam in that year. */
export const setupKeys=(year:number):ClassKey[]=>[...TAUGHT_GRADES.map(grade=>`c${grade}`),`ssc-${year}`,`hsc-${year}`];

/** The students behind every running class of the year. An old "SSC 2027" saved under 2026 is Class 10 of 2026. */
export const yearCohorts=(classes:readonly YearClass[],year:number):Set<ClassKey|null>=>new Set(classes
  .filter(group=>group.active&&group.year===year).map(group=>cohortOf(classKeyOfGroup(group),year)));

/** The row of `year` that a running class of the year before becomes, by its place in the list (Class 8 stays Class 8). */
const nextYearRow=(group:YearClass,year:number):ClassKey|null=>{
  if(!group.active||group.year!==year-1)return null;
  const key=classKeyOfGroup(group),exam=/^(ssc|hsc)-(\d+)$/.exec(key||'');
  const row=exam&&Number(exam[2])===year-1?`${exam[1]}-${year}`:`c${gradeOfKey(key,year-1)}`;
  return setupKeys(year).includes(row)?row:null;
};

/** What the center gets without asking: Class 4-12 of the year, and its SSC and HSC batch until their exam season is over. */
export const standardKeys=(year:number,now:{year:number;month:number}):ClassKey[]=>setupKeys(year)
  .filter(key=>/^c/.test(key)||year>now.year||now.month<9);

/** The shifts each class ran last year, so this year's class starts with the same ones. */
export function lastYearShifts(classes:readonly (YearClass&{shifts:readonly string[]})[],year:number):Map<ClassKey,Set<string>>{
  const rows=new Map<ClassKey,Set<string>>();
  for(const group of classes){
    const row=nextYearRow(group,year);
    if(row)rows.set(row,new Set([...rows.get(row)||[],...group.shifts]));
  }
  return rows;
}

/** Last year's running classes as this year's rows, each with the fee it had (0 = none). */
export function lastYearRows(classes:readonly YearClass[],year:number):Map<ClassKey,number>{
  const rows=new Map<ClassKey,number>();
  for(const group of classes){
    const row=nextYearRow(group,year);
    if(row)rows.set(row,rows.get(row)||group.fee||0);
  }
  return rows;
}
