'use server';
import bcrypt from 'bcryptjs';
import {revalidatePath} from 'next/cache';
import {requireAdmin} from '@/lib/admin/guard';
import {audit} from '@/lib/admin/helpers';
import {duplicateKeyField} from '@/lib/academic/portal-account';
import {normalizePhone} from '@/lib/center/phone';
import {checkRateLimit} from '@/lib/rate-limit';
import {LoginEvent} from '@/models/LoginEvent';
import {User} from '@/models/User';
import {idSchema,toggleSchema} from '@/schemas/admin';
import {generateTemporaryPassword,loginSlip} from '@/lib/center/student-account';
import type {ActionState} from './admin';
/** Administrators may only change the status of teacher, student or parent accounts. */
export async function setPortalAccountActive(_:ActionState,form:FormData):Promise<ActionState>{try{const admin=await requireAdmin();const v=toggleSchema.safeParse(Object.fromEntries(form.entries()));if(!v.success)return {status:'error'};const enabled=v.data.enabled==='true';const result=await User.updateOne({_id:v.data.id,role:{$in:['teacher','student','parent']},active:!enabled},{$set:{active:enabled},$unset:{resetTokenHash:1,resetExpiresAt:1},$inc:{sessionVersion:1}});if(!result.matchedCount)return {status:'error'};await audit(admin.id,enabled?'portal.user.activate':'portal.user.deactivate',v.data.id);for(const l of ['bn','en']){revalidatePath(`/${l}/admin/accounts`);revalidatePath(`/${l}/admin/faculty`)}return {status:'ok'};}catch{return {status:'error'}}}
/** Updating contact details revokes all existing sessions and any outstanding reset link. */
export async function editPortalAccount(_:ActionState,form:FormData):Promise<ActionState>{try{const admin=await requireAdmin();const {editPortalAccountSchema}=await import('@/schemas/accounts');const v=editPortalAccountSchema.safeParse(Object.fromEntries(form.entries()));if(!v.success)return {status:'error',...(v.error.issues[0]?.path[0]==='phone'?{message:'errPhone'}:{})};await User.init();const {phone,email}=v.data;
    /* A parent finds a child by this number, so a parent login may not lose it; the filter below refuses that. */
    const result=await User.updateOne({_id:v.data.id,role:{$in:phone?['teacher','student','parent']:['teacher','student']},...(phone||email?{}:{loginId:{$type:'string'}})},{$set:{name:v.data.name,...(email?{email}:{}),...(phone?{phone}:{})},$unset:{resetTokenHash:1,resetExpiresAt:1,...(phone?{}:{phone:1}),...(email?{}:{email:1})},$inc:{sessionVersion:1}},{runValidators:true});if(!result.matchedCount)return {status:'error',...(phone?{}:{message:'errPhone'})};await audit(admin.id,'portal.user.update',v.data.id);for(const l of ['bn','en']){revalidatePath(`/${l}/admin/accounts`);revalidatePath(`/${l}/admin/faculty`)}return {status:'ok'};}catch(error){const field=duplicateKeyField(error);return field==='phone'?{status:'error',message:'errPhoneTaken'}:{status:field?'conflict':'error'}}}
/** A new one-time password for somebody who lost theirs. Every open session of that login ends. */
/** A new first password for a guardian who has a login and never came in. Somebody who uses theirs is never locked out by this. */
export async function renewUnusedLogin(phone:string):Promise<{value:string;password:string}|null>{
  try{
    const admin=await requireAdmin(),number=normalizePhone(String(phone||''));
    if(!number||!await checkRateLimit(`unused-login:${admin.id}`,120))return null;
    const user=await User.findOne({role:'parent',active:true,mustChangePassword:true,phone:{$in:[number,`+88${number}`,`88${number}`]}}).select('_id').lean<{_id:unknown}|null>();
    if(!user||await LoginEvent.exists({user:user._id}))return null;
    const password=generateTemporaryPassword();
    const done=await User.updateOne({_id:user._id,mustChangePassword:true},{$set:{passwordHash:await bcrypt.hash(password,12)},$unset:{resetTokenHash:1,resetExpiresAt:1},$inc:{sessionVersion:1}});
    if(!done.matchedCount)return null;
    await audit(admin.id,'portal.user.password_change',String(user._id));
    return {value:number,password};
  }catch{return null}
}
export async function issuePortalPassword(_:ActionState,form:FormData):Promise<ActionState>{
  try{
    const admin=await requireAdmin(),id=idSchema.safeParse(form.get('id'));
    if(!id.success)return {status:'error'};
    const temporaryPassword=generateTemporaryPassword();
    const user=await User.findOneAndUpdate({_id:id.data,role:{$in:['teacher','student','parent']}},
      {$set:{passwordHash:await bcrypt.hash(temporaryPassword,12),mustChangePassword:true},$unset:{resetTokenHash:1,resetExpiresAt:1},$inc:{sessionVersion:1}})
      .select('email phone loginId').lean<{email?:string;phone?:string;loginId?:string}|null>();
    if(!user)return {status:'error'};
    await audit(admin.id,'portal.user.password_change',id.data);
    return {status:'ok',credentials:loginSlip(user,temporaryPassword)};
  }catch{return {status:'error'}}
}
