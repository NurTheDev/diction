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
import {CenterClassGroup} from '@/models/CenterRecords';
import {Batch} from '@/models/Academic';
import {batchMatchesClass,validBatchTrialDates,validWeeklySchedule} from '@/lib/leads/trial-batch-rules';
import {LeadTrial} from '@/models/LeadTrial';
import {feedbackText,readyForEnrollment,dayWord,trialGroupGrade} from '@/lib/leads/trial-program-rules';

export type TrialState={status:'idle'|'ok'|'error';code?:'invalid'|'missing'|'changed'|'incomplete'|'unavailable'|'rate';link?:string};
const bad=(code:NonNullable<TrialState['code']>):TrialState=>({status:'error',code});
const ok:TrialState={status:'ok'};
const hash=(token:string)=>createHash('sha256').update(token).digest('hex');
const id=(value:unknown)=>mongoose.isValidObjectId(value);
const text=(form:FormData,key:string)=>String(form.get(key)||'').trim();
const refresh=(lead:string)=>{for(const locale of ['bn','en']){revalidatePath(`/${locale}/admin/leads`);revalidatePath(`/${locale}/admin/leads/${lead}`);revalidatePath(`/${locale}/admin/leads/${lead}/trial`);revalidatePath(`/${locale}/admin/students`)}};

export async function startLeadTrial(_:TrialState,form:FormData):Promise<TrialState>{
  const user=await getArchiver();if(!user)return bad('missing');
  const lead=text(form,'lead'),batchId=text(form,'batch'),classId=text(form,'classGroup');const days=form.getAll('day').map(String);
  if(!id(lead)||!id(batchId)||!id(classId))return bad('invalid');
  await LeadTrial.init();
  const t=await getTranslations('trialProgram');
  const session=await mongoose.startSession();
  try{
    await session.withTransaction(async()=>{
      const row=await Lead.findOne({_id:lead,student:null,admission:null,trialBooking:null,trialProgram:null}).session(session).select('studentName leadId classGroup classLabel').lean<{classGroup:number|null;classLabel:string}|null>();
      if(!row||await LeadTrial.exists({lead}).session(session))throw Error('changed');
      const batch=await Batch.findOne({_id:batchId,active:true}).session(session)
        .select('classGroup grade trialWeekdays trialStart trialEnd').lean<{
          classGroup:unknown;grade:string;trialWeekdays:number[];trialStart:string;trialEnd:string
        }|null>();
      if(!batch?.classGroup||String(batch.classGroup)!==classId||!validWeeklySchedule(batch.trialWeekdays,batch.trialStart,batch.trialEnd)||
        !validBatchTrialDates(days,batch.trialWeekdays,dhakaDay()))throw Error('changed');
      const group=await CenterClassGroup.findOne({_id:batch.classGroup,active:true}).session(session)
        .select('name active').lean<{name:{bn:string;en:string};active:boolean}|null>();
      const grade=row.classGroup??trialGroupGrade({bn:row.classLabel||'',en:''});
      if(!batchMatchesClass(batch.grade,group)||grade!==null&&Number(batch.grade)!==grade)throw Error('changed');
      const [program]=await LeadTrial.create([{lead,classGroup:batch.classGroup,batch:batchId,
        trialStart:batch.trialStart,trialEnd:batch.trialEnd,
        days:days.map(date=>({date,present:null})),createdBy:user.id}],{session});
      const changed=await Lead.updateOne({_id:lead,student:null,admission:null,trialBooking:null,trialProgram:null},{$set:{status:'trial_booked',trialProgram:program._id},$push:{notes:{at:new Date(),by:user.id,text:t('scheduleNote',{count:days.length}),outcome:'interested'}}},{session,runValidators:true});
      if(changed.matchedCount!==1)throw Error('changed');
    });
    await audit(user.id,'lead.trial.schedule',lead);refresh(lead);return ok;
  }catch(e){return bad((e as Error).message==='changed'||(e as {code?:number}).code===11000?'changed':'unavailable')}finally{await session.endSession()}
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
    const result=await LeadTrial.updateOne({_id:source.trialProgram,lead,status:'active',days:{$elemMatch:{date}}},{$set:patch},{runValidators:true});
    if(result.matchedCount!==1)return bad('changed');
    await audit(user.id,'lead.trial.day',lead);refresh(lead);return ok;
  }catch{return bad('unavailable')}
}

export async function issueTrialFeedbackLink(_:TrialState,form:FormData):Promise<TrialState>{
  const user=await getArchiver();if(!user)return bad('missing');
  const lead=text(form,'lead'),locale=text(form,'locale')==='en'?'en':'bn';if(!id(lead))return bad('invalid');
  const token=randomBytes(32).toString('base64url');
  try{
    const trial=await LeadTrial.findOne({lead,status:'active'}).select('days.date').lean<{_id:unknown;days:{date:string}[]}|null>();
    if(!trial||!await Lead.exists({_id:lead,trialProgram:trial._id}))return bad('changed');
    const expiresAt=new Date(Math.max(Date.parse(`${trial.days.at(-1)!.date}T23:59:59Z`),Date.now())+7*86400000);
    const changed=await LeadTrial.updateOne({_id:trial._id,lead,status:'active'},{$set:{feedbackTokenHash:hash(token),feedbackExpiresAt:expiresAt}});
    if(!changed.matchedCount)return bad('changed');
    await audit(user.id,'lead.trial.feedback-link',lead);return {status:'ok',link:`/${locale}/trial-feedback/${token}`};
  }catch{return bad('unavailable')}
}

export async function submitTrialFeedback(_:TrialState,form:FormData):Promise<TrialState>{
  const token=text(form,'token'),date=text(form,'date'),respondent=text(form,'respondent'),liked=text(form,'liked'),comment=text(form,'comment');
  if(!/^[\w-]{43}$/.test(token)||!dayWord.safeParse(date).success||date>dhakaDay()||!['student','guardian'].includes(respondent)||!['yes','no'].includes(liked)||!feedbackText.safeParse(comment).success||liked==='no'&&comment.length<3)return bad('invalid');
  try{
    if(!await checkRateLimit('trial-feedback',15))return bad('rate');
    const trial=await LeadTrial.findOne({feedbackTokenHash:hash(token),feedbackExpiresAt:{$gt:new Date()},status:'active'}).select('lead').lean<{_id:unknown;lead:unknown}|null>();
    if(!trial||!await Lead.exists({_id:trial.lead,trialProgram:trial._id}))return bad('changed');
    const result=await LeadTrial.findOneAndUpdate({feedbackTokenHash:hash(token),feedbackExpiresAt:{$gt:new Date()},status:'active',days:{$elemMatch:{date,present:true,selfFeedback:null}}},
      {$set:{'days.$.selfFeedback':{liked:liked==='yes',respondent,comment,at:new Date()}}},{runValidators:true,new:true}).select('lead').lean<{lead:unknown}|null>();
    if(!result)return bad('changed');
    refresh(String(result.lead));return ok;
  }catch{return bad('unavailable')}
}

export async function decideLeadTrial(_:TrialState,form:FormData):Promise<TrialState>{
  const user=await getArchiver();if(!user)return bad('missing');
  const lead=text(form,'lead'),decision=text(form,'decision'),reason=text(form,'reason');
  if(!id(lead)||!['ready','declined'].includes(decision)||!feedbackText.safeParse(reason).success||decision==='declined'&&reason.length<3)return bad('invalid');
  const t=await getTranslations('trialProgram');
  const session=await mongoose.startSession();
  try{
    await session.withTransaction(async()=>{
      const trial=await LeadTrial.findOne({lead,status:'active'}).session(session).select('days');
      const source=await Lead.findOne({_id:lead,student:null,trialProgram:trial?._id}).session(session).select('leadId');
      if(!trial||!source)throw Error('changed');
      if(decision==='ready'&&!readyForEnrollment(trial.days,dhakaDay()))throw Error('INCOMPLETE');
      const updated=await LeadTrial.updateOne({_id:trial._id,status:'active'},{$set:{status:decision,decisionReason:reason,feedbackTokenHash:'',feedbackExpiresAt:null}},{session});
      if(updated.matchedCount!==1)throw Error('changed');
      const changed=await Lead.updateOne({_id:lead,student:null,trialProgram:trial._id},{$set:{status:decision==='ready'?'interested':'not_interested'},$push:{notes:{at:new Date(),by:user.id,text:reason||t('readyNote'),outcome:decision==='ready'?'interested':'not_interested'}}},{session,runValidators:true});
      if(changed.matchedCount!==1)throw Error('changed');
    });
    await audit(user.id,`lead.trial.${decision}`,lead);refresh(lead);return ok;
  }catch(e){return bad((e as Error).message==='INCOMPLETE'?'incomplete':(e as Error).message==='changed'?'changed':'unavailable')}finally{await session.endSession()}
}
