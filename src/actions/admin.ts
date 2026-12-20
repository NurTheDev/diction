'use server';
import mongoose from 'mongoose';
import {revalidatePath} from 'next/cache';
import {requireAdmin} from '@/lib/admin/guard';
import {audit} from '@/lib/admin/helpers';
import {Admission,Slot,TrialBooking,ContactMessage} from '@/models/Intake';
import {idSchema,toggleSchema,updateAdmissionSchema} from '@/schemas/admin';
export type ActionState={status:'idle'|'ok'|'error'|'conflict';reason?:'invalid'|'past'|'order'|'unavailable'|'history';/** Human sentence for a refused destructive action, e.g. a reference count from the Recycle Bin engine. */message?:string;/** The account that already holds a requested email, so the form can name it and link to it. */holder?:import('@/lib/academic/portal-account').AccountHolder};
const input=(form:FormData)=>Object.fromEntries(form.entries());
function refresh(){for(const l of ['bn','en'])for(const p of ['/admin','/admin/admissions','/admin/bookings','/admin/slots','/admin/messages'])revalidatePath(`/${l}${p}`);}
export async function updateAdmission(_:ActionState,form:FormData):Promise<ActionState>{try{const admin=await requireAdmin();const v=updateAdmissionSchema.safeParse(input(form));if(!v.success)return {status:'error'};const result=await Admission.updateOne({_id:v.data.id},{$set:{status:v.data.status,notes:v.data.notes}});if(!result.matchedCount)return {status:'error'};await audit(admin.id,'admission.update',v.data.id);refresh();for(const l of ['bn','en'])revalidatePath(`/${l}/admin/admissions/${v.data.id}`);return {status:'ok'};}catch{return {status:'error'};}}
export async function createSlot(_:ActionState,_form:FormData):Promise<ActionState>{
  await requireAdmin();
  return {status:'error',reason:'unavailable'}; // Historical one-off slots cannot be created.
}
/** Old one-off offerings are read-only. Booking cancellation remains available below. */
export async function editSlot(_:ActionState,_form:FormData):Promise<ActionState>{await requireAdmin();return {status:'error',reason:'unavailable'};}
export async function toggleSlot(_:ActionState,_form:FormData):Promise<ActionState>{await requireAdmin();return {status:'error',reason:'unavailable'};}
export async function updateCapacity(_:ActionState,_form:FormData):Promise<ActionState>{await requireAdmin();return {status:'error',reason:'unavailable'};}
export async function cancelBooking(_:ActionState,form:FormData):Promise<ActionState>{try{const admin=await requireAdmin();const parsed=idSchema.safeParse(form.get('id'));if(!parsed.success)return {status:'error'};const session=await mongoose.startSession();try{await session.withTransaction(async()=>{const booking=await TrialBooking.findOneAndUpdate({_id:parsed.data,status:'booked'},{$set:{status:'cancelled'}},{new:true,session});if(!booking)throw new Error('NO_BOOKING');const slot=await Slot.updateOne({_id:booking.slot,booked:{$gt:0}},{$inc:{booked:-1}},{session});if(!slot.matchedCount)throw new Error('BAD_SLOT');});}finally{await session.endSession();}await audit(admin.id,'booking.cancel',parsed.data);refresh();return {status:'ok'};}catch{return {status:'error'};}}
export async function markMessage(_:ActionState,form:FormData):Promise<ActionState>{try{const admin=await requireAdmin();const v=toggleSchema.safeParse(input(form));if(!v.success)return {status:'error'};const result=await ContactMessage.updateOne({_id:v.data.id},{$set:{read:v.data.enabled==='true'}});if(!result.matchedCount)return {status:'error'};await audit(admin.id,'message.read',v.data.id);refresh();return {status:'ok'};}catch{return {status:'error'};}}
