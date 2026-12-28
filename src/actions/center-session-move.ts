'use server';
import bn from '@/messages/bn.json';
import mongoose,{type ClientSession} from 'mongoose';
import {revalidatePath} from 'next/cache';
import {getFeaturePermission} from '@/lib/admin/guard';
import {acquireCenterLocks,studentLock} from '@/lib/center/import-locks';
import {dhakaCalendar} from '@/lib/center/month-status';
import {monthIndexOf,monthWordOf,readMonthWord,type FeeStepRow,type ClassStepRow} from '@/lib/center/student-changes';
import {sessionRows,promotedHistories,sessionFingerprint,type SessionStudent,type SessionPayment,type SessionRow} from '@/lib/center/session-move-rules';
import {forgetExamRosters,rememberExamRosters} from '@/lib/exams/exam-roster';
import {shiftInClass} from '@/lib/classes/class-shared';
import {sessionUndoMs} from '@/lib/classes/new-year-rules';
import {CenterActivityLog,CenterClassGroup,CenterPayment,CenterStudent,CenterExamResult,CenterFeeWaiver} from '@/models/CenterRecords';
import {CenterAttendance} from '@/models/CenterAttendance';
import {CenterProgress,CenterProgressObservation,CenterProgressMeeting} from '@/models/CenterProgress';
import {CenterHomework} from '@/models/CenterHomework';
import {CenterSessionMove} from '@/models/CenterSessionMove';

export type SessionReply={status:'ok'|'invalid'|'blocked'|'stale'|'error'|'expired'|'review';
  rows?:SessionRow[];token?:string;batchId?:string;problem?:string};
type Group={_id:mongoose.Types.ObjectId;name:{bn:string;en?:string};academicYear:number;active:boolean;
  monthlyFee?:number;feeFree?:boolean;shifts?:string[];updatedAt:Date};
type Student={_id:mongoose.Types.ObjectId;studentId:string;name:{bn:string;en?:string};status:'active'|'on_hold';
  classGroup:mongoose.Types.ObjectId;startMonth:{year:number;month:number};revision?:number;updatedAt:Date;
  feeHistory:FeeStepRow[];classHistory:(Omit<ClassStepRow,'classGroup'>&{classGroup:mongoose.Types.ObjectId})[];examShift?:string};
const permission=async()=>{
 const [c,s,p]=await Promise.all([getFeaturePermission('classes','write'),getFeaturePermission('students','write'),getFeaturePermission('payments','write')]);
 if(!c||!s||!p)throw Error('UNAUTHORIZED');return c;
};
const check=(source:string,target:string,monthWord:string,reason:string)=>{
 const month=readMonthWord(monthWord),now=dhakaCalendar(new Date());
 return mongoose.isValidObjectId(source)&&mongoose.isValidObjectId(target)&&source!==target&&!!month&&
  monthIndexOf(month)>=monthIndexOf(now)&&reason.length>=3&&reason.length<=500;
};
const classKeys=(source:string,target:string)=>[`class:${source.toLowerCase()}`,`class:${target.toLowerCase()}`];
const refresh=(source:string,target:string)=>{for(const lang of ['bn','en']){
 revalidatePath(`/${lang}/admin/classes`);revalidatePath(`/${lang}/admin/students`);revalidatePath(`/${lang}/admin/students/dues`);
 revalidatePath(`/${lang}/admin/classes/${source}`);revalidatePath(`/${lang}/admin/classes/${target}`);
 revalidatePath(`/${lang}/admin/students/classes`);
}};
async function load(sourceId:string,targetId:string,month:{year:number;month:number},selected:string[]|null,locale:string,session?:ClientSession){
 const groups=await CenterClassGroup.find({_id:{$in:[sourceId,targetId]}}).select('name academicYear active monthlyFee feeFree shifts updatedAt')
   .session(session||null).lean<Group[]>();
 const source=groups.find(g=>String(g._id)===sourceId),target=groups.find(g=>String(g._id)===targetId);
 if(!source?.active||!target?.active||target.academicYear!==source.academicYear+1||month.year!==target.academicYear)
  throw Error('INVALID_TARGET');
 if(!target.feeFree&&!(Number(target.monthlyFee)>0))throw Error('UNPRICED');
 const found=await CenterStudent.find({classGroup:sourceId,status:{$in:['active','on_hold']}})
   .select('studentId name status classGroup startMonth revision updatedAt feeHistory classHistory examShift')
   .sort({_id:1}).limit(501).session(session||null).lean<Student[]>();
 if(!found.length||found.length>500)throw Error('ROLL_SIZE');
 const students:SessionStudent[]=found.map(s=>({id:String(s._id),studentId:s.studentId,
  name:(locale==='en'?s.name.en:s.name.bn)||s.name.bn,status:s.status,startMonth:s.startMonth,
  revision:s.revision??0,updatedAt:s.updatedAt,feeHistory:s.feeHistory.map(f=>({...f,changedBy:f.changedBy?String(f.changedBy):undefined})),
  classHistory:s.classHistory.map(c=>({...c,classGroup:String(c.classGroup),changedBy:c.changedBy?String(c.changedBy):undefined}))}));
 const ids=selected===null?students.map(s=>s.id):selected;
 if(!ids.length||new Set(ids).size!==ids.length||ids.some(id=>!students.some(s=>s.id===id)))throw Error('INVALID_SELECTION');
 const paid=await CenterPayment.find({student:{$in:ids.map(id=>new mongoose.Types.ObjectId(id))},status:'valid',type:'monthly',
  $or:[{academicYear:{$gt:month.year}},{academicYear:month.year,month:{$gte:month.month}}]})
  .select('student academicYear month').session(session||null).lean<{student:mongoose.Types.ObjectId;academicYear:number;month:number}[]>();
 const payments:SessionPayment[]=paid.map(p=>({student:String(p.student),year:p.academicYear,month:p.month}));
 const classes={source:{id:sourceId,updatedAt:source.updatedAt,active:source.active,year:source.academicYear},
  target:{id:targetId,updatedAt:target.updatedAt,active:target.active,year:target.academicYear,fee:target.monthlyFee||0,free:!!target.feeFree}};
 const rows=sessionRows(students,ids,payments,month,target.feeFree?0:Number(target.monthlyFee));
 return {source,target,found,students,ids,rows,token:sessionFingerprint(classes,students,ids,payments,month)};
}
const selectedOf=(form:FormData)=>{
 if(form.get('defaultAll')==='1')return null;
 try{const ids=JSON.parse(String(form.get('selected')||''));return Array.isArray(ids)&&ids.length<=500&&ids.every(x=>typeof x==='string'&&mongoose.isValidObjectId(x))?ids as string[]:undefined}catch{return undefined}
};
export async function previewSessionMove(form:FormData):Promise<SessionReply>{
 await permission();const source=String(form.get('source')||''),target=String(form.get('target')||'');
 const word=String(form.get('month')||''),reason=String(form.get('reason')||'').trim(),month=readMonthWord(word),selected=selectedOf(form);
 if(!check(source,target,word,reason)||!month||selected===undefined)return {status:'invalid'};
 try{const plan=await load(source,target,month,selected,String(form.get('locale')||'bn'));
  return {status:plan.rows.some(r=>r.selected&&(r.paidMonth||r.futureClassPlan))?'blocked':'ok',rows:plan.rows,token:plan.token};
 }catch(error){return {status:(error as Error).message==='INVALID_TARGET'||(error as Error).message==='UNPRICED'||(error as Error).message==='INVALID_SELECTION'?'invalid':'error'}}
}
export async function saveSessionMove(form:FormData):Promise<SessionReply>{
 const actor=await permission(),source=String(form.get('source')||''),target=String(form.get('target')||'');
 const word=String(form.get('month')||''),reason=String(form.get('reason')||'').trim(),month=readMonthWord(word),selected=selectedOf(form),token=String(form.get('token')||'');
 if(!check(source,target,word,reason)||!month||!selected?.length||!/^[a-f0-9]{64}$/.test(token))return {status:'invalid'};
 const session=await mongoose.startSession();let batchId='';
 try{await session.withTransaction(async()=>{
  await acquireCenterLocks(classKeys(source,target),session);
  await acquireCenterLocks(selected.map(studentLock),session);
  const plan=await load(source,target,month,selected,String(form.get('locale')||'bn'),session);
  if(plan.rows.some(r=>r.selected&&(r.paidMonth||r.futureClassPlan)))throw Error('BLOCKED');
  if(plan.token!==token||monthIndexOf(month)<monthIndexOf(dhakaCalendar(new Date())))throw Error('STALE');
  const now=new Date(),beforeRows:{student:mongoose.Types.ObjectId;beforeFeeHistory:FeeStepRow[];
    beforeClassHistory:ClassStepRow[];beforeExamShift:string;savedRevision:number;savedUpdatedAt:Date}[]=[];
  for(const row of plan.rows.filter(r=>r.selected)){
   const before=plan.found.find(s=>String(s._id)===row.id)!,plain=plan.students.find(s=>s.id===row.id)!;
   const student=await CenterStudent.findOne({_id:before._id,classGroup:source,status:before.status,revision:before.revision}).session(session);
   if(!student)throw Error('STALE');
   const histories=promotedHistories(plain,row.from,source,plan.source.name,target,plan.target.name,plan.target.feeFree?0:Number(plan.target.monthlyFee),reason,actor.id,now);
   student.classGroup=new mongoose.Types.ObjectId(target);student.examShift=shiftInClass(student.examShift,plan.target);
   student.set('feeHistory',histories.feeHistory);student.set('classHistory',histories.classHistory);
   student.revision+=1;await student.save({session});
   beforeRows.push({student:student._id,beforeFeeHistory:plain.feeHistory,beforeClassHistory:plain.classHistory,
    beforeExamShift:before.examShift||'',savedRevision:student.revision,savedUpdatedAt:student.updatedAt});
   await CenterActivityLog.create([{actor:actor.id,action:'student.session.move',target:student._id,
    before:{classGroup:source,fee:row.before},after:{classGroup:target,fee:row.after,month:monthWordOf(row.from),reason}}],{session});
  }
  await rememberExamRosters(plan.source._id,beforeRows.map(row=>({student:row.student,examShift:row.beforeExamShift})),session);
  const remaining=await CenterStudent.countDocuments({classGroup:source,status:{$in:['active','on_hold']}}).session(session);
  const archived=remaining===0;
  if(archived){const updated=await CenterClassGroup.updateOne({_id:source,active:true,updatedAt:plan.source.updatedAt},{$set:{active:false}},{session});
   if(updated.matchedCount!==1)throw Error('STALE')}
  const sourceNow=await CenterClassGroup.findById(source).select('updatedAt').session(session).lean<{updatedAt:Date}|null>();
  if(!sourceNow)throw Error('STALE');
  const [batch]=await CenterSessionMove.create([{source,target,month:word,reason,actor:actor.id,
   archivedSource:archived,sourceUpdatedAt:sourceNow.updatedAt,targetUpdatedAt:plan.target.updatedAt,rows:beforeRows}],{session});
  batchId=String(batch._id);
  await CenterActivityLog.create([{actor:actor.id,action:'class.session.move',target:plan.source._id,
   after:{batch:batch._id,target,month:word,reason,students:beforeRows.length,archived}}],{session});
 });refresh(source,target);return {status:'ok',batchId}
 }catch(error){if(process.env.CENTER_DATA_MODE==='test')console.error('Session move:',error);
  const code=(error as Error).message;return {status:code==='BLOCKED'?'blocked':code==='STALE'?'stale':code==='INVALID_SELECTION'||code==='INVALID_TARGET'||code==='UNPRICED'?'invalid':'error'};
 }finally{await session.endSession()}
}

/** Undo is all-or-nothing. A new receipt, attendance, mark, progress or student edit is a review stop. */
export async function undoSessionMove(batchId:string):Promise<SessionReply>{
 const actor=await permission();if(!mongoose.isValidObjectId(batchId))return {status:'invalid'};
 const session=await mongoose.startSession();let source='',target='';
 try{await session.withTransaction(async()=>{
  const batch=await CenterSessionMove.findById(batchId).session(session);
  // Two halves of one class are one class: taking them apart would only bring the double back.
  if(!batch||batch.status!=='applied'||batch.reason===bn.classAdmin.twins.reason)throw Error('UNAVAILABLE');
  source=String(batch.source);target=String(batch.target);
  if(Date.now()-batch.createdAt.getTime()>=sessionUndoMs(batch.auto))throw Error('EXPIRED');
  const ids=batch.rows.map((r:{student:mongoose.Types.ObjectId})=>r.student);
  await acquireCenterLocks([...classKeys(source,target),...ids.map((id:mongoose.Types.ObjectId)=>studentLock(String(id)))],session);
  const [origin,destination]=await Promise.all([
   CenterClassGroup.findById(source).select('active updatedAt').session(session).lean<{active:boolean;updatedAt:Date}|null>(),
   CenterClassGroup.findById(target).select('active updatedAt').session(session).lean<{active:boolean;updatedAt:Date}|null>()]);
  // One class can leave in two New Year moves, and undoing the first opens it again for the second.
  if(!origin||!destination||(!batch.auto&&(origin.active===!!batch.archivedSource||origin.updatedAt.getTime()!==batch.sourceUpdatedAt.getTime()))
   ||destination.updatedAt.getTime()!==batch.targetUpdatedAt.getTime())throw Error('REVIEW');
  const studentIds=ids as mongoose.Types.ObjectId[],since={$gte:batch.createdAt};
  const touched=await Promise.all([
   CenterPayment.exists({student:{$in:studentIds},updatedAt:since}).session(session),
   CenterAttendance.exists({'marks.student':{$in:studentIds},updatedAt:since}).session(session),
   CenterExamResult.exists({student:{$in:studentIds},updatedAt:since}).session(session),
   CenterFeeWaiver.exists({student:{$in:studentIds},updatedAt:since}).session(session),
   CenterProgress.exists({student:{$in:studentIds},updatedAt:since}).session(session),
   CenterProgressObservation.exists({student:{$in:studentIds},updatedAt:since}).session(session),
   CenterProgressMeeting.exists({student:{$in:studentIds},updatedAt:since}).session(session),
   CenterHomework.exists({submitted:{$in:studentIds},updatedAt:since}).session(session),
   CenterActivityLog.exists({target:{$in:studentIds},createdAt:{$gt:batch.createdAt}}).session(session),
  ]);
  if(touched.some(Boolean))throw Error('REVIEW');
  for(const row of batch.rows){
   const student=await CenterStudent.findOne({_id:row.student,classGroup:target}).session(session);
   if(!student||student.revision!==row.savedRevision||student.updatedAt.getTime()!==row.savedUpdatedAt.getTime())throw Error('REVIEW');
   student.classGroup=new mongoose.Types.ObjectId(source);student.examShift=row.beforeExamShift;
   student.set('feeHistory',row.beforeFeeHistory);student.set('classHistory',row.beforeClassHistory);
   student.revision+=1;await student.save({session});
   await CenterActivityLog.create([{actor:actor.id,action:'student.session.undo',target:student._id,
    after:{batch:batch._id,source,target}}],{session});
  }
  await forgetExamRosters(batch.source,studentIds,session);
  if(batch.auto)await CenterClassGroup.updateOne({_id:source,active:false},{$set:{active:true}},{session});
  else if(batch.archivedSource){const restored=await CenterClassGroup.updateOne({_id:source,active:false,updatedAt:batch.sourceUpdatedAt},{$set:{active:true}},{session});
   if(restored.matchedCount!==1)throw Error('REVIEW')}
  batch.status='undone';batch.undoneAt=new Date();batch.undoneBy=new mongoose.Types.ObjectId(actor.id);
  await batch.save({session});
  await CenterActivityLog.create([{actor:actor.id,action:'class.session.undo',target:batch.source,after:{batch:batch._id,target,students:batch.rows.length}}],{session});
 });refresh(source,target);return {status:'ok'}
 }catch(error){if(process.env.CENTER_DATA_MODE==='test')console.error('Session undo:',error);
  const code=(error as Error).message;return {status:code==='EXPIRED'?'expired':code==='REVIEW'?'review':code==='UNAVAILABLE'?'stale':'error'};
 }finally{await session.endSession()}
}
