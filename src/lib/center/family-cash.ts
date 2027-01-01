import 'server-only';
import mongoose from 'mongoose';
import {createHash} from 'node:crypto';
import {z} from 'zod';
import {CenterActivityLog,CenterCashBatch,CenterExamFeePayment,CenterFeeWaiver,CenterPayment,CenterSettings,CenterStudent} from '@/models/CenterRecords';
import {acquireCenterLocks,normalizedReceipt,receiptLock,studentLock} from './import-locks';
import {calculateStudentDues,monthKey,type DueInput} from './dues';
import {dhakaCalendar} from './month-status';
import {MAX_SIBLING_PERCENT} from './discount-rules';

const oid=z.string().regex(/^[a-f0-9]{24}$/i);
const date=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v=>!Number.isNaN(Date.parse(`${v}T00:00:00Z`))&&new Date(`${v}T00:00:00Z`).toISOString().slice(0,10)===v);
export const familyCashSchema=z.object({requestId:z.string().uuid(),student:oid,receiptNo:z.string().trim().min(1).max(120),paidOn:date,lines:z.array(z.object({student:oid,year:z.number().int().min(1900).max(2200),month:z.number().int().min(1).max(12),amount:z.number().int().positive().max(100000000),discount:z.number().int().min(0).max(100000000)}).strict()).min(2).max(120)}).strict();
type Member={_id:mongoose.Types.ObjectId;name:{bn:string;en?:string};studentId:string;guardianPhone:string;classGroup:mongoose.Types.ObjectId;status:'active';startMonth:DueInput['startMonth'];feeHistory:DueInput['feeHistory'];holds:DueInput['holds']};
type Month={year:number;month:number;due:number};
export type FamilyMember={id:string;name:string;studentId:string;months:Month[];total:number};
export type FamilyDraft={members:FamilyMember[];total:number;percent:number;phone:string};
const safe=(n:number)=>{if(!Number.isSafeInteger(n)||n<0)throw Error('UNSAFE_SUM');return n};
function phoneOf(v:string){if(!/^01[3-9]\d{8}$/.test(v||''))throw Error('FAMILY_PHONE_REQUIRED');return v}
function todayString(){const d=dhakaCalendar(new Date());return `${d.year}-${String(d.month).padStart(2,'0')}-${String(d.day).padStart(2,'0')}`}
/** Same live dues engine as the normal dues list. Never trust an old browser draft for the payment amount. */
async function snapshot(id:string,session?:mongoose.ClientSession):Promise<{draft:FamilyDraft;members:Member[]}>{
 if(!mongoose.isValidObjectId(id))throw Error('STUDENT_UNAVAILABLE');
 const anchor=await CenterStudent.findOne({_id:id,status:'active'}).select('guardianPhone').session(session||null).lean<{guardianPhone:string}|null>();
 if(!anchor)throw Error('STUDENT_UNAVAILABLE');
 const phone=phoneOf(anchor.guardianPhone);
 const members=await CenterStudent.find({guardianPhone:phone,status:'active'}).select('name studentId guardianPhone classGroup status startMonth feeHistory holds').sort({_id:1}).limit(21).session(session||null).lean<Member[]>();
 if(members.length>20)throw Error('FAMILY_TOO_LARGE');
 if(members.length<2)throw Error('NO_FAMILY_DUES');
 const ids=members.map(x=>x._id);
 const [paid,waivers,settings]=await Promise.all([
  CenterPayment.aggregate<{_id:{student:mongoose.Types.ObjectId;year:number;month:number};amount:number}>([{$match:{student:{$in:ids},type:'monthly',status:'valid'}},{$group:{_id:{student:'$student',year:'$academicYear',month:'$month'},amount:{$sum:'$amount'}}}]).session(session||null),
  CenterFeeWaiver.find({student:{$in:ids},status:{$ne:'void'}}).select('student year month').session(session||null).lean<{student:mongoose.Types.ObjectId;year:number;month:number}[]>(),
  CenterSettings.findOne({key:'main'}).select('dueDay siblingDiscountPercent').session(session||null).lean<{dueDay?:number;siblingDiscountPercent?:number}|null>()
 ]);
 const payments=new Map<string,Record<string,number>>(),waived=new Map<string,Set<string>>();
 for(const p of paid){const id=String(p._id.student),map=payments.get(id)||{};map[monthKey(p._id.year,p._id.month)]=safe(p.amount);payments.set(id,map)}
 for(const w of waivers){const id=String(w.student),set=waived.get(id)||new Set<string>();set.add(monthKey(w.year,w.month));waived.set(id,set)}
 const rows=members.map(m=>{const key=String(m._id);const due=calculateStudentDues({...m,payments:payments.get(key)||{},waivers:waived.get(key)||new Set()},new Date(),settings?.dueDay??10);return {id:key,name:m.name.bn,studentId:m.studentId,months:due.months.map(x=>({year:x.year,month:x.month,due:x.due})),total:due.total}}).filter(x=>x.total>0);
 if(rows.length<2)throw Error('NO_FAMILY_DUES');
 return {members,draft:{members:rows,total:safe(rows.reduce((n,x)=>n+x.total,0)),phone,percent:Math.min(MAX_SIBLING_PERCENT,Math.max(0,settings?.siblingDiscountPercent||0))}};
}
export async function loadFamilyDraft(id:string){return (await snapshot(id)).draft}

/** One idempotent transaction, one batch (including all children), one receipt number. */
export async function recordFamilyCash(input:unknown,actor:string){
 if(!mongoose.isValidObjectId(actor))throw Error('INVALID_ACTOR');
 const parsed=familyCashSchema.safeParse(input);if(!parsed.success)throw Error('INVALID_PAYMENT');
 const p=parsed.data,receiptNo=normalizedReceipt(p.receiptNo);
 if(!/^\d+$/.test(receiptNo))throw Error('INVALID_RECEIPT');
 if(p.paidOn>todayString())throw Error('FUTURE_PAYMENT_DATE');
 const lines=[...p.lines].sort((a,b)=>a.student.localeCompare(b.student)||a.year-b.year||a.month-b.month);
 const keyOf=(l:typeof lines[number])=>`${l.student.toLowerCase()}:${monthKey(l.year,l.month)}`;
 if(new Set(lines.map(keyOf)).size!==lines.length)throw Error('DUPLICATE_LINE');
 const ids=[...new Set(lines.map(x=>x.student.toLowerCase()))];if(ids.length<2)throw Error('INVALID_FAMILY');
 const total=safe(lines.reduce((n,l)=>n+l.amount-l.discount,0));if(total<=0||lines.some(l=>l.discount>=l.amount))throw Error('DISCOUNT_TOO_HIGH');
 const digest=createHash('sha256').update(JSON.stringify({student:p.student.toLowerCase(),requestId:p.requestId.toLowerCase(),receiptNo,paidOn:p.paidOn,lines:lines.map(x=>({...x,student:x.student.toLowerCase()}))})).digest('hex');
 await Promise.all([CenterStudent.init(),CenterPayment.init(),CenterCashBatch.init()]);
 const prior=await CenterCashBatch.findOne({requestId:p.requestId}).select('planHash status').lean<{_id:mongoose.Types.ObjectId;planHash:string;status:string}|null>();
 if(prior){if(prior.planHash!==digest)throw Error('REQUEST_ID_CONFLICT');if(prior.status==='void')throw Error('REQUEST_ALREADY_VOID');return {batchId:String(prior._id),replayed:true,total}}
 const session=await mongoose.startSession(),batchId=new mongoose.Types.ObjectId();
 try{
  await session.withTransaction(async()=>{
   await acquireCenterLocks([receiptLock(receiptNo),...ids.map(studentLock)],session);
   if(await CenterCashBatch.exists({requestId:p.requestId}).session(session))throw Error('REQUEST_EXISTS');
   const {draft,members}=await snapshot(p.student,session);
   const eligible=new Map(draft.members.map(m=>[m.id,new Map(m.months.map(x=>[monthKey(x.year,x.month),x.due]))]));
   if(ids.some(id=>!eligible.has(id)))throw Error('FAMILY_CHANGED');
   for(const l of lines){const due=eligible.get(l.student.toLowerCase())?.get(monthKey(l.year,l.month));if(!due||l.amount>due)throw Error('MONTH_UNAVAILABLE')}
   // Unlike normal single-student collection, a family receipt never silently reuses a number outside this batch.
   if(await CenterPayment.exists({status:'valid',$or:[{receiptKey:receiptNo},{receiptNo}]}).session(session)||
    await CenterExamFeePayment.exists({$or:[{receiptKey:receiptNo},{receiptNo}]}).session(session))throw Error('INVALID_RECEIPT');
   const classes=new Map(members.map(m=>[String(m._id),m]));
   const docs=await CenterPayment.insertMany(lines.map(l=>({student:l.student,classGroupAtPayment:classes.get(l.student.toLowerCase())!.classGroup,type:'monthly',academicYear:l.year,month:l.month,amount:l.amount,discount:l.discount,receiptNo,receiptKey:receiptNo,paidOn:p.paidOn,receivedBy:actor,note:'',groupId:p.requestId,status:'valid'})),{session});
   await CenterCashBatch.create([{_id:batchId,requestId:p.requestId,planHash:digest,student:ids[0],receiptNo,receiptKey:receiptNo,paidOn:p.paidOn,actor,paymentIds:docs.map(d=>d._id),status:'valid'}],{session});
   for(const id of ids){const updated=await CenterStudent.updateOne({_id:id,status:'active'},{$inc:{revision:1}},{session});if(updated.modifiedCount!==1)throw Error('STUDENT_CHANGED')}
   await CenterActivityLog.create([{actor,action:'cash.collect',target:batchId,after:{student:p.student,familyStudents:ids,receiptNo,total,paymentIds:docs.map(d=>d._id)}}],{session});
  });
  return {batchId:String(batchId),replayed:false,total};
 }catch(e){if((e as {code?:number}).code===11000||(e as Error).message==='REQUEST_EXISTS'){
  const found=await CenterCashBatch.findOne({requestId:p.requestId}).select('planHash status').lean<{_id:mongoose.Types.ObjectId;planHash:string;status:string}|null>();
  if(found?.planHash===digest&&found.status==='valid')return {batchId:String(found._id),replayed:true,total};
  throw Error('CONFLICT_RETRY')
 }throw e}finally{await session.endSession()}
}
