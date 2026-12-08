'use server';
import mongoose from 'mongoose';
import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/admin/guard';
import { audit } from '@/lib/admin/helpers';
import { individualFeatures, type IndividualFeature, type PermissionMode } from '@/lib/admin/individual-permissions';
import { User } from '@/models/User';

export type PermissionState = { status: 'idle'|'ok'|'invalid'|'denied'|'conflict' };
export async function updateIndividualPermission(_:PermissionState, form:FormData):Promise<PermissionState>{
  try {
    const actor=await requireAdmin();
    const id=String(form.get('id')||''), feature=String(form.get('feature')||'') as IndividualFeature;
    const mode=String(form.get('mode')||'') as PermissionMode;
    if(!mongoose.isValidObjectId(id)||id===actor.id||!individualFeatures.includes(feature)||!['inherit','none','read','write'].includes(mode))return {status:'invalid'};
    // A managed exception cannot alter an administrator, and a client cannot submit an arbitrary field name.
    const result=await User.updateOne({_id:id,active:true,role:{$in:['teacher','staff','content_editor','exam_manager']}},
      {$set:{[`featurePermissions.${feature}`]:mode}},{runValidators:true});
    if(!result.matchedCount)return {status:'conflict'};
    await audit(actor.id,`individual-permission.${feature}.${mode}`,id);
    for(const locale of ['bn','en']){
      revalidatePath(`/${locale}/admin/permissions`);
      revalidatePath(`/${locale}/admin/accounts`);
    }
    return {status:'ok'};
  }catch{return {status:'denied'};}
}
