/** Which classes need a person, as pure rules. Read by the classes page, the dashboard and the morning summary. */
import {nextPlace,placeOf} from './class-catalog';

export type NeedClass={id:string;name:{bn:string;en?:string};level?:string;year:number;fee:number;free:boolean;students:number};
export type FeeNeed={id:string;name:{bn:string;en?:string};students:number;last:number};
export type ClassNeeds={
  /** Classes with students (from December: next year's classes that will get students) and no fee. */
  fees:{year:number;rows:FeeNeed[]};
  /** Model Test batches that still have students after their exam season. */
  finished:{id:string;name:{bn:string;en?:string};students:number}[];
  /** Students still in a class of last year that has a next class. */
  behind:{count:number;id:string};
  /** New students nobody has said the coming year's class of. */
  deciding:number;
  /** Students the site moved in the last week. */
  moved:number;
};

export function classNeedsOf(groups:readonly NeedClass[],today:{year:number;month:number}):Omit<ClassNeeds,'moved'|'deciding'>{
  const placed=groups.map(group=>({...group,place:placeOf(group)}));
  const year=today.month===12?today.year+1:today.year,next=year>today.year;
  const at=(of:number,place:string|null)=>placed.filter(group=>group.year===of&&group.place===place);
  const fees=placed.filter(group=>group.year===year&&group.place&&!group.fee&&!group.free).map(group=>({id:group.id,name:group.name,
    students:next?placed.filter(from=>from.year===today.year&&nextPlace(from.place)===group.place).reduce((sum,from)=>sum+from.students,0):group.students,
    last:at(year-1,group.place).find(old=>old.fee)?.fee||0})).filter(row=>row.students);
  const exam=(place:string|null)=>place==='ssc'||place==='hsc';
  const finished=placed.filter(group=>exam(group.place)&&group.students&&(group.year<today.year||(group.year===today.year&&today.month>=9)))
    .map(({id,name,students})=>({id,name,students}));
  const behind=placed.filter(group=>group.year<today.year&&group.place&&!exam(group.place)&&group.students);
  return {fees:{year,rows:fees},finished,behind:{count:behind.reduce((sum,group)=>sum+group.students,0),id:behind[0]?.id||''}};
}
