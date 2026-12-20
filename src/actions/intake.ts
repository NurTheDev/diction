'use server';
import {randomBytes} from 'node:crypto';
import {connectDB} from '@/lib/db';
import {intakeEnabled} from '@/lib/service-status';
import {Admission,ContactMessage} from '@/models/Intake';
import {admissionSchema,contactSchema,trialRequestSchema} from '@/schemas/intake';
import {checkRateLimit} from '@/lib/rate-limit';
import {notify} from '@/lib/mail';
type Result={ok:true;reference:string}|{ok:false;error:'invalid'|'unavailable'|'rate'|'full'|'duplicate'};
const reference=(prefix:string)=>`${prefix}-${new Date().getUTCFullYear()}-${randomBytes(6).toString('hex').toUpperCase()}`;
function normalizedPhone(phone:string){return phone.replace(/^\+?880/,'0');}
export async function submitAdmission(input:unknown):Promise<Result>{if(!intakeEnabled())return {ok:false,error:'unavailable'};const parsed=admissionSchema.safeParse(input);if(!parsed.success)return {ok:false,error:'invalid'};try{await connectDB();if(!await checkRateLimit('admission',5))return {ok:false,error:'rate'};const ref=reference('ADM');await Admission.create({...parsed.data,phone:normalizedPhone(parsed.data.phone),whatsapp:parsed.data.whatsapp?normalizedPhone(parsed.data.whatsapp):'',reference:ref});await notify(ref,parsed.data.email,'admission');return {ok:true,reference:ref};}catch(error){console.error('Admission submission unavailable:',error instanceof Error?error.message:'unknown error');return {ok:false,error:'unavailable'};}}
export type SlotOption={id:string;startAt:string;endAt:string;remaining:number};
export async function listAvailableSlots(_input:unknown):Promise<{ok:true;slots:SlotOption[]}|{ok:false}>{return {ok:true,slots:[]};}
/** No public reservation: staff review this request in Messages before arranging a batch trial. */
export async function submitTrialRequest(input:unknown):Promise<Result>{
  if(!intakeEnabled())return {ok:false,error:'unavailable'};
  const parsed=trialRequestSchema.safeParse(input);
  if(!parsed.success)return {ok:false,error:'invalid'};
  try{
    await connectDB();
    if(!await checkRateLimit('contact',8))return {ok:false,error:'rate'};
    const request=parsed.data,ref=reference('MSG');
    await ContactMessage.create({reference:ref,name:request.studentName,phone:normalizedPhone(request.phone),
      email:'',message:request.note||'Trial request',
      kind:'trial_request',trialGrade:request.grade,trialNote:request.note,consent:request.consent,read:false});
    await notify(ref,undefined,'contact');
    return {ok:true,reference:ref};
  }catch(error){console.error('Trial request unavailable:',error instanceof Error?error.name:'unknown');return {ok:false,error:'unavailable'};}
}

export async function submitBooking(_input:unknown):Promise<Result>{return {ok:false,error:'unavailable'};}
export async function submitContact(input:unknown):Promise<Result>{if(!intakeEnabled())return {ok:false,error:'unavailable'};const parsed=contactSchema.safeParse(input);if(!parsed.success)return {ok:false,error:'invalid'};try{await connectDB();if(!await checkRateLimit('contact',8))return {ok:false,error:'rate'};const ref=reference('MSG');await ContactMessage.create({...parsed.data,phone:parsed.data.phone?normalizedPhone(parsed.data.phone):'',reference:ref});await notify(ref,undefined,'contact');return {ok:true,reference:ref};}catch(error){console.error('Contact submission unavailable:',error instanceof Error?error.message:'unknown error');return {ok:false,error:'unavailable'};}}

export async function trackAdmission(input:unknown):Promise<{ok:true;status:string}|{ok:false;error:'invalid'|'unavailable'|'rate'|'notfound'}>{const {trackingSchema}=await import('@/schemas/intake');const parsed=trackingSchema.safeParse(input);if(!parsed.success)return {ok:false,error:'invalid'};if(!intakeEnabled())return {ok:false,error:'unavailable'};try{await connectDB();if(!await checkRateLimit('tracking',12))return {ok:false,error:'rate'};const item=await Admission.findOne({reference:parsed.data.reference.toUpperCase(),phone:normalizedPhone(parsed.data.phone)}).select('status');if(!item)return {ok:false,error:'notfound'};return {ok:true,status:item.status};}catch{return {ok:false,error:'unavailable'};}}
