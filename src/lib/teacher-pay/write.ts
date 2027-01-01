import 'server-only';
import {createHash,randomBytes} from 'node:crypto';
import mongoose,{type ClientSession} from 'mongoose';
import type {z} from 'zod';
import {connectDB} from '@/lib/db';
import {dhakaDay} from '@/lib/admin/today';
import {acquireCenterLocks} from '@/lib/center/import-locks';
import {actorName} from '@/lib/routine/read';
import {CenterExpense} from '@/models/CenterExpense';
import {CenterActivityLog} from '@/models/CenterRecords';
import {TeacherClass,TeacherPaySettings,TeacherPayment,TeacherRate,type Change,type ITeacherClass,type ITeacherPayment,type Scan} from '@/models/TeacherPay';
import {User} from '@/models/User';
import type {classSchema,paySchema,rateSchema,settingsSchema} from '@/schemas/teacher-pay';
import {checkScan,networkOf,type Spot} from './place';
import {clockAt,judgedClasses,paySettings,plannedClasses} from './data';
import {instant,paySum} from './rules';

const OFFICE:Scan={via:'office',ok:true,wifi:null,metres:null};
const log=(actor:string,action:string,target:unknown,before:object|undefined,after:object|undefined,session?:ClientSession)=>
  CenterActivityLog.create([{actor,action:`teacher-pay.${action}`,target,before,after}],{session});
const twin=(error:unknown)=>(error as {code?:number}).code===11000;
const isId=(value:string)=>mongoose.isValidObjectId(value)&&/^[a-f\d]{24}$/i.test(value);
/** All or nothing, and one at a time for one teacher: two desks never pay or edit the same classes together. */
async function forTeacher<T>(teacher:string,work:(session:ClientSession)=>Promise<T>):Promise<T>{
  const session=await mongoose.startSession();
  try{return await session.withTransaction(async()=>{await acquireCenterLocks([`teacher-pay:${teacher}`],session);return work(session)})}
  finally{await session.endSession()}
}
const rateOf=async(teacher:string,session?:ClientSession)=>{
  const row=await TeacherRate.findOne({teacher}).session(session||null).lean();
  return {rate:row?.perClass??null,longRate:row?.longClass??null};
};
/** The class of the routine as both languages write it. */
async function namesFor(teacher:string,day:string,start:string){
  const [bn,en]=await Promise.all((['bn','en'] as const).map(async language=>(await plannedClasses(day,language)).find(row=>row.teacher===teacher&&row.start===start)));
  return bn?{end:bn.end,className:{bn:bn.className,en:en?.className||''},subject:{bn:bn.subject,en:en?.subject||''}}:null;
}

/* ── the teacher's own phone ── */

export type TapResult='ok'|'check'|'already'|'early'|'over'|'none'|'office';
/** A tap after scanning. What does not match is still written down, and waits for the office instead of counting. */
export async function tapClass(input:{teacher:string;via:'wall'|'screen';act:'start'|'end'|'extra';/** The planned time, or the id of the running class. */key:string;ip:string;spot:Spot|null},now=new Date()):Promise<TapResult>{
  const settings=await paySettings(),day=dhakaDay(now),scan=checkScan(settings,input.via,input.ip,input.spot,now),answer=scan.ok?'ok':'check';
  const planned=input.act==='start'?await namesFor(input.teacher,day,input.key):null;
  if(input.act==='start'){
    if(!planned)return 'none';
    if(now.getTime()<instant(day,input.key).getTime()-settings.earlyMinutes*60000)return 'early';
    if(now>=instant(day,planned.end))return 'over';
  }
  try{
    return await forTeacher(input.teacher,async session=>{
      if(input.act==='end'){
        const row=isId(input.key)?await TeacherClass.findOne({_id:input.key,teacher:input.teacher,day,status:'valid'}).session(session):null;
        if(!row?.startedAt)return 'none';
        if(row.payment||row.absent)return 'office';
        if(row.endedAt&&row.endScan?.ok!==false)return 'already';
        // A try that did not match is replaced by the real one, and stays in the history.
        if(row.endedAt)row.changes.push({at:now,byName:row.teacherName,field:'endedAt',from:clockAt(row.endedAt),to:clockAt(now)});
        row.endedAt=now;row.endScan=scan;
        await row.save({session});
        return answer;
      }
      const start=input.act==='extra'?clockAt(now):input.key;
      const row=await TeacherClass.findOne({teacher:input.teacher,day,start,status:'valid'}).session(session);
      if(row){
        if(row.payment||row.absent)return 'office';
        if(row.endedAt||row.startedAt&&row.startScan?.ok!==false)return 'already';
        // The first try may have been made at home, so the time that counts is the one that matched.
        if(row.startedAt)row.changes.push({at:now,byName:row.teacherName,field:'startedAt',from:clockAt(row.startedAt),to:clockAt(now)});
        row.startedAt=now;row.startScan=scan;
        await row.save({session});
        return answer;
      }
      await TeacherClass.create([{teacher:input.teacher,teacherName:await actorName(input.teacher),day,start,end:planned?.end||'',className:planned?.className,subject:planned?.subject,
        extra:input.act==='extra',startedAt:now,startScan:scan,...await rateOf(input.teacher,session)}],{session});
      return answer;
    });
  }catch(error){if(twin(error))return 'already';throw error}
}

/* ── the office ── */

export type SaveResult='ok'|'paid'|'clash'|'gone';
type ClassInput=z.infer<typeof classSchema>;
const shown=(value:unknown)=>value===null||value===undefined?'':String(value);
/** Write or correct one class. Every time, the taka and "did not come" can change until it is paid. */
export async function saveClass(input:ClassInput,actor:string,now=new Date()):Promise<SaveResult>{
  await connectDB();
  const byName=await actorName(actor),planned=input.id||input.extra?null:await namesFor(input.teacher,input.day,input.planned||input.start);
  const at=(clock:string)=>clock?instant(input.day,clock):null;
  try{
    return await forTeacher(input.teacher,async session=>{
      const old=await TeacherClass.findOne(input.id?{_id:input.id,teacher:input.teacher,status:'valid'}:{teacher:input.teacher,day:input.day,start:input.planned||input.start,status:'valid'}).session(session);
      if(input.id&&!old)return 'gone';
      if(old?.payment)return 'paid';
      const row=old||new TeacherClass({teacher:input.teacher,teacherName:await actorName(input.teacher),day:input.day,start:input.start,end:input.end||planned?.end||'',
        className:planned?.className||{bn:input.label,en:''},subject:planned?.subject,extra:!planned,...await rateOf(input.teacher,session)});
      const changes:Change[]=[],note=(field:Change['field'],from:unknown,to:unknown)=>{if(shown(from)!==shown(to))changes.push({at:now,byName,field,from:shown(from),to:shown(to)})};
      const before={start:row.start,end:row.end,startedAt:row.startedAt?clockAt(row.startedAt):'',endedAt:row.endedAt?clockAt(row.endedAt):'',absent:row.absent,pay:row.pay,note:row.note};
      const after={start:input.start,end:input.end||(old?'':row.end),startedAt:input.absent?'':input.startedAt,endedAt:input.absent?'':input.endedAt,absent:input.absent,pay:input.pay,note:input.note};
      for(const field of ['start','end','startedAt','endedAt','pay','note'] as const)note(field,old||field==='startedAt'||field==='endedAt'||field==='pay'?before[field]:after[field],after[field]);
      note('absent',before.absent?'1':'',after.absent?'1':'');
      Object.assign(row,{start:after.start,end:after.end,absent:after.absent,pay:after.pay,note:after.note});
      // A time the office did not touch keeps its seconds and how it was scanned.
      if(before.startedAt!==after.startedAt)Object.assign(row,{startedAt:at(after.startedAt),startScan:after.startedAt?OFFICE:null});
      if(before.endedAt!==after.endedAt)Object.assign(row,{endedAt:at(after.endedAt),endScan:after.endedAt?OFFICE:null});
      if(old&&row.extra&&input.label)row.className={bn:input.label,en:''};
      row.changes.push(...changes);
      await row.save({session});
      if(changes.length||!old)await log(actor,old?'class.edit':'class.add',row._id,old?before:undefined,{...after,day:row.day,teacher:row.teacherName},session);
      return 'ok';
    });
  }catch(error){if(twin(error))return 'clash';throw error}
}
/** One tap at the office: it began now, it ended now, or nobody came. */
export async function markClass(input:{teacher:string;day:string;planned:string;id:string;act:'start'|'end'|'absent'},actor:string,now=new Date()):Promise<SaveResult>{
  await connectDB();
  const row=input.id&&isId(input.id)?await TeacherClass.findOne({_id:input.id,status:'valid'}).lean<ITeacherClass|null>():null;
  if(input.id&&!row||input.act==='end'&&!row?.startedAt||input.act!=='absent'&&input.day!==dhakaDay(now))return 'gone';
  const plan=row?null:(await plannedClasses(input.day,'bn')).find(each=>each.teacher===input.teacher&&each.start===input.planned);
  if(!row&&!plan)return 'gone';
  const began=row?.startedAt?clockAt(row.startedAt):'',clock=clockAt(now);
  // Pressed twice, or within the minute it began: nothing to change.
  if(input.act==='start'&&began||input.act==='end'&&(row?.endedAt||clock<=began))return 'ok';
  return saveClass({id:input.id,teacher:input.teacher,day:input.day,planned:row?.start||input.planned,start:row?.start||input.planned,end:row?.end||plan?.end||'',
    startedAt:input.act==='start'?clock:began,endedAt:input.act==='end'?clock:'',absent:input.act==='absent',extra:!!row?.extra,label:'',pay:input.act==='absent'?null:row?.pay??null,note:row?.note||''},actor,now);
}
/** An admin's answer for a class that waits: all of it, half, nothing, or back to the rules. */
export async function decideClass(id:string,part:'full'|'half'|'none'|'rules',actor:string,now=new Date()):Promise<SaveResult|'noRate'>{
  const found=await TeacherClass.findOne({_id:id,status:'valid'}).lean<ITeacherClass|null>();
  if(!found)return 'gone';
  return forTeacher(String(found.teacher),async session=>{
    const view=(await judgedClasses(found.day,found.day,'bn',String(found.teacher),now,session)).find(row=>row.id===id),row=await TeacherClass.findOne({_id:id,status:'valid'}).session(session);
    if(!view||!row)return 'gone';
    if(row.payment)return 'paid';
    if(view.judged.full===null&&(part==='full'||part==='half'))return 'noRate';
    const pay=part==='rules'?null:part==='none'?0:part==='half'?Math.round(view.judged.full!/2):view.judged.full;
    if(pay===(row.pay??null))return 'ok';
    row.changes.push({at:now,byName:await actorName(actor),field:'pay',from:shown(row.pay),to:shown(pay)});
    await log(actor,'class.decide',row._id,{pay:row.pay??null},{pay,day:row.day,teacher:row.teacherName},session);
    row.pay=pay;
    await row.save({session});
    return 'ok';
  });
}
export async function voidClass(id:string,reason:string,actor:string,now=new Date()):Promise<SaveResult>{
  const row=await TeacherClass.findOneAndUpdate({_id:id,status:'valid',payment:null},{$set:{status:'void',voidReason:reason,voidedBy:actor,voidedAt:now}}).lean<ITeacherClass|null>();
  if(!row)return await TeacherClass.exists({_id:id,status:'valid'})?'paid':'gone';
  await log(actor,'class.void',row._id,{day:row.day,start:row.start,teacher:row.teacherName},{reason});
  return 'ok';
}
export async function restoreClass(id:string,actor:string):Promise<SaveResult>{
  try{
    const row=await TeacherClass.findOneAndUpdate({_id:id,status:'void'},{$set:{status:'valid',voidReason:'',voidedBy:null,voidedAt:null}}).lean<ITeacherClass|null>();
    if(!row)return 'gone';
    await log(actor,'class.restore',row._id,undefined,{day:row.day,start:row.start,teacher:row.teacherName});
    return 'ok';
  }catch(error){if(twin(error))return 'clash';throw error}
}
/** A new rate counts from the next class. Classes already taught and not yet paid change only when asked. */
export async function setRate(input:z.infer<typeof rateSchema>,actor:string,now=new Date()):Promise<'ok'|'gone'>{
  await connectDB();
  if(!await User.exists({_id:input.teacher,role:'teacher'}))return 'gone';
  const byName=await actorName(actor);
  return forTeacher(input.teacher,async session=>{
    const row=await TeacherRate.findOne({teacher:input.teacher}).session(session)||new TeacherRate({teacher:input.teacher,perClass:input.perClass});
    const before={perClass:row.isNew?null:row.perClass,longClass:row.isNew?null:row.longClass},after={perClass:input.perClass,longClass:input.longClass};
    for(const field of ['perClass','longClass'] as const)if(before[field]!==after[field])row.changes.push({at:now,byName,field,from:shown(before[field]),to:shown(after[field])});
    Object.assign(row,after);
    await row.save({session});
    // A class taught before its teacher had a rate has none of its own, and can only mean this one.
    await TeacherClass.updateMany({teacher:input.teacher,status:'valid',payment:null,...(input.unpaid?{}:{rate:null})},{$set:{rate:input.perClass,longRate:input.longClass}},{session});
    await log(actor,'rate',row.teacher,before,{...after,unpaid:input.unpaid},session);
    return 'ok' as const;
  });
}

/* ── money ── */

export type PayResult={status:'ok';id:string}|{status:'changed'|'nothing'|'future'|'gone'};
/** Pay every ready class of the dates. Classes that wait for an answer stay unpaid. The sum is worked out again here. */
export async function payTeacher(input:z.infer<typeof paySchema>,actor:string,now=new Date()):Promise<PayResult>{
  await connectDB();
  if(input.paidOn>dhakaDay(now))return {status:'future'};
  return forTeacher(input.teacher,async session=>{
    const rows=(await judgedClasses(input.from,input.to,'bn',input.teacher,now,session)).filter(row=>!row.payment),sum=paySum(rows);
    if(sum.amount!==input.expected)return {status:'changed'};
    const ready=rows.filter(row=>row.judged.pay!==null),amount=sum.amount+input.adjust,classes=ready.filter(row=>!row.absent).length;
    if(amount<1||!classes)return {status:'nothing'};
    const teacherName=await actorName(input.teacher),id=new mongoose.Types.ObjectId();
    const [expense]=await CenterExpense.create([{paidOn:input.paidOn,category:'salary',amount,payee:teacherName,note:[`${classes} × ${input.from} → ${input.to}`,input.note].filter(Boolean).join(' · '),recordedBy:actor,teacherPayment:id}],{session});
    await TeacherPayment.create([{_id:id,teacher:input.teacher,teacherName,from:input.from,to:input.to,classes,amount,adjust:input.adjust,method:input.method,paidOn:input.paidOn,note:input.note,expense:expense._id,recordedBy:actor}],{session});
    const wrote=await TeacherClass.bulkWrite(ready.map(row=>({updateOne:{filter:{_id:row.id,payment:null,status:'valid'},update:{$set:{payment:id,paid:row.judged.pay!}}}})),{session});
    if(wrote.modifiedCount!==ready.length)throw Error('TEACHER_PAY_RACE');
    await CenterActivityLog.create([{actor,action:'expense.add',target:expense._id,after:{paidOn:input.paidOn,category:'salary',amount,payee:teacherName,teacherPayment:String(id)}}],{session});
    await log(actor,'pay',id,undefined,{teacher:teacherName,from:input.from,to:input.to,classes,amount,adjust:input.adjust,method:input.method},session);
    return {status:'ok',id:String(id)};
  });
}
/** A wrong payment is cancelled with its reason: its expense too, and its classes can be edited and paid again. */
export async function cancelPayment(id:string,reason:string,actor:string,now=new Date()):Promise<'ok'|'gone'>{
  await connectDB();
  const found=await TeacherPayment.findOne({_id:id,status:'valid'}).lean<ITeacherPayment|null>();
  if(!found)return 'gone';
  return forTeacher(String(found.teacher),async session=>{
    const gone={$set:{status:'void',voidReason:reason,voidedBy:actor,voidedAt:now}};
    const row=await TeacherPayment.findOneAndUpdate({_id:id,status:'valid'},gone,{session}).lean<ITeacherPayment|null>();
    if(!row)return 'gone';
    await CenterExpense.updateOne({_id:row.expense,status:'valid'},gone,{session});
    await TeacherClass.updateMany({payment:row._id},{$set:{payment:null,paid:null}},{session});
    await CenterActivityLog.create([{actor,action:'expense.void',target:row.expense,before:{amount:row.amount,category:'salary',paidOn:row.paidOn,status:'valid'},after:{status:'void',reason}}],{session});
    await log(actor,'cancel',row._id,{amount:row.amount,teacher:row.teacherName},{reason},session);
    return 'ok';
  });
}
/** The teacher's "I got it": drawn on the office's screen, drawn in their own portal, or on paper. Signed once. */
export async function signPayment(input:{id:string;how:'screen'|'login'|'paper';signature:string;/** Only their own, when a teacher signs. */teacher?:string},actor:string,now=new Date()):Promise<'ok'|'gone'>{
  await connectDB();
  const row=await TeacherPayment.findOneAndUpdate({_id:input.id,status:'valid',signedHow:'',...(input.teacher?{teacher:input.teacher}:{})},{$set:{signature:input.signature,signedHow:input.how,signedAt:now}}).lean<ITeacherPayment|null>();
  if(!row)return 'gone';
  await log(actor,'sign',row._id,undefined,{how:input.how,teacher:row.teacherName,amount:row.amount});
  return 'ok';
}
/** A wrong drawing is taken off, and the payment waits for a signature again. */
export async function unsignPayment(id:string,actor:string):Promise<'ok'|'gone'>{
  const row=await TeacherPayment.findOneAndUpdate({_id:id,status:'valid',signedHow:{$ne:''}},{$set:{signature:'',signedHow:'',signedAt:null}}).lean<ITeacherPayment|null>();
  if(!row)return 'gone';
  await log(actor,'unsign',row._id,{how:row.signedHow,teacher:row.teacherName},undefined);
  return 'ok';
}

/* ── settings ── */

const change=async(set:object,actor:string,action:string)=>{
  await connectDB();
  await TeacherPaySettings.updateOne({key:'main'},set,{upsert:true,runValidators:true,setDefaultsOnInsert:true});
  await log(actor,`settings.${action}`,undefined,undefined,(set as {$set?:object}).$set);
};
export const saveSettings=(input:z.infer<typeof settingsSchema>,actor:string)=>change({$set:input},actor,'rules');
export const setPlace=(spot:Spot|null,actor:string)=>change({$set:{place:spot&&{lat:spot.lat,lng:spot.lng}}},actor,'place');
/** A new code for the wall. The sheet printed before it stops working. */
export const newWallCode=(actor:string)=>change({$set:{wallCode:randomBytes(6).toString('hex')}},actor,'code');
const hashOf=(secret:string)=>createHash('sha256').update(secret).digest('hex');
/** This computer stays at the centre, so its internet is the centre's. Returns the secret its cookie keeps. */
export async function addDevice(ip:string,actor:string,now=new Date()):Promise<string|null>{
  if(!networkOf(ip))return null;
  const secret=randomBytes(24).toString('hex');
  await change({$push:{devices:{$each:[{hash:hashOf(secret),ip,byName:await actorName(actor),seenAt:now}],$slice:-5}}},actor,'device');
  return secret;
}
export const dropDevice=(hash:string,actor:string)=>change({$pull:{devices:{hash}}},actor,'device-off');
/** The internet company changed the centre's address: the centre's own computer says the new one, every few minutes, by itself. */
export async function learnNetwork(secret:string|undefined,ip:string,now=new Date()):Promise<void>{
  if(!secret||!networkOf(ip))return;
  await connectDB();
  await TeacherPaySettings.updateOne({key:'main',devices:{$elemMatch:{hash:hashOf(secret),$or:[{ip:{$ne:ip}},{seenAt:{$lt:new Date(now.getTime()-180000)}}]}}},{$set:{'devices.$.ip':ip,'devices.$.seenAt':now}});
}
export const deviceHash=(secret:string|undefined)=>secret?hashOf(secret):'';
