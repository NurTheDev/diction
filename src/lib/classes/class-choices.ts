import type {FilterQuery} from 'mongoose';
import bn from '@/messages/bn.json';
import en from '@/messages/en.json';
import {CenterClassGroup,CenterStudent} from '@/models/CenterRecords';
import {dhakaCalendar} from '@/lib/center/month-status';
import {CLASS_PLACES,placeOf,type ClassPlace} from './class-catalog';
import {shiftLabelsOf} from './class-shared';
import {setupName} from './class-setup-db';
import {classListOf,tidyClassList,type ListedClass} from './class-list';

type Name={bn:string;en?:string};
export type ClassChoice={_id:unknown;name:Name;level?:string;academicYear:number;shift?:string;shifts?:string[];order?:number;active?:boolean};
export type Placed<T>=T&{place:ClassPlace|null};

const shiftNames={bn:shiftLabelsOf(key=>bn.classAdmin[key]),en:shiftLabelsOf(key=>en.classAdmin[key])};
/** The names of the fixed list, from the catalogs. */
const placeNames=Object.fromEntries(CLASS_PLACES.map(place=>[place,setupName(place)])) as Record<ClassPlace,{bn:string;en:string}>;

/**
 * Every running class a screen may offer: ONE entry for each of Class 1-12 and the two Model Test batches,
 * without a year, then the center's own classes. A class of another year is offered only while it still has
 * students, or when `everyYear` asks for all of them (a new student may start next January). `past` adds the
 * closed classes and the earlier years, for a screen that also reads old months.
 */
export async function classChoices<T extends ClassChoice>(fields='',filter:FilterQuery<unknown>={},
  options:{now?:Date;everyYear?:boolean;past?:boolean}={}):Promise<Placed<T>[]>{
  const {year}=dhakaCalendar(options.now??new Date());
  const [rows,used]=await Promise.all([
    CenterClassGroup.find({...(options.past?{}:{active:true}),...filter}).select(`name level academicYear shift shifts order active ${fields}`)
      .sort({academicYear:-1,order:1,'name.bn':1}).limit(300).lean<T[]>(),
    CenterStudent.distinct('classGroup',{status:{$in:['active','on_hold']}}),
  ]);
  const busy=new Set(used.map(String));
  const listed=tidyClassList(rows.map((row):ListedClass&{row:T}=>({row,id:String(row._id),name:row.name,level:row.level,year:row.academicYear,
    shift:row.shift,shifts:row.shifts,place:placeOf({id:String(row._id),name:row.name,level:row.level,year:row.academicYear})})),
  year,placeNames,shiftNames,options.everyYear?()=>true:item=>busy.has(item.id)||!!options.past&&item.year<year);
  return listed.map(({row,name,place})=>({...row,name,place}));
}

/** The same classes as a new-student form lists them, for this year and the next. */
export function classLists(groups:readonly ClassChoice[],years:readonly number[],locale:string):{year:number;rows:{id:string;name:string}[]}[]{
  const listed=groups.map((row):ListedClass=>({id:String(row._id),name:row.name,level:row.level,year:row.academicYear,shift:row.shift,shifts:row.shifts,
    place:placeOf({id:String(row._id),name:row.name,level:row.level,year:row.academicYear})}));
  return years.map(year=>({year,rows:classListOf(listed,year,placeNames,shiftNames).map(({id,name})=>({id,name:(locale==='en'?name.en:name.bn)||name.bn}))}));
}
