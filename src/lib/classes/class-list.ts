/** How the one class list is built: which rows, in which order, under which name. Pure. */
import {formatDigits} from '@/lib/admin/format';
import {CLASS_PLACES,isPlainClass,type ClassPlace} from './class-catalog';
import {SAVED_SHIFT_WORDS,isShiftKey,shiftKeyOfWord,shiftWordsOf,type ShiftLabels} from './class-shared';

export type ListedClass={id:string;name:{bn:string;en?:string};level?:string;year:number;shift?:string;shifts?:string[];place:ClassPlace|null};

/** The shifts a class runs, as words. */
export const shiftText=(group:{shift?:string;shifts?:string[]},labels:ShiftLabels):string=>shiftWordsOf({shifts:group.shifts||[],shift:group.shift||''})
  .filter(word=>word!=='general').map(word=>{const key=isShiftKey(word)?word:shiftKeyOfWord(word,SAVED_SHIFT_WORDS);return key?labels[key]:word}).join(', ');

/**
 * `keepOther` says whether a class of another year stays. The place decides the order and the name
 * ("SSC 2027" is Class 10 of 2026 and the SSC Model Test of 2027), unless two share the place or the
 * center named a section itself. Two entries never read the same: the shift is added, then the year.
 */
export function tidyClassList<T extends ListedClass>(groups:readonly T[],year:number,
  names:Record<ClassPlace,{bn:string;en:string}>,shifts:{bn:ShiftLabels;en:ShiftLabels},keepOther:(group:T)=>boolean):T[]{
  const kept=groups.filter(group=>group.year===year||!group.place||keepOther(group));
  const same=(group:T)=>kept.filter(other=>other.year===group.year&&other.place===group.place).length;
  const named=kept.map(group=>({group,name:group.place&&same(group)===1&&isPlainClass(group)?names[group.place]:group.name}));
  const rank=({group}:{group:T})=>[group.place?CLASS_PLACES.indexOf(group.place):99,group.year===year?0:1,-group.year,isPlainClass(group)?0:1];
  const ordered=named.sort((a,b)=>rank(a).map((value,i)=>value-rank(b)[i]).find(Boolean)||0);
  return ordered.map(({group,name})=>{
    const twins=ordered.filter(other=>other.group!==group&&other.name.bn===name.bn);
    if(!twins.length)return {...group,name};
    const near=twins.filter(other=>other.group.year===group.year),shift=shiftText(group,shifts.bn);
    const tail=[
      ...(near.length&&shift&&near.every(other=>shiftText(other.group,shifts.bn)!==shift)?[[shift,shiftText(group,shifts.en)]]:[]),
      ...(group.year!==year?[[formatDigits(String(group.year),'bn'),String(group.year)]]:[]),
    ];
    if(!tail.length)return {...group,name};
    return {...group,name:{bn:`${name.bn} (${tail.map(word=>word[0]).join(', ')})`,en:`${name.en||name.bn} (${tail.map(word=>word[1]).join(', ')})`}};
  });
}

/** The list a new student chooses from when they start in `year`: that year's classes, and a class only another year has. */
export const classListOf=<T extends ListedClass>(groups:readonly T[],year:number,names:Record<ClassPlace,{bn:string;en:string}>,shifts:{bn:ShiftLabels;en:ShiftLabels}):T[]=>
  tidyClassList(groups.filter(group=>group.year===year||!group.place||!groups.some(other=>other.year===year&&other.place===group.place)),year,names,shifts,()=>true);

/** The Classes page: a closed class of a past year leaves the board by itself. It is kept, because old fees, marks and rolls name it. */
export const currentClasses=<T extends {academicYear:number;active:boolean}>(cards:readonly T[],year:number):{shown:T[];old:T[]}=>{
  const past=(card:T)=>!card.active&&card.academicYear<year;
  return {shown:cards.filter(card=>!past(card)),old:cards.filter(past)};
};
