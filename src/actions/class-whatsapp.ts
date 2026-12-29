'use server';
/** The WhatsApp groups page: each group's link, and which numbers have WhatsApp. Nothing here sends an SMS. */
import mongoose from 'mongoose';
import {revalidatePath} from 'next/cache';
import {after} from 'next/server';
import {requireFeaturePermission} from '@/lib/admin/guard';
import {isShiftKey} from '@/lib/classes/class-shared';
import {entryOf,groupInvite,groupLinkOf,isEntry,linkHolder,type GroupLinks,type WhatsappEntry} from '@/lib/classes/whatsapp-rules';
import {isClassPlace,splitsIntoGroups} from '@/lib/classes/class-catalog';
import {openClassAt} from '@/lib/classes/class-setup-db';
import {dhakaCalendar} from '@/lib/center/month-status';
import {isStudentGroup,type StudentGroup} from '@/lib/exams/subject-groups';
import {runWhatsappInvites} from '@/lib/push/whatsapp';
import {CenterActivityLog,CenterClassGroup,CenterStudent} from '@/models/CenterRecords';

export type WhatsappLinkReply={status:'ok'|'removed'|'invalid'|'used'|'error';link?:string;/** The group that already has this link. */other?:{name:{bn:string;en?:string};shift:string;group:string}};
type Klass=GroupLinks&{_id:unknown;name:{bn:string;en?:string};level?:string;academicYear:number;shift?:string;shifts?:string[]};

/** The class behind one row of the page, or null when that row cannot exist. */
async function classOfRow(classId:string,shift:string,group:string):Promise<Klass|null>{
  if(!mongoose.isValidObjectId(classId)||group&&!isStudentGroup(group))return null;
  const row=await CenterClassGroup.findOne({_id:classId,active:true}).select('name level academicYear shift shifts whatsappLink whatsappShifts whatsappByGroup').lean<Klass|null>();
  return row&&(!shift||isShiftKey(shift)||shift===row.shift||row.shifts?.includes(shift))?row:null;
}
/** Writes only when nobody changed the groups in between. The class's own date stays, so an open class form and the undo of a move are not disturbed. */
async function writeGroups(row:Klass,set:GroupLinks,actor:string,before:object,after:object):Promise<boolean>{
  const written=await CenterClassGroup.updateOne({_id:row._id,active:true,whatsappLink:row.whatsappLink??null,whatsappShifts:row.whatsappShifts??null},{$set:set},{runValidators:true,timestamps:false});
  if(!written.matchedCount)return false;
  await CenterActivityLog.create({actor,action:'class.whatsapp',target:String(row._id),before,after});
  for(const lang of ['bn','en'])for(const page of ['admin/whatsapp','parent','dashboard'])revalidatePath(`/${lang}/${page}`);
  return true;
}
/** The saved list with one entry changed; an entry that says nothing any more is dropped. */
function withEntry(row:Klass,shift:string,group:string,change:{link?:string;name?:string}):WhatsappEntry[]{
  const own={...entryOf(row,shift,group),...change},rest=(row.whatsappShifts||[]).filter(entry=>!isEntry(entry,shift,group));
  return own.link||own.name?[...rest,{shift,...(group?{group:group as StudentGroup}:{}),...(own.name?{name:own.name}:{}),link:own.link||'',
    ...(own.invited?.length&&own.link===entryOf(row,shift,group)?.link?{invited:own.invited}:{})}]:rest;
}

/** Save, change or (with an empty text) take away the link of one group: of a class, a shift, or a department of a shift. */
export async function saveWhatsappLink(classId:string,shift:string,group:string,typed:string):Promise<WhatsappLinkReply>{
  try{
    const user=await requireFeaturePermission('classes');
    const text=String(typed??'').trim(),link=text?groupInvite(text):'';
    if(link===null)return {status:'invalid'};
    const row=await classOfRow(classId,shift,group);
    if(!row)return {status:'error'};
    if(link){
      // Only the groups that are in use now count: a class just divided may give its old group to one department.
      // The easy mistake: the link of the group made just before is still on the clipboard.
      const twin=row.whatsappShifts?.find(entry=>entry.link===link&&!isEntry(entry,shift,group)&&!!entry.group===!!row.whatsappByGroup);
      if(twin)return {status:'used',other:{name:row.name,shift:twin.shift,group:twin.group||''}};
      const other=await CenterClassGroup.findOne({_id:{$ne:classId},academicYear:row.academicYear,active:true,$or:[{whatsappLink:link},{'whatsappShifts.link':link}]}).select('name whatsappShifts').lean<Klass|null>();
      if(other){const entry=other.whatsappShifts?.find(own=>own.link===link);return {status:'used',other:{name:other.name,shift:entry?.shift||'',group:entry?.group||''}}}
    }
    // Taking the link away where only a wider group's link is shown takes that one away.
    const from=link?[shift,group]:linkHolder(row,shift,group);
    const before=entryOf(row,from[0],from[1])?.link||'',whole=!from[0]&&!from[1];
    if(!await writeGroups(row,{whatsappShifts:withEntry(row,from[0],from[1],{link}),...(whole?{whatsappLink:''}:{})},user.id,{shift,group,link:before||(whole?row.whatsappLink:'')||''},{shift,group,link}))return {status:'error'};
    if(link)after(()=>runWhatsappInvites({classId}).catch(error=>console.error('WHATSAPP_INVITES_FAILED',error instanceof Error?error.name:'')));
    return {status:link?'ok':'removed',link};
  }catch(error){console.error('CLASS_WHATSAPP_LINK_FAILED',error instanceof Error?error.name:'');return {status:'error'}}
}

/** The office's own name for a group; an empty text brings the usual name back. */
export async function saveWhatsappName(classId:string,shift:string,group:string,typed:string):Promise<boolean>{
  try{
    const user=await requireFeaturePermission('classes'),row=await classOfRow(classId,shift,group),name=String(typed??'').replace(/\s+/g,' ').trim();
    if(!row||name.length>100)return false;
    return await writeGroups(row,{whatsappShifts:withEntry(row,shift,group,{name})},user.id,{shift,group,name:entryOf(row,shift,group)?.name||''},{shift,group,name});
  }catch(error){console.error('CLASS_WHATSAPP_NAME_FAILED',error instanceof Error?error.name:'');return false}
}

/** One group for each department of this class, or one for all of them. Links already saved are kept either way. */
export async function saveWhatsappSplit(classId:string,on:boolean):Promise<boolean>{
  try{
    const user=await requireFeaturePermission('classes'),row=await classOfRow(classId,'','');
    if(!row||splitsIntoGroups({id:classId,name:row.name,level:row.level,year:row.academicYear})!==true)return false;
    return await writeGroups(row,{whatsappByGroup:on===true},user.id,{byGroup:!!row.whatsappByGroup},{byGroup:on===true});
  }catch(error){console.error('CLASS_WHATSAPP_SPLIT_FAILED',error instanceof Error?error.name:'');return false}
}

/** The link was sent to this number, so the next open of the page goes on with the others. */
export async function markWhatsappInvited(classId:string,shift:string,group:string,number:string):Promise<boolean>{
  try{
    await requireFeaturePermission('classes');
    const row=/^01[3-9]\d{8}$/.test(String(number))?await classOfRow(classId,shift,group):null,link=row&&groupLinkOf(row,shift,group);
    if(!row||!link)return false;
    const [a,b]=linkHolder(row,shift,group);
    // A link from before each group had its own entry gets one now.
    if(!entryOf(row,a,b))await CenterClassGroup.updateOne({_id:row._id,whatsappShifts:{$not:{$elemMatch:{shift:'',group:null}}}},{$push:{whatsappShifts:{shift:'',link}}},{timestamps:false});
    const result=await CenterClassGroup.updateOne({_id:row._id,whatsappShifts:{$elemMatch:{shift:a,group:b||null}}},{$addToSet:{'whatsappShifts.$.invited':number}},{timestamps:false});
    return result.matchedCount>0;
  }catch(error){console.error('WHATSAPP_INVITED_FAILED',error instanceof Error?error.name:'');return false}
}

/** Opens the class the students of last year move up to: a closed one again, else a new one. */
export async function openWhatsappClass(at:string,year:number):Promise<boolean>{
  try{
    const user=await requireFeaturePermission('classes'),today=dhakaCalendar(new Date());
    if(!isClassPlace(at)||year!==today.year&&!(today.month===12&&year===today.year+1))return false;
    await openClassAt(at,year,user.id);
    for(const lang of ['bn','en'])for(const page of ['admin/whatsapp','admin/classes'])revalidatePath(`/${lang}/${page}`);
    return true;
  }catch(error){console.error('WHATSAPP_CLASS_FAILED',error instanceof Error?error.name:'');return false}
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
