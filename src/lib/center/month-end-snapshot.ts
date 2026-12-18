import mongoose from 'mongoose';
import {CenterClassGroup} from '@/models/CenterRecords';
import {CenterMonthEndDue} from '@/models/CenterMonthEndDue';
import {liveClassDues} from './dues-query';
import {normalizePhone} from './phone';
import {dhakaCalendar} from './month-status';

export type MonthEndRow={student:string;studentId:string;nameBn:string;classGroup:string;classNameBn:string;guardianPhone:string;amountDue:number};
export type MonthEndFamily={key:string;phone:string;members:MonthEndRow[];total:number};

/** Cron at 17:55 UTC = 23:55 Dhaka. Only the final local day and its last five minutes
 * may write the record. A late or skipped job must NOT backdate today's live dues. */
export function monthEndWindow(now:Date):{year:number;month:number}|null{
 const d=dhakaCalendar(now);
 const time=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Dhaka',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(now);
 if(d.day!==new Date(Date.UTC(d.year,d.month,0)).getUTCDate()||time<'23:55'||time>'23:59')return null;
 return {year:d.year,month:d.month};
}
export function monthEndFamilies(rows:readonly MonthEndRow[]):MonthEndFamily[]{
 const families=new Map<string,MonthEndFamily>();
 for(const row of rows){
  if(!Number.isSafeInteger(row.amountDue)||row.amountDue<=0)throw Error('INVALID_DUE');
  const phone=normalizePhone(row.guardianPhone||'');
  const key=phone||`student:${row.student}`;
  let family=families.get(key);
  if(!family){family={key,phone:phone||'',members:[],total:0};families.set(key,family)}
  family.members.push(row);family.total+=row.amountDue;
  if(!Number.isSafeInteger(family.total))throw Error('UNSAFE_DUE');
 }
 return [...families.values()].sort((a,b)=>b.total-a.total||a.key.localeCompare(b.key));
}

/** Append-only, one centre-wide record per Dhaka month. Snapshot reads in one transaction,
 * so concurrent receipts cannot turn one class into a later, inconsistent slice. */
export async function captureMonthEndDues(now=new Date()):Promise<{status:'outside_window'|'created'|'exists';year?:number;month?:number;total?:number;students?:number}>{
 const period=monthEndWindow(now);
 if(!period)return {status:'outside_window'};
 await CenterMonthEndDue.init();
 const existing=await CenterMonthEndDue.findOne(period).select('_id').lean();
 if(existing)return {status:'exists',...period};
 const session=await mongoose.startSession();
 try{
  return await session.withTransaction(async()=>{
   const groups=await CenterClassGroup.find({active:true}).select('name').sort({_id:1}).limit(201).session(session).lean<{_id:mongoose.Types.ObjectId;name:{bn:string}}[]>();
   if(groups.length>200)throw Error('TOO_MANY_CLASSES');
   const rows:MonthEndRow[]=[];
   for(const group of groups){
    const data=await liveClassDues(String(group._id),now,session);
    for(const row of data.rows){rows.push({student:String(row.student._id),studentId:row.student.studentId,
      nameBn:row.student.name.bn,classGroup:String(group._id),classNameBn:group.name.bn,
      guardianPhone:row.student.guardianPhone||'',amountDue:row.total});}
    if(rows.length>5000)throw Error('TOO_MANY_DUES');
   }
   const total=rows.reduce((sum,row)=>sum+row.amountDue,0);
   if(!Number.isSafeInteger(total))throw Error('UNSAFE_DUE');
   await CenterMonthEndDue.create([{...period,capturedAt:now,total,rows}],{session});
   return {status:'created' as const,...period,total,students:rows.length};
  },{readConcern:{level:'snapshot'},writeConcern:{w:'majority'}});
 }catch(error){
  if((error as {code?:number}).code===11000&&await CenterMonthEndDue.exists(period))return {status:'exists',...period};
  throw error;
 }finally{await session.endSession()}
}
