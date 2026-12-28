import mongoose,{type FilterQuery} from 'mongoose';
import bn from '@/messages/bn.json';
import en from '@/messages/en.json';
import {CenterClassGroup,CenterStudent} from '@/models/CenterRecords';
import {dhakaCalendar} from '@/lib/center/month-status';
import {CLASS_PLACES,TAUGHT_GRADES,isPlainClass,placeOf,type ClassPlace} from './class-catalog';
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
 * Every running class a screen may offer: ONE entry for each of Class 4-12 and the two Model Test batches,
 * without a year, then the center's own classes. Next year's classes wait until 1 January, also when students
 * are already admitted into them, so no list says a class twice; last year's stay while they have students.
 * `everyYear` asks for all of them (a new student may start next January), `past` adds the closed classes and
 * the earlier years, and `keep` is the class a link or a saved record already names.
 */
export async function classChoices<T extends ClassChoice>(fields='',filter:FilterQuery<unknown>={},
  options:{now?:Date;everyYear?:boolean;past?:boolean;keep?:string}={}):Promise<Placed<T>[]>{
  const {year}=dhakaCalendar(options.now??new Date());
  const [rows,used,ever]=await Promise.all([
    CenterClassGroup.find({...(options.past?{}:mongoose.isValidObjectId(options.keep)?{$or:[{active:true},{_id:options.keep}]}:{active:true}),...filter}).select(`name level academicYear shift shifts order active ${fields}`)
      .sort({academicYear:-1,order:1,'name.bn':1}).limit(300).lean<T[]>(),
    CenterStudent.distinct('classGroup',{status:{$in:['active','on_hold']}}),
    options.past?Promise.all([CenterStudent.distinct('classGroup'),CenterStudent.distinct('classHistory.classGroup')]).then(sets=>new Set(sets.flat().map(String))):null,
  ]);
  const busy=new Set(used.map(String));
  const placed=rows.map((row):ListedClass&{row:T}=>({row,id:String(row._id),name:row.name,level:row.level,year:row.academicYear,
    shift:row.shift,shifts:row.shifts,place:placeOf({id:String(row._id),name:row.name,level:row.level,year:row.academicYear})}));
  const running=new Set(placed.filter(item=>item.year===year&&item.row.active!==false).map(item=>item.place));
  // The closed half of a class that was saved twice: the running one stands for both.
  const live=new Set(placed.filter(item=>item.place&&item.row.active!==false).map(item=>`${item.year}:${item.place}`));
  // Class 1-3 are not taught here: a closed one that never had a student is not a past class either.
  const unused=(item:ListedClass&{row:T})=>!!ever&&/^c\d/.test(item.place||'')&&!(TAUGHT_GRADES as readonly string[]).includes(item.place!.slice(1))&&!ever.has(item.id);
  const shown=placed.filter(item=>!(item.row.active===false&&unused(item))).filter(item=>item.row.active!==false||item.id===options.keep||!live.has(`${item.year}:${item.place}`)||!isPlainClass(item));
  const listed=tidyClassList(shown,year,placeNames,shiftNames,options.everyYear?()=>true:item=>item.id===options.keep
    ||(item.year>year?busy.has(item.id)&&!running.has(item.place):busy.has(item.id)||!!options.past));
  return listed.map(({row,name,place})=>({...row,name,place}));
}

/** The same classes as a new-student form lists them, for this year and the next. */
export function classLists(groups:readonly ClassChoice[],years:readonly number[],locale:string):{year:number;rows:{id:string;name:string}[]}[]{
  const listed=groups.map((row):ListedClass=>({id:String(row._id),name:row.name,level:row.level,year:row.academicYear,shift:row.shift,shifts:row.shifts,
    place:placeOf({id:String(row._id),name:row.name,level:row.level,year:row.academicYear})}));
  return years.map(year=>({year,rows:classListOf(listed,year,placeNames,shiftNames).map(({id,name})=>({id,name:(locale==='en'?name.en:name.bn)||name.bn}))}));
}
