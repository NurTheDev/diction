import 'server-only';
import type {FilterQuery} from 'mongoose';
import {normalizePhone} from '@/lib/center/phone';
import {CenterSettings,CenterStudent} from '@/models/CenterRecords';
import {User} from '@/models/User';

/**
 * Which children a parent login belongs to. The office confirms a pair by hand (`User.centerChildren`).
 * Until the owner turns on "confirmed only", a matching mobile number is enough as well, as it always was;
 * after that a wrong digit in a student's record shows nobody else's child.
 */
type Child={_id?:unknown;guardianPhone?:string;altPhone?:string};
type Parent={_id:unknown;name:string;phone?:string;centerChildren?:unknown[]};
const phonesOf=(child:Child)=>[...new Set([child.guardianPhone,child.altPhone].map(value=>normalizePhone(String(value||''))).filter((value):value is string=>!!value))];
// shortcut: matches parent phones stored as 01…, +8801… or 8801…; widen if accounts store other shapes.
const written=(phones:string[])=>phones.flatMap(phone=>[phone,`+88${phone}`,`88${phone}`]);

export async function confirmedParentsOnly():Promise<boolean>{
  return (await CenterSettings.findOne({key:'main'}).select('confirmedParentsOnly').lean<{confirmedParentsOnly?:boolean}|null>())?.confirmedParentsOnly===true;
}

/** The active parent logins of each student, by student id. */
export async function parentsOf(students:readonly Child[],accounts:FilterQuery<unknown>={}):Promise<Map<string,string[]>>{
  const only=await confirmedParentsOnly(),ids=students.map(row=>row._id).filter(Boolean),phones=only?[]:written(students.flatMap(phonesOf));
  if(!ids.length&&!phones.length)return new Map();
  // A whole school in one question is shorter as "every parent" than as thousands of numbers.
  const near=students.length>300?{}:{$or:[{centerChildren:{$in:ids}},...(phones.length?[{phone:{$in:phones}}]:[])]};
  const parents=await User.find({$and:[accounts,{role:'parent',active:true},near]}).select('phone centerChildren').lean<Parent[]>();
  const byPhone=new Map<string,string[]>(),byChild=new Map<string,string[]>(),put=(map:Map<string,string[]>,key:string,id:string)=>map.set(key,[...(map.get(key)||[]),id]);
  for(const parent of parents){
    const phone=!only&&normalizePhone(String(parent.phone||''));
    if(phone)put(byPhone,phone,String(parent._id));
    for(const child of parent.centerChildren||[])put(byChild,String(child),String(parent._id));
  }
  return new Map(students.map(row=>[String(row._id),[...new Set([...(byChild.get(String(row._id))||[]),...phonesOf(row).flatMap(phone=>byPhone.get(phone)||[])])]]));
}

/** Which students a parent login may see, as a filter. `null` is nobody. */
export async function childrenFilter(account:{phone?:string;centerChildren?:unknown[]}|null):Promise<FilterQuery<unknown>|null>{
  const phone=await confirmedParentsOnly()?null:normalizePhone(String(account?.phone||'')),any=[
    ...(account?.centerChildren?.length?[{_id:{$in:account.centerChildren}}]:[]),...(phone?[{guardianPhone:phone},{altPhone:phone}]:[])];
  return any.length?{$or:any,status:{$ne:'removed'}}:null;
}

export interface LinkChild{id:string;name:{bn:string;en?:string};code:string;classGroup:string;guardian:string;confirmed:boolean;phone:boolean}
export interface ParentLinks{id:string;name:string;phone:string;children:LinkChild[]}
/** Every parent login with the children it has or would have by its number, those to look at first. */
export async function parentLinks():Promise<ParentLinks[]>{
  const parents=await User.find({role:'parent',active:true}).select('name phone centerChildren').sort({name:1,_id:1}).limit(5000).lean<Parent[]>();
  const phones=[...new Set(parents.map(row=>normalizePhone(String(row.phone||''))).filter((value):value is string=>!!value))],ids=parents.flatMap(row=>row.centerChildren||[]);
  const students=await CenterStudent.find({status:{$ne:'removed'},$or:[{_id:{$in:ids}},{guardianPhone:{$in:phones}},{altPhone:{$in:phones}}]})
    .select('name studentId classGroup guardianName guardianPhone altPhone').limit(5000).lean<(Child&{_id:unknown;name:{bn:string;en?:string};studentId?:string;classGroup?:unknown;guardianName?:string})[]>();
  const byPhone=new Map<string,typeof students>(),byId=new Map(students.map(row=>[String(row._id),row]));
  for(const row of students)for(const phone of phonesOf(row))byPhone.set(phone,[...(byPhone.get(phone)||[]),row]);
  return parents.map(parent=>{
    const near=byPhone.get(normalizePhone(String(parent.phone||''))||'')||[],own=new Set((parent.centerChildren||[]).map(String));
    const all=new Map([...[...own].flatMap(id=>byId.get(id)||[]),...near].map(row=>[String(row._id),row]));
    return {id:String(parent._id),name:parent.name,phone:parent.phone||'',children:[...all].map(([id,row])=>({id,name:row.name,code:row.studentId||'',classGroup:String(row.classGroup||''),
      guardian:row.guardianName||'',confirmed:own.has(id),phone:near.includes(row)}))};
  }).filter(row=>row.children.length);
}
/** Children a parent login matches by number only, while only confirmed ones are shown: somebody has to look. */
export async function unconfirmedLinks():Promise<number>{
  return await confirmedParentsOnly()?(await parentLinks()).reduce((sum,row)=>sum+row.children.filter(child=>!child.confirmed).length,0):0;
}

/** Confirm pairs, only ones the number already points to: a made-up pair opens nothing. */
export async function confirmLinks(pairs:readonly {parent:string;student:string}[]):Promise<{parent:string;student:string}[]>{
  const known=new Map((await parentLinks()).map(row=>[row.id,new Set(row.children.map(child=>child.id))]));
  const good=pairs.filter(pair=>known.get(pair.parent)?.has(pair.student)),byParent=new Map<string,string[]>();
  for(const pair of good)byParent.set(pair.parent,[...(byParent.get(pair.parent)||[]),pair.student]);
  await Promise.all([...byParent].map(([parent,students])=>User.updateOne({_id:parent,role:'parent'},{$addToSet:{centerChildren:{$each:students}}})));
  return good;
}
export async function removeLink(parent:string,student:string):Promise<boolean>{
  return (await User.updateOne({_id:parent,role:'parent'},{$pull:{centerChildren:student}})).modifiedCount>0;
}
/** A login the office makes from a student's own record belongs to every child with that guardian number. */
export async function linkNewParent(parent:string,phone:string):Promise<void>{
  const children=await CenterStudent.find({guardianPhone:phone,status:{$ne:'removed'}}).distinct('_id');
  await User.updateOne({_id:parent,role:'parent'},{$addToSet:{centerChildren:{$each:children}}});
}
