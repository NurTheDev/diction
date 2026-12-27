'use server';
import {revalidatePath} from 'next/cache';
import {requireAdmin} from '@/lib/admin/guard';
import {audit} from '@/lib/admin/helpers';
import {Admission,ContactMessage} from '@/models/Intake';
import {idSchema,toggleSchema,updateAdmissionSchema} from '@/schemas/admin';
export type ActionState={status:'idle'|'ok'|'error'|'conflict';reason?:'invalid'|'past'|'unavailable';/** Human sentence for a refused destructive action, e.g. a reference count from the Recycle Bin engine. */message?:string;/** The account that already holds a requested email, so the form can name it and link to it. */holder?:import('@/lib/academic/portal-account').AccountHolder;/** A new login's one-time password, shown once. */credentials?:import('@/lib/center/student-account').IssuedStudentCredentials};
const input=(form:FormData)=>Object.fromEntries(form.entries());
function refresh(){for(const l of ['bn','en'])for(const p of ['/admin','/admin/admissions','/admin/messages'])revalidatePath(`/${l}${p}`);}
export async function updateAdmission(_:ActionState,form:FormData):Promise<ActionState>{try{const admin=await requireAdmin();const v=updateAdmissionSchema.safeParse(input(form));if(!v.success)return {status:'error'};const result=await Admission.updateOne({_id:v.data.id},{$set:{status:v.data.status,notes:v.data.notes}});if(!result.matchedCount)return {status:'error'};await audit(admin.id,'admission.update',v.data.id);refresh();for(const l of ['bn','en'])revalidatePath(`/${l}/admin/admissions/${v.data.id}`);return {status:'ok'};}catch{return {status:'error'};}}
export async function markMessage(_:ActionState,form:FormData):Promise<ActionState>{try{const admin=await requireAdmin();const v=toggleSchema.safeParse(input(form));if(!v.success)return {status:'error'};const result=await ContactMessage.updateOne({_id:v.data.id},{$set:{read:v.data.enabled==='true'}});if(!result.matchedCount)return {status:'error'};await audit(admin.id,'message.read',v.data.id);refresh();return {status:'ok'};}catch{return {status:'error'};}}
