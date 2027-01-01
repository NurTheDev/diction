import 'server-only';
import mongoose,{type ClientSession} from 'mongoose';
import {connectDB} from '@/lib/db';
import {dhakaDay} from '@/lib/admin/today';
import {printNotice} from '@/lib/routine/read';
import {shiftDate,type Language} from '@/lib/routine/time';
import {TeacherClass,TeacherPaySettings,TeacherPayment,TeacherRate,type ITeacherClass,type ITeacherPaySettings,type ITeacherPayment,type Scan} from '@/models/TeacherPay';
import {User} from '@/models/User';
import {judge,lateStreaks,paySum,type ClassFacts,type Judged,type PaySum} from './rules';

export async function paySettings():Promise<ITeacherPaySettings>{
  await connectDB();
  return await TeacherPaySettings.findOne({key:'main'}).lean<ITeacherPaySettings>()||new TeacherPaySettings({key:'main'}).toObject() as ITeacherPaySettings;
}
/** The wall clock of Dhaka, `HH:MM`. */
export const clockAt=(at:Date):string=>new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Dhaka',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(at);

export interface Planned{teacher:string;teacherName:string;start:string;end:string;className:string;subject:string}
/** What the routine says for a day, substitutes included. Two classes sitting together are one class to teach. */
export async function plannedClasses(day:string,language:Language):Promise<Planned[]>{
  await connectDB();
  const notice=await printNotice(day,language),found=new Map<string,Planned>();
  for(const row of notice?.classes||[])if(row.status!=='holiday')for(const period of row.periods){
    if(!period.teacherId)continue;
    const key=`${period.teacherId}~${period.start}`,subject=language==='en'?period.subjectEn||period.subjectBn:period.subjectBn,had=found.get(key);
    if(!had){found.set(key,{teacher:period.teacherId,teacherName:period.teacherName,start:period.start,end:period.end,className:row.className,subject});continue}
    if(period.end>had.end)had.end=period.end;
    if(!had.className.split(' + ').includes(row.className))had.className+=` + ${row.className}`;
    if(subject&&!had.subject.split(' + ').includes(subject))had.subject=[had.subject,subject].filter(Boolean).join(' + ');
  }
  return [...found.values()].sort((a,b)=>a.start.localeCompare(b.start)||a.teacherName.localeCompare(b.teacherName));
}

export interface ClassView{id:string;teacher:string;teacherName:string;day:string;start:string;end:string;className:string;subject:string;
  extra:boolean;absent:boolean;startedAt:string;endedAt:string;startScan:Scan|null;endScan:Scan|null;rate:number|null;decided:number|null;note:string;
  changes:{at:string;byName:string;field:string;from:string;to:string}[];payment:string;facts:ClassFacts;judged:Judged}
export const factsOf=(row:ITeacherClass):ClassFacts=>({day:row.day,start:row.start,end:row.end||'',extra:!!row.extra,absent:!!row.absent,startedAt:row.startedAt||null,endedAt:row.endedAt||null,
  startOk:row.startScan?.ok!==false,endOk:row.endScan?.ok!==false,rate:row.rate??null,longRate:row.longRate??null,pay:row.pay??null,paid:row.paid??null});
function viewOf(row:ITeacherClass,judged:Judged,facts:ClassFacts,language:Language):ClassView{
  const word=(text:{bn?:string;en?:string}|undefined)=>(language==='en'?text?.en||text?.bn:text?.bn)||'';
  return {id:String(row._id),teacher:String(row.teacher),teacherName:row.teacherName,day:row.day,start:row.start,end:row.end||'',className:word(row.className),subject:word(row.subject),
    extra:facts.extra,absent:facts.absent,startedAt:row.startedAt?clockAt(row.startedAt):'',endedAt:row.endedAt?clockAt(row.endedAt):'',
    startScan:row.startScan||null,endScan:row.endScan||null,rate:facts.rate,decided:facts.pay,note:row.note||'',
    changes:(row.changes||[]).map(entry=>({at:entry.at.toISOString(),byName:entry.byName,field:entry.field,from:entry.from,to:entry.to})),
    payment:row.payment?String(row.payment):'',facts,judged};
}
/** How far back a run of late classes is followed. */
const LOOK_BACK=62;
/** Every counted class from one day to another, judged, oldest first; of one teacher or of all. */
export async function judgedClasses(from:string,to:string,language:Language,teacher?:string,now=new Date(),session?:ClientSession):Promise<ClassView[]>{
  const [settings,rows]=await Promise.all([paySettings(),TeacherClass.find({...(teacher?{teacher}:{}),status:'valid',day:{$gte:shiftDate(from,-LOOK_BACK),$lte:to}})
    .sort({day:1,start:1}).session(session||null).lean<ITeacherClass[]>()]);
  const byTeacher=new Map<string,ITeacherClass[]>();
  for(const row of rows){const id=String(row.teacher);byTeacher.set(id,[...byTeacher.get(id)||[],row])}
  return [...byTeacher.values()].flatMap(list=>{
    const facts=list.map(factsOf),streaks=lateStreaks(facts,settings);
    return list.map((row,at)=>viewOf(row,judge(facts[at],settings,now,streaks[at]),facts[at],language)).filter(row=>row.day>=from);
  }).sort((a,b)=>a.day.localeCompare(b.day)||a.start.localeCompare(b.start));
}

export interface BoardRow{planned:Planned|null;row:ClassView|null;teacher:string;teacherName:string;start:string;end:string}
/** One day at the office: what the routine planned beside what really happened. */
export async function dayBoard(day:string,language:Language,everyone=false,now=new Date()):Promise<BoardRow[]>{
  const [planned,rows,rated]=await Promise.all([plannedClasses(day,language),judgedClasses(day,day,language,undefined,now),TeacherRate.distinct('teacher')]);
  const mine=new Set(rated.map(String)),left=new Map(rows.map(row=>[`${row.teacher}~${row.start}`,row]));
  const board:BoardRow[]=[];
  for(const plan of planned){
    const key=`${plan.teacher}~${plan.start}`,row=left.get(key)||null;
    left.delete(key);
    // Somebody on a monthly salary has no rate and nothing to count.
    if(row||everyone||mine.has(plan.teacher))board.push({planned:plan,row,teacher:plan.teacher,teacherName:plan.teacherName,start:plan.start,end:row?row.end:plan.end});
  }
  for(const row of left.values())board.push({planned:null,row,teacher:row.teacher,teacherName:row.teacherName,start:row.start,end:row.end});
  return board.sort((a,b)=>a.start.localeCompare(b.start)||a.teacherName.localeCompare(b.teacherName));
}

export interface AccountRow{id:string;name:string;perClass:number|null;longClass:number|null;sum:PaySum;/** Unpaid classes before the dates shown, and the first of their days. */older:number;olderFrom:string;unsigned:number}
export async function accounts(from:string,to:string,language:Language,now=new Date()):Promise<AccountRow[]>{
  const [rows,rates,older,unsigned]=await Promise.all([judgedClasses(from,to,language,undefined,now),TeacherRate.find().lean(),
    TeacherClass.aggregate<{_id:mongoose.Types.ObjectId;n:number;day:string}>([{$match:{status:'valid',payment:null,absent:false,day:{$lt:from}}},{$group:{_id:'$teacher',n:{$sum:1},day:{$min:'$day'}}}]),
    TeacherPayment.aggregate<{_id:mongoose.Types.ObjectId;n:number}>([{$match:{status:'valid',signedHow:''}},{$group:{_id:'$teacher',n:{$sum:1}}}])]);
  const ids=new Set([...rows.map(row=>row.teacher),...[...older,...unsigned].map(row=>String(row._id)),...rates.map(row=>String(row.teacher))]);
  const people=await User.find({_id:{$in:[...ids]}}).select('name active').lean<{_id:unknown;name:string;active?:boolean}[]>(),names=new Map(people.map(row=>[String(row._id),row]));
  return [...ids].map(id=>{
    const mine=rows.filter(row=>row.teacher===id),rate=rates.find(row=>String(row.teacher)===id),before=older.find(row=>String(row._id)===id);
    return {id,name:names.get(id)?.name||mine[0]?.teacherName||'—',perClass:rate?.perClass??null,longClass:rate?.longClass??null,sum:paySum(mine),
      older:before?.n||0,olderFrom:before?.day||'',unsigned:unsigned.find(row=>String(row._id)===id)?.n||0,gone:names.get(id)?.active===false&&!mine.length&&!before};
  }).filter(row=>!row.gone||row.unsigned).map(({gone:_gone,...row})=>row).sort((a,b)=>a.name.localeCompare(b.name));
}
export interface PaymentView{id:string;teacher:string;teacherName:string;from:string;to:string;classes:number;amount:number;adjust:number;method:string;paidOn:string;note:string;signature:string;signedHow:string;signedAt:string;status:string;voidReason:string}
export async function paymentsOf(filter:{teacher?:string;unsigned?:boolean},limit=60):Promise<PaymentView[]>{
  await connectDB();
  const rows=await TeacherPayment.find({...(filter.teacher?{teacher:filter.teacher}:{}),...(filter.unsigned?{status:'valid',signedHow:''}:{})}).sort({createdAt:-1}).limit(limit).lean<ITeacherPayment[]>();
  return rows.map(row=>({id:String(row._id),teacher:String(row.teacher),teacherName:row.teacherName,from:row.from,to:row.to,classes:row.classes,amount:row.amount,adjust:row.adjust||0,method:row.method,paidOn:row.paidOn,note:row.note||'',
    signature:row.signature||'',signedHow:row.signedHow||'',signedAt:row.signedAt?.toISOString()||'',status:row.status,voidReason:row.voidReason||''}));
}
/** Classes taken out by mistake, so they can be put back. */
export async function voidedClasses(teacher:string,from:string,to:string):Promise<{id:string;day:string;start:string;reason:string}[]>{
  const rows=await TeacherClass.find({teacher,status:'void',day:{$gte:from,$lte:to}}).sort({day:1}).limit(60).select('day start voidReason').lean<ITeacherClass[]>();
  return rows.map(row=>({id:String(row._id),day:row.day,start:row.start,reason:row.voidReason}));
}
/** For "Do next": classes that wait for a decision, and payments without a signature, up to yesterday. */
export async function teacherPayWaiting(now=new Date()):Promise<{count:number;href:string}>{
  const today=dhakaDay(now),yesterday=shiftDate(today,-1),since=shiftDate(today,-31);
  const [rows,unsigned]=await Promise.all([judgedClasses(since,yesterday,'bn',undefined,now),TeacherPayment.countDocuments({status:'valid',signedHow:''})]);
  return {count:rows.filter(row=>row.judged.pay===null).length+unsigned,href:`/admin/teacher-pay?tab=accounts&from=${since}&to=${today}`};
}
