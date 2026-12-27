import {z} from 'zod';
import {idSchema} from './admin';
import {normalizePhone} from '@/lib/center/phone';
import {emailSchema} from './recovery';
import {validWeeklySchedule} from '@/lib/leads/trial-batch-rules';
const title=z.string().trim().min(2).max(120);
const subjectAssignments=z.array(z.object({
  subjectBn:z.string().trim().min(2).max(80),
  subjectEn:z.string().trim().min(2).max(80),
  teachers:z.array(idSchema).min(1).max(1000).refine(ids=>new Set(ids).size===ids.length),
})).max(20).default([]);
const batchFields=z.object({titleBn:title,titleEn:title,teachers:z.array(idSchema).min(1).max(1000).refine(ids=>new Set(ids).size===ids.length),subjectAssignments,scheduleBn:z.string().trim().max(200),scheduleEn:z.string().trim().max(200),classGroup:z.union([z.literal(''),idSchema]).default(''),trialWeekdays:z.array(z.coerce.number().int().min(0).max(6)).max(7).default([]),trialStart:z.string().default(''),trialEnd:z.string().default('')});
function validateAssignments(v:{teachers:string[];subjectAssignments:{subjectBn:string;subjectEn:string;teachers:string[]}[];classGroup:string;trialWeekdays:number[];trialStart:string;trialEnd:string},ctx:z.RefinementCtx){
  if(v.trialWeekdays.length||v.trialStart||v.trialEnd){
    if(!v.classGroup||!validWeeklySchedule(v.trialWeekdays,v.trialStart,v.trialEnd))
      ctx.addIssue({code:'custom',path:['trialWeekdays'],message:'Link an active class, select weekdays and a valid start/end time for trial sessions'});
  }
  const selected=new Set(v.teachers),bn=new Set<string>(),en=new Set<string>();
  for(const [i,subject] of v.subjectAssignments.entries()){
    for(const [key,seen] of [['subjectBn',bn],['subjectEn',en]] as const){
      const normalized=subject[key].toLocaleLowerCase().normalize('NFC');
      if(seen.has(normalized))ctx.addIssue({code:'custom',path:['subjectAssignments',i,key],message:'Duplicate subject'});
      seen.add(normalized);
    }
    if(subject.teachers.some(id=>!selected.has(id)))ctx.addIssue({code:'custom',path:['subjectAssignments',i,'teachers'],message:'Subject teachers must belong to the batch'});
  }
}
const day=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v=>{const d=new Date(`${v}T00:00:00Z`);const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Dhaka',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());return !Number.isNaN(d.getTime())&&d.toISOString().slice(0,10)===v&&v<=today;});
export const attendanceEntrySchema=z.object({student:idSchema,batch:idSchema,day,status:z.enum(['present','absent','late'])});

export const optionalEmail=z.union([z.literal(''),emailSchema]).default('');
/** A parent sees a child only when this number is the child's guardian number, so a parent login must have one. */
export const portalPhone=z.string().trim().max(30).default('').transform((value,ctx)=>{
  if(!value)return '';
  const phone=normalizePhone(value);
  if(!phone)ctx.addIssue({code:'custom',message:'Not a mobile number'});
  return phone||'';
});
/** The site makes the first password, so the form never asks for one. `profile` is the website profile this login belongs to. */
export const portalAccountSchema=z.object({name:z.string().trim().min(2).max(120),email:optionalEmail,role:z.enum(['teacher','parent']),phone:portalPhone,profile:z.union([z.literal(''),idSchema]).default('')})
  .refine(v=>v.role!=='parent'||!!v.phone,{path:['phone'],message:'A parent login needs a mobile number'})
  .refine(v=>!!(v.email||v.phone),{path:['email'],message:'Something to sign in with'});

export const editBatchSchema=batchFields.extend({id:idSchema}).superRefine(validateAssignments);
export const removeEnrollmentSchema=z.object({student:idSchema,batch:idSchema});
