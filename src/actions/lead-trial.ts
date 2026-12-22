'use server';
import {createHash,randomBytes} from 'node:crypto';
import mongoose from 'mongoose';
import {revalidatePath} from 'next/cache';
import {getTranslations} from 'next-intl/server';
import {getArchiver} from '@/lib/admin/guard';
import {checkRateLimit} from '@/lib/rate-limit';
import {dhakaDay} from '@/lib/admin/today';
import {audit} from '@/lib/admin/helpers';
import {Lead} from '@/models/Lead';
import {reopenTrial,startTrial,type TrialRefusal} from '@/lib/leads/trial-program';
import {LeadTrial} from '@/models/LeadTrial';
import {feedbackText,dayWord,OPEN_TRIAL} from '@/lib/leads/trial-program-rules';

export type TrialState={status:'idle'|'ok'|'error';code?:TrialRefusal|'rate';link?:string};
const bad=(code:NonNullable<TrialState['code']>):TrialState=>({status:'error',code});
const ok:TrialState={status:'ok'};
const hash=(token:string)=>createHash('sha256').update(token).digest('hex');
const id=(value:unknown)=>mongoose.isValidObjectId(value);
const text=(form:FormData,key:string)=>String(form.get(key)||'').trim();
const refresh=(lead:string)=>{for(const locale of ['bn','en']){revalidatePath(`/${locale}/admin/leads`);revalidatePath(`/${locale}/admin/leads/${lead}`);revalidatePath(`/${locale}/admin/leads/${lead}/trial`);revalidatePath(`/${locale}/admin/students`)}};

export async function startLeadTrial(_:TrialState,form:FormData):Promise<TrialState>{
  const user=await getArchiver();if(!user)return bad('missing');
  const days=form.getAll('day').map(String),lead=text(form,'lead');
  const t=await getTranslations('trialProgram');
  const result=await startTrial({lead,classGroup:text(form,'classGroup'),batch:text(form,'batch'),days},user.id,t('scheduleNote',{count:days.length}));
  if(!result.ok)return bad(result.code);
  refresh(lead);return ok;
}

export async function recordTrialDay(_:TrialState,form:FormData):Promise<TrialState>{
  const user=await getArchiver();if(!user)return bad('missing');
  const lead=text(form,'lead'),date=text(form,'date'),presence=text(form,'present'),liked=text(form,'liked'),comment=text(form,'comment');
  if(!id(lead)||!dayWord.safeParse(date).success||date>dhakaDay()||!['yes','no'].includes(presence)||!['','yes','no'].includes(liked)||liked&&presence!=='yes'||!feedbackText.safeParse(comment).success||liked==='no'&&comment.length<3)return bad('invalid');
  try{
    const source=await Lead.findById(lead).select('trialProgram').lean<{trialProgram:unknown}|null>();
    if(!source?.trialProgram)return bad('changed');
    const patch:Record<string,unknown>={'days.$.present':presence==='yes'};
    if(liked)patch['days.$.staffFeedback']={liked:liked==='yes',comment,respondent:'staff',at:new Date(),by:user.id};
    // Keep both feedback channels even if staff later corrects attendance to absent: the historical
    // response remains visible, but it no longer counts toward the final positive decision.
    const result=await LeadTrial.updateOne({_id:source.trialProgram,lead,status:{$in:OPEN_TRIAL},days:{$elemMatch:{date}}},{$set:patch},{runValidators:true});
    if(result.matchedCount!==1)return bad('changed');
    await audit(user.id,'lead.trial.day',lead);refresh(lead);return ok;
  }catch{return bad('unavailable')}
}

export async function issueTrialFeedbackLink(_:TrialState,form:FormData):Promise<TrialState>{
  const user=await getArchiver();if(!user)return bad('missing');
  const lead=text(form,'lead'),locale=text(form,'locale')==='en'?'en':'bn';if(!id(lead))return bad('invalid');
  const token=randomBytes(32).toString('base64url');
  try{
    const trial=await LeadTrial.findOne({lead,status:{$in:OPEN_TRIAL}}).select('days.date').lean<{_id:unknown;days:{date:string}[]}|null>();
    if(!trial||!await Lead.exists({_id:lead,trialProgram:trial._id}))return bad('changed');
    const expiresAt=new Date(Math.max(Date.parse(`${trial.days.at(-1)!.date}T23:59:59Z`),Date.now())+7*86400000);
    const changed=await LeadTrial.updateOne({_id:trial._id,lead,status:{$in:OPEN_TRIAL}},{$set:{feedbackTokenHash:hash(token),feedbackExpiresAt:expiresAt}});
    if(!changed.matchedCount)return bad('changed');
    await audit(user.id,'lead.trial.feedback-link',lead);return {status:'ok',link:`/${locale}/trial-feedback/${token}`};
  }catch{return bad('unavailable')}
}

export async function submitTrialFeedback(_:TrialState,form:FormData):Promise<TrialState>{
  const token=text(form,'token'),date=text(form,'date'),respondent=text(form,'respondent'),liked=text(form,'liked'),comment=text(form,'comment');
  if(!/^[\w-]{43}$/.test(token)||!dayWord.safeParse(date).success||date>dhakaDay()||!['student','guardian'].includes(respondent)||!['yes','no'].includes(liked)||!feedbackText.safeParse(comment).success||liked==='no'&&comment.length<3)return bad('invalid');
  try{
    if(!await checkRateLimit('trial-feedback',15))return bad('rate');
    const trial=await LeadTrial.findOne({feedbackTokenHash:hash(token),feedbackExpiresAt:{$gt:new Date()},status:{$in:OPEN_TRIAL}}).select('lead').lean<{_id:unknown;lead:unknown}|null>();
    if(!trial||!await Lead.exists({_id:trial.lead,trialProgram:trial._id}))return bad('changed');
    const result=await LeadTrial.findOneAndUpdate({feedbackTokenHash:hash(token),feedbackExpiresAt:{$gt:new Date()},status:{$in:OPEN_TRIAL},days:{$elemMatch:{date,present:true,selfFeedback:null}}},
      {$set:{'days.$.selfFeedback':{liked:liked==='yes',respondent,comment,at:new Date()}}},{runValidators:true,new:true}).select('lead').lean<{lead:unknown}|null>();
    if(!result)return bad('changed');
    refresh(String(result.lead));return ok;
  }catch{return bad('unavailable')}
}

/** "Open trial again" on a declined trial. Declining goes through `markLeadNotInterested`, like every other close. */
export async function reopenLeadTrial(_:TrialState,form:FormData):Promise<TrialState>{
  const user=await getArchiver();if(!user)return bad('missing');
  const lead=text(form,'lead'),t=await getTranslations('trialProgram');
  const result=await reopenTrial(lead,user.id,t('reopenNote'));
  if(!result.ok)return bad(result.code);
  refresh(lead);return ok;
}
