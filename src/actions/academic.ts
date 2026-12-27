'use server';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import {revalidatePath} from 'next/cache';
import {requireAdmin} from '@/lib/admin/guard';
import {requirePortalUser} from '@/lib/portal-guard';
import {lockTeacherAccount} from '@/lib/academic-locks';
import {assignedBatchFilter,batchTeacherIds} from '@/lib/academic/batch-teachers';
import {createPortalAccountRecord} from '@/lib/academic/portal-account-create';
import {loginFieldError} from '@/lib/academic/portal-account';
import {generateTemporaryPassword,loginSlip} from '@/lib/center/student-account';
import {audit} from '@/lib/admin/helpers';
import {User} from '@/models/User';
import {CenterClassGroup} from '@/models/CenterRecords';
import {Student,Batch,Attendance} from '@/models/Academic';
import {editBatchSchema,removeEnrollmentSchema,attendanceEntrySchema,portalAccountSchema} from '@/schemas/academic';
import {toggleSchema} from '@/schemas/admin';
import type {ActionState} from './admin';
const data=(f:FormData)=>Object.fromEntries(f.entries());
const batchData=(f:FormData)=>{
  const raw=f.get('subjectAssignments');
  let subjectAssignments:unknown;
  try{subjectAssignments=typeof raw==='string'&&raw.length<=600000?JSON.parse(raw):null}catch{subjectAssignments=null}
  return {...data(f),teachers:f.getAll('teachers'),trialWeekdays:f.getAll('trialWeekdays'),subjectAssignments};
};
/** Batches are not made any more (a class with its shifts does that job); the old ones can still be edited or closed. */
async function linkedClass(id:string){return CenterClassGroup.exists({_id:id,active:true})}
async function activeTeachers(ids:string[]){return await User.countDocuments({_id:{$in:ids},role:'teacher',active:true})===ids.length;}
function refresh(batchId?:string){for(const l of ['bn','en']){for(const p of ['/admin/academics','/admin/batches','/admin/accounts','/admin/faculty','/admin/classes','/dashboard','/teacher','/parent'])revalidatePath(`/${l}${p}`);if(batchId)revalidatePath(`/${l}/admin/batches/${batchId}`)}}
/** Grade is immutable; a new batch is required for promotion. */
export async function editBatch(_:ActionState,form:FormData):Promise<ActionState>{try{const admin=await requireAdmin();const v=editBatchSchema.safeParse(batchData(form));if(!v.success||!await activeTeachers(v.data.teachers))return {status:'error'};if(v.data.classGroup&&!await linkedClass(v.data.classGroup))return {status:'error'};const {id,...values}=v.data;const result=await Batch.updateOne({_id:id},{$set:{...values,classGroup:values.classGroup||null,teacher:values.teachers[0]},$inc:{revision:1}},{runValidators:true});if(!result.matchedCount)return {status:'error'};await audit(admin.id,'batch.update',id);refresh(id);return {status:'ok'};}catch{return {status:'error'};}}
/** Archived batches are retained so existing enrollment, attendance and result history is not deleted. */
export async function setBatchActive(_:ActionState,form:FormData):Promise<ActionState>{try{const admin=await requireAdmin();const v=toggleSchema.safeParse(data(form));if(!v.success)return {status:'error'};const enabled=v.data.enabled==='true';const batch=await Batch.findOne({_id:v.data.id,active:!enabled}).lean();if(!batch)return {status:'error'};const ids=batchTeacherIds(batch).map(String);if(enabled&&(!ids.length||!await activeTeachers(ids)))return {status:'error'};const result=await Batch.updateOne({_id:batch._id,active:!enabled,teacher:batch.teacher,teachers:batch.teachers??{$exists:false}},{$set:{active:enabled},$inc:{revision:1}});if(!result.matchedCount)return {status:'error'};await audit(admin.id,enabled?'batch.activate':'batch.archive',v.data.id);refresh(v.data.id);return {status:'ok'};}catch{return {status:'error'};}}
export async function removeEnrollment(_:ActionState,form:FormData):Promise<ActionState>{try{const admin=await requireAdmin();const v=removeEnrollmentSchema.safeParse(data(form));if(!v.success)return {status:'error'};const result=await Student.updateOne({_id:v.data.student,batches:v.data.batch},{$pull:{batches:v.data.batch},$inc:{revision:1}});if(!result.matchedCount)return {status:'error'};await audit(admin.id,'student.unenroll',v.data.student);refresh(v.data.batch);return {status:'ok'};}catch{return {status:'error'};}}
/** Batch/student write locks serialize permissions against assignment, archival and unenrollment. */
export async function saveAttendance(_:ActionState,form:FormData):Promise<ActionState>{try{const user=await requirePortalUser('teacher');const v=attendanceEntrySchema.safeParse(data(form));if(!v.success)return {status:'error'};await Attendance.init();const session=await mongoose.startSession();try{await session.withTransaction(async()=>{await lockTeacherAccount(user,session);const batch=await Batch.updateOne({_id:v.data.batch,active:true,...assignedBatchFilter(user.id)},{$inc:{revision:1}},{session});if(!batch.matchedCount)throw new Error('UNAUTHORIZED_BATCH');const student=await Student.updateOne({_id:v.data.student,batches:v.data.batch},{$inc:{revision:1}},{session});if(!student.matchedCount)throw new Error('UNAUTHORIZED_STUDENT');await Attendance.findOneAndUpdate({student:v.data.student,batch:v.data.batch,day:v.data.day},{$set:{status:v.data.status,recordedBy:user.id}},{upsert:true,runValidators:true,session});});}finally{await session.endSession()}await audit(user.id,'attendance.record',v.data.student);refresh(v.data.batch);return {status:'ok'};}catch{return {status:'error'};}}
/** Teacher and parent logins only: a student's login is made with the admission. The first password is shown once, in this answer. */
export async function createPortalAccount(_:ActionState,form:FormData):Promise<ActionState>{
  let admin:Awaited<ReturnType<typeof requireAdmin>>;
  try{admin=await requireAdmin();}
  catch{return {status:'error',message:'errUnauthorized'};}
  try{
    const v=portalAccountSchema.safeParse(data(form));
    if(!v.success)return {status:'error',message:loginFieldError(v.error.issues)};
    const temporaryPassword=generateTemporaryPassword(),passwordHash=await bcrypt.hash(temporaryPassword,12),{profile,...login}=v.data;
    const created=await createPortalAccountRecord({...login,passwordHash,...(profile&&login.role==='teacher'?{profile:{id:profile}}:{})});
    if(created.status==='error')return {status:'error',...(created.message?{message:created.message}:{})};
    if(created.status==='conflict')return {status:'conflict',...(created.holder?{holder:created.holder}:{})};
    await audit(admin.id,'portal.user.create',created.userId);
    refresh();
    return {status:'ok',credentials:loginSlip(login,temporaryPassword)};
  }catch(error){
    console.error('Portal account creation failed:',error instanceof Error?error.message:'unknown error');
    return {status:'error'};
  }
}
