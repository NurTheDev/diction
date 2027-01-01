/**
 * R6 slice 1 — the joins every report loader shares: payment rows are stored as ids, and a report a
 * person reads carries names. One bulk fetch per collection, never one per row.
 */
import {shownShift} from '@/lib/classes/class-shared';
import 'server-only';
import {CenterClassGroup,CenterExamAdmission,CenterExamFeePayment,CenterPayment,CenterStudent} from '@/models/CenterRecords';
import {User} from '@/models/User';
import type {PaymentRow} from './collections';

export type LeanPayment={
  _id:unknown;student:unknown;classGroupAtPayment:unknown;type:string;otherLabel?:string;
  academicYear:number;month?:number|null;amount:number;discount?:number;receiptNo?:string;paidOn?:string;
  receivedBy?:unknown;note?:string;groupId?:string;createdAt:Date;
};

/**
 * People who come only for exams pay into a ledger of their own. That money is income like any other from this
 * day on (owner's decision, 2027-01-01). Earlier days keep the totals that were already reported.
 */
export const EXAM_ONLY_FROM='2027-01-01';
export async function examOnlyPayments(from:string,to:string):Promise<LeanPayment[]>{
  const start=from>EXAM_ONLY_FROM?from:EXAM_ONLY_FROM;
  if(to<start)return [];
  const rows=await CenterExamFeePayment.find({status:'valid',paidOn:{$gte:start,$lte:to}}).sort({createdAt:1,_id:1})
    .lean<{_id:unknown;admission:unknown;month?:string;amount:number;receiptNo:string;paidOn:string;receivedBy:unknown;createdAt:Date}[]>();
  const classes=new Map((await CenterExamAdmission.find({_id:{$in:rows.map(row=>row.admission)}}).select('classGroup')
    .lean<{_id:unknown;classGroup?:unknown}[]>()).map(row=>[String(row._id),row.classGroup]));
  return rows.map(row=>({_id:row._id,student:row.admission,classGroupAtPayment:classes.get(String(row.admission)),type:'exam_only',
    academicYear:Number((row.month||row.paidOn).slice(0,4)),month:row.month?Number(row.month.slice(5,7)):null,
    amount:row.amount,receiptNo:row.receiptNo,paidOn:row.paidOn,receivedBy:row.receivedBy,createdAt:row.createdAt}));
}

export function classLabelOf(name:{bn:string;en?:string}|undefined,shift:string|undefined,locale:string):string{
  const base=name?(locale==='en'&&name.en?name.en:name.bn):'';
  return shift?`${base} ${shownShift(shift)}`.trim():base;
}

export async function joinPaymentRows(payments:LeanPayment[],locale:string):Promise<PaymentRow[]>{
  const studentIds=[...new Set(payments.filter(p=>p.type!=='exam_only').map(p=>String(p.student)))];
  const guestIds=[...new Set(payments.filter(p=>p.type==='exam_only').map(p=>String(p.student)))];
  const classIds=[...new Set(payments.filter(p=>p.classGroupAtPayment).map(p=>String(p.classGroupAtPayment)))];
  const userIds=[...new Set(payments.map(p=>(p.receivedBy?String(p.receivedBy):'')))].filter(Boolean);
  const [students,groups,users,guests]=await Promise.all([
    CenterStudent.find({_id:{$in:studentIds}}).select('studentId name').lean<{_id:unknown;studentId:string;name:{bn:string;en?:string}}[]>(),
    CenterClassGroup.find({_id:{$in:classIds}}).select('name shift').lean<{_id:unknown;name:{bn:string;en?:string};shift?:string}[]>(),
    userIds.length?User.find({_id:{$in:userIds}}).select('name').lean<{_id:unknown;name:string}[]>():Promise.resolve([] as {_id:unknown;name:string}[]),
    guestIds.length?CenterExamAdmission.find({_id:{$in:guestIds}}).select('name').lean<{_id:unknown;name:string}[]>():[],
  ]);
  const studentById=new Map(students.map(s=>[String(s._id),s]));
  const groupById=new Map(groups.map(g=>[String(g._id),g]));
  const guestById=new Map(guests.map(g=>[String(g._id),g.name]));
  const userById=new Map(users.map(u=>[String(u._id),u]));
  return payments.map(p=>{
    const student=studentById.get(String(p.student));
    const group=groupById.get(String(p.classGroupAtPayment));
    const operator=p.receivedBy?userById.get(String(p.receivedBy)):undefined;
    return {
      id:String(p._id),studentKey:String(p.student),groupId:p.groupId||'',
      studentId:student?student.studentId:'',
      studentName:student?(locale==='en'&&student.name.en?student.name.en:student.name.bn):guestById.get(String(p.student))||'',
      classLabel:classLabelOf(group?.name,group?.shift,locale),
      type:p.type,
      otherLabel:p.otherLabel||'',
      monthKey:(p.type==='monthly'||p.type==='exam_only')&&p.month?`${p.academicYear}-${String(p.month).padStart(2,'0')}`:null,
      /* Group 3: a collection report counts what came in, so a line's discount comes off it. The
         student's own ledger keeps the fee whole — that is the record of what the month cost. */
      amount:p.amount-(p.discount||0),
      receiptNo:p.receiptNo||'',
      paidOn:p.paidOn||'',
      operatorId:p.receivedBy?String(p.receivedBy):'',
      operatorName:operator?.name||'',
      note:p.note||'',
    };
  }).sort((a,b)=>a.paidOn.localeCompare(b.paidOn)||a.id.localeCompare(b.id));
}

export const dayRange=(year:number,month:number)=>{
  const from=`${year}-${String(month).padStart(2,'0')}-01`;
  const last=new Date(Date.UTC(year,month,0)).getUTCDate();
  return {from,to:`${year}-${String(month).padStart(2,'0')}-${String(last).padStart(2,'0')}`};
};

export async function paymentsOn(date:string):Promise<LeanPayment[]>{
  return paymentsBetween(date,date);
}

export async function paymentsBetween(from:string,to:string):Promise<LeanPayment[]>{
  return (await Promise.all([
    CenterPayment.find({status:'valid',paidOn:{$gte:from,$lte:to}}).sort({createdAt:1,_id:1}).lean<LeanPayment[]>(),
    examOnlyPayments(from,to),
  ])).flat();
}
