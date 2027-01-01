'use server';
import {revalidatePath} from 'next/cache';
import {z} from 'zod';
import {requireAdmin} from '@/lib/admin/guard';
import {audit} from '@/lib/admin/helpers';
import {confirmLinks,confirmedParentsOnly,removeLink} from '@/lib/family/links';
import {CenterSettings} from '@/models/CenterRecords';

const id=z.string().regex(/^[a-f0-9]{24}$/),pairs=z.array(z.object({parent:id,student:id})).min(1).max(500);
type Answer={status:'ok'|'error';count?:number};
const refresh=()=>{for(const locale of ['bn','en'])revalidatePath(`/${locale}/admin/accounts/links`)};

export async function confirmParentLinks(input:unknown):Promise<Answer>{
  try{
    const admin=await requireAdmin(),parsed=pairs.safeParse(input);
    if(!parsed.success)return {status:'error'};
    const done=await confirmLinks(parsed.data);
    await Promise.all(done.map(pair=>audit(admin.id,'parent-link.confirm',pair.parent,{after:pair.student})));
    refresh();
    return {status:'ok',count:done.length};
  }catch{return {status:'error'}}
}
export async function removeParentLink(input:unknown):Promise<Answer>{
  try{
    const admin=await requireAdmin(),parsed=pairs.element.safeParse(input);
    if(!parsed.success)return {status:'error'};
    if(await removeLink(parsed.data.parent,parsed.data.student))await audit(admin.id,'parent-link.undo',parsed.data.parent,{before:parsed.data.student});
    refresh();
    return {status:'ok'};
  }catch{return {status:'error'}}
}
export async function setConfirmedParentsOnly(on:boolean):Promise<Answer>{
  try{
    const admin=await requireAdmin(),before=await confirmedParentsOnly();
    await CenterSettings.updateOne({key:'main'},{$set:{confirmedParentsOnly:on===true}},{upsert:true});
    await audit(admin.id,'parent-link.settings','main',{before:String(before),after:String(on===true)});
    refresh();
    return {status:'ok'};
  }catch{return {status:'error'}}
}
