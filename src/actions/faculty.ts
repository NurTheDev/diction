'use server';
import bcrypt from 'bcryptjs';
import {revalidatePath} from 'next/cache';
import {requireAdmin,requireFeaturePermission} from '@/lib/admin/guard';
import {audit} from '@/lib/admin/helpers';
import {createSlug} from '@/lib/admin/slug';
import {createPortalAccountRecord} from '@/lib/academic/portal-account-create';
import {loginFieldError} from '@/lib/academic/portal-account';
import {generateTemporaryPassword,loginSlip} from '@/lib/center/student-account';
import {TeacherContent} from '@/models/PublicContent';
import {User} from '@/models/User';
import {facultySchema} from '@/schemas/faculty';
import {portalAccountSchema} from '@/schemas/academic';
import {idSchema} from '@/schemas/admin';
import type {ActionState} from './admin';
function refresh(){for(const locale of ['bn','en']){revalidatePath(`/${locale}`);revalidatePath(`/${locale}/teachers`);revalidatePath(`/${locale}/admin/faculty`);}}
const teacherLogin=(id:unknown)=>User.exists({_id:id,role:'teacher'});
/** One login belongs to one teacher: whoever had it before lets it go. */
const releaseLogin=(user:string,keep?:string)=>TeacherContent.updateMany({user,...(keep?{_id:{$ne:keep}}:{})},{$set:{user:null}});
/**
 * The website profile, and with `login` ticked the teacher's sign-in in the same write.
 * Only Bangla is asked for. A field with one language written uses it for both, because the site needs a word in each.
 */
export async function saveFaculty(_:ActionState,form:FormData):Promise<ActionState>{
  try{
    const admin=await requireFeaturePermission('faculty'),editing=form.has('id');
    const raw=Object.fromEntries(form.entries()) as Record<string,string>;
    const both=(field:string)=>{const bn=(raw[`${field}Bn`]||'').trim(),en=(raw[`${field}En`]||'').trim();return {[`${field}Bn`]:bn||en,[`${field}En`]:en||bn}};
    const v=facultySchema.safeParse({...raw,...both('name'),...both('qualification'),...both('bio'),order:raw.order||0,
      slug:editing?raw.slug:createSlug(raw.nameEn,'teacher'),director:raw.director==='on',published:raw.published==='on'});
    if(!v.success)return {status:'error'};
    const d=v.data;
    const values={slug:d.slug,name:{bn:d.nameBn,en:d.nameEn},qualification:{bn:d.qualificationBn,en:d.qualificationEn},bio:{bn:d.bioBn,en:d.bioEn},director:d.director,published:d.published,order:d.order,photoUrl:d.photoUrl};
    await TeacherContent.init();
    if(editing){
      const id=idSchema.safeParse(raw.id);if(!id.success)return {status:'error'};
      const result=await TeacherContent.updateOne({_id:id.data,slug:d.slug},{$set:values},{runValidators:true});
      if(!result.matchedCount)return {status:'error'};
      await audit(admin.id,'faculty.update',id.data);
    }else if(raw.login==='on'){
      await requireAdmin();
      const login=portalAccountSchema.safeParse({name:d.nameBn,email:raw.email,phone:raw.phone,role:'teacher'});
      if(!login.success)return {status:'error',message:loginFieldError(login.error.issues)};
      const {name,email,phone}=login.data,temporaryPassword=generateTemporaryPassword();
      const made=await createPortalAccountRecord({name,email,phone,role:'teacher',passwordHash:await bcrypt.hash(temporaryPassword,12),profile:{create:values}});
      if(made.status!=='ok')return made;
      await audit(admin.id,'faculty.create',made.profileId);await audit(admin.id,'portal.user.create',made.userId);
      refresh();
      return {status:'ok',credentials:loginSlip({email,phone},temporaryPassword)};
    }else{
      const user=raw.user?idSchema.safeParse(raw.user):null;
      if(user){await requireAdmin();if(!user.success||!await teacherLogin(user.data))return {status:'error'};await releaseLogin(user.data)}
      const result=await TeacherContent.create({...values,...(user?.success?{user:user.data}:{})});
      await audit(admin.id,'faculty.create',String(result._id));
    }
    refresh();
    return {status:'ok'};
  }catch(error){return {status:(error as {code?:number}).code===11000?'conflict':'error'}}
}
/** Says which login is this teacher's, when the names do not match by themselves. */
export async function linkTeacherLogin(_:ActionState,form:FormData):Promise<ActionState>{
  try{
    const admin=await requireAdmin(),profile=idSchema.safeParse(form.get('profile')),user=idSchema.safeParse(form.get('user'));
    if(!profile.success||!user.success||!await teacherLogin(user.data))return {status:'error'};
    const result=await TeacherContent.updateOne({_id:profile.data},{$set:{user:user.data}});
    if(!result.matchedCount)return {status:'error'};
    await releaseLogin(user.data,profile.data);
    await audit(admin.id,'faculty.update',profile.data);
    refresh();
    return {status:'ok'};
  }catch{return {status:'error'}}
}
