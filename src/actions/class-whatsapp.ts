'use server';
/** The class's WhatsApp box: the group's link, and which numbers have WhatsApp. Nothing here sends a message. */
import mongoose from 'mongoose';
import {revalidatePath} from 'next/cache';
import {requireFeaturePermission} from '@/lib/admin/guard';
import {groupInvite} from '@/lib/classes/whatsapp-rules';
import {CenterActivityLog,CenterClassGroup,CenterStudent} from '@/models/CenterRecords';

export type WhatsappLinkState={status:'idle'|'ok'|'removed'|'invalid'|'error';link?:string};

export async function saveClassWhatsappLink(_:WhatsappLinkState,form:FormData):Promise<WhatsappLinkState>{
  try{
    const user=await requireFeaturePermission('classes');
    const id=String(form.get('classId')||''),typed=String(form.get('link')||'').trim(),link=typed?groupInvite(typed):'';
    if(!mongoose.isValidObjectId(id)||link===null)return {status:'invalid'};
    const before=await CenterClassGroup.findOneAndUpdate({_id:id,active:true},{$set:{whatsappLink:link}},{runValidators:true}).select('whatsappLink').lean<{whatsappLink?:string}|null>();
    if(!before)return {status:'error'};
    if((before.whatsappLink||'')!==link)await CenterActivityLog.create({actor:user.id,action:'class.whatsapp',target:id,before:{link:before.whatsappLink||''},after:{link}});
    for(const lang of ['bn','en'])for(const page of [`admin/classes/${id}`,'parent','dashboard'])revalidatePath(`/${lang}/${page}`);
    return {status:link?'ok':'removed',link};
  }catch(error){console.error('CLASS_WHATSAPP_LINK_FAILED',error instanceof Error?error.name:'');return {status:'error'}}
}

/** "This number has WhatsApp" is about the number: it is written on every student who carries it. */
export async function markWhatsappNumber(number:string,state:'yes'|'no'|'unknown'):Promise<boolean>{
  try{
    await requireFeaturePermission('students');
    if(!/^01[3-9]\d{8}$/.test(String(number))||!['yes','no','unknown'].includes(state))return false;
    const holders={$or:[{studentPhone:number},{guardianPhone:number},{altPhone:number}]};
    // The student record itself did not change, so an open edit form stays valid.
    const result=await CenterStudent.updateMany(holders,{
      ...(state==='yes'?{$addToSet:{hasWhatsapp:number},$pull:{noWhatsapp:number}}:state==='no'?{$addToSet:{noWhatsapp:number},$pull:{hasWhatsapp:number}}:{$pull:{hasWhatsapp:number,noWhatsapp:number}}),
    },{timestamps:false});
    return result.matchedCount>0;
  }catch(error){console.error('WHATSAPP_MARK_FAILED',error instanceof Error?error.name:'');return false}
}
