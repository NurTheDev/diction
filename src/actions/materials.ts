'use server';
import {revalidatePath} from 'next/cache';
import {audit} from '@/lib/admin/helpers';
import {ownPosts} from '@/lib/portal/class-posts';
import {requirePostWriter} from '@/lib/portal/post-writer';
import {LearningMaterial} from '@/models/LearningMaterial';
import {toggleSchema} from '@/schemas/admin';
import type {ActionState} from './admin';

export async function setMaterialPublished(_:ActionState,form:FormData):Promise<ActionState>{
  try{
    const writer=await requirePostWriter(),v=toggleSchema.safeParse(Object.fromEntries(form.entries()));
    if(!v.success)return {status:'error'};
    const result=await LearningMaterial.updateOne({$and:[{_id:v.data.id},await ownPosts(writer)]},{$set:{published:v.data.enabled==='true'}});
    if(!result.matchedCount)return {status:'error'};
    await audit(writer.id,'material.publish',v.data.id);
    for(const locale of ['bn','en'])for(const path of ['/admin/materials','/dashboard/materials','/teacher/materials','/parent/materials'])revalidatePath(`/${locale}${path}`);
    return {status:'ok'};
  }catch{return {status:'error'}}
}
