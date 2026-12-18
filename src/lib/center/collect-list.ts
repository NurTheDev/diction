import type {DueMonth} from './dues';
import {asciiDigits} from '../admin/format';

/** One line of the "students with dues" list on the collect screen. Totals come from the dues engine unchanged. */
export type CollectDueRow={
  id:string;name:{bn:string;en:string};studentId:string;phone:string;
  classId:string;className:{bn:string;en?:string};
  months:number;total:number;oldest:{year:number;month:number};
};

type Row={student:{_id:unknown;name:{bn:string;en:string};studentId:string;guardianPhone:string};months:DueMonth[];total:number};

type RepeatSource={
  status:string;
  nextUnpaid:{year:number;month:number;due:number}|null;
  /** The collect screen's ledger is ordered newest first by createdAt and _id. */
  ledger:{type:string;status:string;amount:number;discount?:number}[];
};
/** A shortcut is a draft, never a payment. Take one valid monthly line's face amount
 * (not its discount or another fee), and target the oldest still-unpaid month. */
export function repeatMonthlyOffer(student:RepeatSource){
  const target=student.nextUnpaid;
  if(student.status!=='active'||!target||target.due<=0||!Number.isInteger(target.year)||!Number.isInteger(target.month)||target.month<1||target.month>12)return null;
  const last=student.ledger.find(line=>line.type==='monthly'&&line.status==='valid'&&Number.isSafeInteger(line.amount)&&line.amount>0);
  return last?{year:target.year,month:target.month,due:target.due,amount:last.amount}:null;
}

/** A student who owes nothing is not on the list; the oldest owed month is the one the desk collects first. */
export function collectRow(row:Row,cls:{id:string;name:{bn:string;en?:string}}):CollectDueRow|null{
  const owed=row.months.filter(m=>m.due>0).sort((a,b)=>a.year-b.year||a.month-b.month);
  if(!owed.length||!(row.total>0))return null;
  return {
    id:String(row.student._id),name:row.student.name,studentId:row.student.studentId,phone:row.student.guardianPhone||'',
    classId:cls.id,className:cls.name,months:owed.length,total:row.total,
    oldest:{year:owed[0].year,month:owed[0].month},
  };
}

/** The dues list's own filter: name (either language), student ID or guardian phone; Bangla digits work. */
export function matchesDue(row:Pick<CollectDueRow,'name'|'studentId'|'phone'>,query:string):boolean{
  const q=asciiDigits(query).trim().toLowerCase();
  if(!q)return true;
  return [row.name.bn,row.name.en,row.studentId,row.phone].some(v=>asciiDigits(v||'').toLowerCase().includes(q));
}

/** Receipt books count up: the number after the last one this desk saved, same width ("0099" → "0100"). */
export function nextReceipt(last:string|null|undefined):string{
  const v=asciiDigits(last||'').trim();
  if(!/^\d{1,12}$/.test(v))return '';
  return String(Number(v)+1).padStart(v.length,'0');
}
