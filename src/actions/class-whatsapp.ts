'use server';
/** The WhatsApp groups page: each group's link, and which numbers have WhatsApp. Nothing here sends an SMS. */
import mongoose from 'mongoose';
import {revalidatePath} from 'next/cache';
import {after} from 'next/server';
import {requireFeaturePermission} from '@/lib/admin/guard';
import {isShiftKey} from '@/lib/classes/class-shared';
import {groupInvite} from '@/lib/classes/whatsapp-rules';
import {runWhatsappInvites} from '@/lib/push/whatsapp';
import {CenterActivityLog,CenterClassGroup,CenterStudent} from '@/models/CenterRecords';

export type WhatsappLinkReply={status:'ok'|'removed'|'invalid'|'used'|'error';link?:string;other?:{bn:string;en?:string};otherShift?:string};

/** Save, change or (with an empty text) take away the group link of a class, or of one of its shifts. */
export async function saveWhatsappLink(classId:string,shift:string,typed:string):Promise<WhatsappLinkReply>{
  try{
    const user=await requireFeaturePermission('classes');
    const text=String(typed??'').trim(),link=text?groupInvite(text):'';
    if(!mongoose.isValidObjectId(classId)||link===null)return {status:'invalid'};
    const group=await CenterClassGroup.findOne({_id:classId,active:true}).select('name academicYear shift shifts whatsappLink whatsappShifts')
      .lean<{name:{bn:string;en?:string};academicYear:number;shift?:string;shifts?:string[];whatsappLink?:string;whatsappShifts?:{shift:string;link:string}[]}|null>();
    if(!group||shift&&!isShiftKey(shift)&&shift!==group.shift&&!group.shifts?.includes(shift))return {status:'error'};
    if(link){
      // The easy mistake: the link of the group made just before is still on the clipboard.
      const other=await CenterClassGroup.findOne({_id:{$ne:classId},academicYear:group.academicYear,active:true,$or:[{whatsappLink:link},{'whatsappShifts.link':link}]}).select('name').lean<{name:{bn:string;en?:string}}|null>();
      if(other)return {status:'used',other:other.name};
      const twin=group.whatsappShifts?.find(row=>row.link===link&&row.shift!==shift);
      if(twin)return {status:'used',other:group.name,otherShift:twin.shift};
    }
    const own=shift?group.whatsappShifts?.find(row=>row.shift===shift)?.link||'':group.whatsappLink||'';
    const rest=(group.whatsappShifts||[]).filter(row=>row.shift!==shift);
    // Taking the link away from a shift that only shares the class's group takes that one away.
    const next=shift&&(link||own)?{whatsappShifts:link?[...rest,{shift,link}]:rest}:{whatsappLink:link};
    // The class's own date stays, so an open class form and the undo of a move are not disturbed.
    const written=await CenterClassGroup.updateOne({_id:classId,active:true,whatsappLink:group.whatsappLink??null,whatsappShifts:group.whatsappShifts??null},{$set:next},{runValidators:true,timestamps:false});
    if(!written.matchedCount)return {status:'error'};
    if(own!==link)await CenterActivityLog.create({actor:user.id,action:'class.whatsapp',target:classId,before:{shift,link:own},after:{shift,link}});
    for(const lang of ['bn','en'])for(const page of ['admin/whatsapp','parent','dashboard'])revalidatePath(`/${lang}/${page}`);
    if(link)after(()=>runWhatsappInvites({classId}).catch(error=>console.error('WHATSAPP_INVITES_FAILED',error instanceof Error?error.name:'')));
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
