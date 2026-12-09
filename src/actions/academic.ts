'use server';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import {revalidatePath} from 'next/cache';
import {requireAdmin} from '@/lib/admin/guard';
import {requirePortalUser} from '@/lib/portal-guard';
import {lockTeacherAccount} from '@/lib/academic-locks';
import {createPortalAccountRecord} from '@/lib/academic/portal-account-create';
import {audit} from '@/lib/admin/helpers';
import {User} from '@/models/User';
import {Student,Batch,Exam,Attendance,Result} from '@/models/Academic';
import {createBatchSchema,editBatchSchema,removeEnrollmentSchema,enrollSchema,examSchema,publishSchema,attendanceEntrySchema,markEntrySchema,portalAccountSchema} from '@/schemas/academic';
import {toggleSchema} from '@/schemas/admin';
import type {ActionState} from './admin';
const data=(f:FormData)=>Object.fromEntries(f.entries());
function refresh(batchId?:string){for(const l of ['bn','en']){for(const p of ['/admin/academics','/admin/batches','/admin/accounts','/admin/classes','/dashboard','/teacher','/parent'])revalidatePath(`/${l}${p}`);if(batchId)revalidatePath(`/${l}/admin/batches/${batchId}`)}}
export async function createBatch(_:ActionState,form:FormData):Promise<ActionState>{try{const admin=await requireAdmin();const v=createBatchSchema.safeParse(data(form));if(!v.success)return {status:'error'};if(!await User.exists({_id:v.data.teacher,role:'teacher',active:true}))return {status:'error'};const batch=await Batch.create(v.data);await audit(admin.id,'batch.create',String(batch._id));refresh();return {status:'ok'};}catch{return {status:'error'};}}
/** Grade is immutable; a new batch is required for promotion. */
export async function editBatch(_:ActionState,form:FormData):Promise<ActionState>{try{const admin=await requireAdmin();const v=editBatchSchema.safeParse(data(form));if(!v.success||!await User.exists({_id:v.data.teacher,role:'teacher',active:true}))return {status:'error'};const {id,...values}=v.data;const result=await Batch.updateOne({_id:id},{$set:values,$inc:{revision:1}},{runValidators:true});if(!result.matchedCount)return {status:'error'};await audit(admin.id,'batch.update',id);refresh(id);return {status:'ok'};}catch{return {status:'error'};}}
/** Archived batches are retained so existing enrollment, attendance and result history is not deleted. */
export async function setBatchActive(_:ActionState,form:FormData):Promise<ActionState>{try{const admin=await requireAdmin();const v=toggleSchema.safeParse(data(form));if(!v.success)return {status:'error'};const enabled=v.data.enabled==='true';const batch=await Batch.findOne({_id:v.data.id,active:!enabled}).lean();if(!batch)return {status:'error'};if(enabled&&!await User.exists({_id:batch.teacher,role:'teacher',active:true}))return {status:'error'};const result=await Batch.updateOne({_id:batch._id,active:!enabled,teacher:batch.teacher},{$set:{active:enabled},$inc:{revision:1}});if(!result.matchedCount)return {status:'error'};await audit(admin.id,enabled?'batch.activate':'batch.archive',v.data.id);refresh(v.data.id);return {status:'ok'};}catch{return {status:'error'};}}
export async function removeEnrollment(_:ActionState,form:FormData):Promise<ActionState>{try{const admin=await requireAdmin();const v=removeEnrollmentSchema.safeParse(data(form));if(!v.success)return {status:'error'};const result=await Student.updateOne({_id:v.data.student,batches:v.data.batch},{$pull:{batches:v.data.batch},$inc:{revision:1}});if(!result.matchedCount)return {status:'error'};await audit(admin.id,'student.unenroll',v.data.student);refresh(v.data.batch);return {status:'ok'};}catch{return {status:'error'};}}
/** The batch write serializes enrollment with archiving; the student write serializes with teacher writes/removal. */
export async function enrollStudent(_:ActionState,form:FormData):Promise<ActionState>{try{const admin=await requireAdmin();const v=enrollSchema.safeParse(data(form));if(!v.success)return {status:'error'};await Student.init();let id='';const session=await mongoose.startSession();try{await session.withTransaction(async()=>{if(!await User.exists({_id:v.data.user,role:'student',active:true}).session(session))throw new Error('INVALID_STUDENT');if(v.data.parent&&!await User.exists({_id:v.data.parent,role:'parent',active:true}).session(session))throw new Error('INVALID_PARENT');const batch=await Batch.updateOne({_id:v.data.batch,grade:v.data.grade,active:true},{$inc:{revision:1}},{session});if(!batch.matchedCount)throw new Error('INVALID_BATCH');const student=await Student.findOneAndUpdate({user:v.data.user,grade:v.data.grade},{$set:{grade:v.data.grade,school:v.data.school,...(v.data.parent?{parent:v.data.parent}:{})},...(v.data.parent?{}:{$unset:{parent:1}}),$addToSet:{batches:v.data.batch},$inc:{revision:1}},{upsert:true,new:true,runValidators:true,session});id=String(student._id);});}finally{await session.endSession()}await audit(admin.id,'student.enroll',id);refresh(v.data.batch);return {status:'ok'};}catch{return {status:'error'};}}
export async function createExam(_:ActionState,form:FormData):Promise<ActionState>{try{const admin=await requireAdmin();const v=examSchema.safeParse(data(form));if(!v.success)return {status:'error'};let id='';const session=await mongoose.startSession();try{await session.withTransaction(async()=>{const batch=await Batch.updateOne({_id:v.data.batch,active:true},{$inc:{revision:1}},{session});if(!batch.matchedCount)throw new Error('INVALID_BATCH');const [exam]=await Exam.create([v.data],{session});id=String(exam._id)});}finally{await session.endSession()}await audit(admin.id,'exam.create',id);refresh(v.data.batch);return {status:'ok'};}catch{return {status:'error'};}}
export async function publishExam(_:ActionState,form:FormData):Promise<ActionState>{try{const admin=await requireAdmin();const v=publishSchema.safeParse(data(form));if(!v.success)return {status:'error'};const result=await Exam.updateOne({_id:v.data.id},{$set:{published:v.data.published==='true'}});if(!result.matchedCount)return {status:'error'};await audit(admin.id,'exam.publish',v.data.id);refresh();return {status:'ok'};}catch{return {status:'error'};}}
/** Batch/student write locks serialize permissions against assignment, archival and unenrollment. */
export async function saveAttendance(_:ActionState,form:FormData):Promise<ActionState>{try{const user=await requirePortalUser('teacher');const v=attendanceEntrySchema.safeParse(data(form));if(!v.success)return {status:'error'};await Attendance.init();const session=await mongoose.startSession();try{await session.withTransaction(async()=>{await lockTeacherAccount(user,session);const batch=await Batch.updateOne({_id:v.data.batch,teacher:user.id,active:true},{$inc:{revision:1}},{session});if(!batch.matchedCount)throw new Error('UNAUTHORIZED_BATCH');const student=await Student.updateOne({_id:v.data.student,batches:v.data.batch},{$inc:{revision:1}},{session});if(!student.matchedCount)throw new Error('UNAUTHORIZED_STUDENT');await Attendance.findOneAndUpdate({student:v.data.student,batch:v.data.batch,day:v.data.day},{$set:{status:v.data.status,recordedBy:user.id}},{upsert:true,runValidators:true,session});});}finally{await session.endSession()}await audit(user.id,'attendance.record',v.data.student);refresh(v.data.batch);return {status:'ok'};}catch{return {status:'error'};}}
export async function saveMarks(_:ActionState,form:FormData):Promise<ActionState>{try{const user=await requirePortalUser('teacher');const v=markEntrySchema.safeParse(data(form));if(!v.success)return {status:'error'};await Result.init();const session=await mongoose.startSession();try{await session.withTransaction(async()=>{const exam=await Exam.findOne({_id:v.data.exam,published:false}).session(session);if(!exam||v.data.marks>exam.maxMarks)throw new Error('INVALID_EXAM');await lockTeacherAccount(user,session);const batch=await Batch.updateOne({_id:exam.batch,teacher:user.id,active:true},{$inc:{revision:1}},{session});if(!batch.matchedCount)throw new Error('UNAUTHORIZED_BATCH');const student=await Student.updateOne({_id:v.data.student,batches:exam.batch},{$inc:{revision:1}},{session});if(!student.matchedCount)throw new Error('UNAUTHORIZED_STUDENT');const lock=await Exam.updateOne({_id:exam._id,published:false},{$inc:{revision:1}},{session});if(!lock.matchedCount)throw new Error('EXAM_PUBLISHED');await Result.findOneAndUpdate({student:v.data.student,exam:exam._id},{$set:{marks:v.data.marks,recordedBy:user.id}},{upsert:true,runValidators:true,session});});}finally{await session.endSession();}await audit(user.id,'result.record',v.data.exam);refresh();return {status:'ok'};}catch{return {status:'error'};}}
function validationErrorMessage(issues:{path:(string|number|symbol)[]}[]):string{
  const field=String(issues[0]?.path?.[0]||'');
  if(field==='name')return 'errName';
  if(field==='email')return 'errEmail';
  if(field==='password')return 'errPassword';
  if(field==='grade'||field==='batch')return 'errProfile';
  return 'error';
}
/** A student account may create its study profile in the same submit; class and batch are optional but always paired. */
export async function createPortalAccount(_:ActionState,form:FormData):Promise<ActionState>{
  let admin:Awaited<ReturnType<typeof requireAdmin>>;
  try{admin=await requireAdmin();}
  catch{return {status:'error',message:'errUnauthorized'};}
  try{
    const v=portalAccountSchema.safeParse(data(form));
    if(!v.success)return {status:'error',message:validationErrorMessage(v.error.issues)};
    const passwordHash=await bcrypt.hash(v.data.password,12);
    const created=await createPortalAccountRecord({...v.data,passwordHash});
    if(created.status==='error')return {status:'error',...(created.message?{message:created.message}:{})};
    if(created.status==='conflict')return {status:'conflict',...(created.holder?{holder:created.holder}:{})};
    await audit(admin.id,'portal.user.create',created.userId);
    if(created.studentId)await audit(admin.id,'student.enroll',created.studentId);
    refresh(v.data.role==='student'&&v.data.batch?v.data.batch:undefined);
    return {status:'ok'};
  }catch(error){
    console.error('Portal account creation failed:',error instanceof Error?error.message:'unknown error');
    return {status:'error'};
  }
}
