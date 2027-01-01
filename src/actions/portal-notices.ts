'use server';
import {revalidatePath} from 'next/cache';
import {after} from 'next/server';
import {audit} from '@/lib/admin/helpers';
import {ownPosts,postTarget} from '@/lib/portal/class-posts';
import {requirePostWriter} from '@/lib/portal/post-writer';
import {notifyNotice} from '@/lib/push/portal';
import {PortalNotice} from '@/models/PortalNotice';
import {toggleSchema} from '@/schemas/admin';
import {createPortalNoticeSchema,editPortalNoticeSchema} from '@/schemas/portal-notices';
import type {ActionState} from './admin';

const PAGES=['/admin/portal-notices','/teacher/notices','/dashboard/notices','/parent/notices'];
const refresh=()=>{for(const locale of ['bn','en'])for(const path of PAGES)revalidatePath(`/${locale}${path}`)};
type Text={titleBn:string;titleEn:string;bodyBn:string;bodyEn:string};
const texts=(v:Text)=>({title:{bn:v.titleBn,en:v.titleEn||v.titleBn},body:{bn:v.bodyBn,en:v.bodyEn||v.bodyBn}});

/** One step: `send` puts it in front of the class at once, or on the morning of `sendOn`; otherwise it waits as a draft. */
export async function createPortalNotice(_:ActionState,form:FormData):Promise<ActionState>{
  try{
    const writer=await requirePostWriter(),v=createPortalNoticeSchema.safeParse(Object.fromEntries(form.entries()));
    if(!v.success)return {status:'error'};
    await PortalNotice.init();
    const text=texts(v.data),sendOn=v.data.send==='1'?v.data.sendOn:'',published=v.data.send==='1'&&!sendOn;
    const old=await PortalNotice.findOne({idempotencyKey:v.data.idempotencyKey}).lean();
    if(old)return {status:String(old.createdBy)===writer.id&&String(old.classGroup)===v.data.classGroup&&old.shift===v.data.shift&&old.published===published&&(old.sendOn||'')===sendOn
      &&old.title.bn===text.title.bn&&old.title.en===text.title.en&&old.body.bn===text.body.bn&&old.body.en===text.body.en?'ok':'conflict'};
    const target=await postTarget(writer,v.data.classGroup,v.data.shift);
    if(!target)return {status:'error'};
    const id=String((await PortalNotice.create({...target,...text,createdBy:writer.id,idempotencyKey:v.data.idempotencyKey,published,sendOn}))._id);
    await audit(writer.id,published?'portal-notice.publish':sendOn?'portal-notice.schedule':'portal-notice.create',id);
    if(published)after(()=>notifyNotice(id));
    refresh();
    return {status:'ok'};
  }catch(error){return {status:(error as {code?:number}).code===11000?'conflict':'error'}}
}

/** Only drafts can be edited; the filter also stops an edit to a notice published a moment ago. */
export async function editPortalNotice(_:ActionState,form:FormData):Promise<ActionState>{
  try{
    const writer=await requirePostWriter(),v=editPortalNoticeSchema.safeParse(Object.fromEntries(form.entries()));
    if(!v.success)return {status:'error'};
    const result=await PortalNotice.updateOne({$and:[{_id:v.data.id,published:false},await ownPosts(writer)]},{$set:{...texts(v.data),sendOn:v.data.sendOn}},{runValidators:true});
    if(!result.matchedCount)return {status:'conflict'};
    await audit(writer.id,'portal-notice.edit',v.data.id);
    refresh();
    return {status:'ok'};
  }catch{return {status:'error'}}
}

export async function setPortalNoticePublished(_:ActionState,form:FormData):Promise<ActionState>{
  try{
    const writer=await requirePostWriter(),v=toggleSchema.safeParse(Object.fromEntries(form.entries()));
    if(!v.success)return {status:'error'};
    const publish=v.data.enabled==='true';
    const result=await PortalNotice.updateOne({$and:[{_id:v.data.id,published:!publish},await ownPosts(writer)]},{$set:{published:publish,sendOn:''}});
    if(!result.matchedCount)return {status:'conflict'};
    await audit(writer.id,publish?'portal-notice.publish':'portal-notice.hide',v.data.id);
    if(publish)after(()=>notifyNotice(v.data.id));
    refresh();
    return {status:'ok'};
  }catch{return {status:'error'}}
}
