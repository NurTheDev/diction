import 'server-only';
import mongoose from 'mongoose';
import {audit} from '@/lib/admin/helpers';
import {dhakaDay} from '@/lib/admin/today';
import {Batch} from '@/models/Academic';
import {CenterClassGroup} from '@/models/CenterRecords';
import {Lead} from '@/models/Lead';
import {LeadTrial} from '@/models/LeadTrial';
import {validBatchTrialDates,validWeeklySchedule} from './trial-batch-rules';
import {DEFAULT_TRIAL_DAYS,MAX_TRIAL_DAYS,nextClassDays,trialDays,validTrialDates} from './trial-program-rules';
import {classDaysOff} from '@/lib/exam-routine/clash-data';

/** Each word has its own sentence under `trialProgram.errors`. */
export type TrialRefusal='invalid'|'missing'|'changed'|'unavailable'|'classClosed'|'past'|'hasTrial'|'batchDay'|'full';
export type TrialWrite={ok:true}|{ok:false,code:TrialRefusal};
class Refused extends Error{constructor(readonly code:TrialRefusal){super(code)}}
const refused=(error:unknown):TrialWrite=>({ok:false,code:error instanceof Refused?error.code
  :(error as {code?:number}).code===11000?'hasTrial':'unavailable'});
const isId=(value:string)=>mongoose.isValidObjectId(value);

/** Dates staff picked: real, in order, not past, at most a year ahead. */
function checkDates(days:string[],today:string):void{
  if(!trialDays.safeParse(days).success)throw new Refused('invalid');
  if(days[0]<today)throw new Refused('past');
  if(!validTrialDates(days,today))throw new Refused('invalid');
}

type TrialBatch={_id:unknown;trialWeekdays?:number[];trialStart?:string;trialEnd?:string};

/** The class staff chose is the truth; a batch is optional, and the class's only running batch is used by itself. */
export async function startTrial(input:{lead:string;classGroup:string;batch:string;days:string[]},actorId:string,note:string,now:Date=new Date()):Promise<TrialWrite>{
  if(!isId(input.lead)||!isId(input.classGroup)||input.batch&&!isId(input.batch))return {ok:false,code:'invalid'};
  const today=dhakaDay(now),session=await mongoose.startSession();
  try{
    checkDates(input.days,today);
    await LeadTrial.init();
    await session.withTransaction(async()=>{
      const free={_id:input.lead,student:null,admission:null,trialBooking:null,trialProgram:null};
      if(await LeadTrial.exists({lead:input.lead}).session(session))throw new Refused('hasTrial');
      if(!await Lead.exists(free).session(session))throw new Refused('changed');
      if(!await CenterClassGroup.exists({_id:input.classGroup,active:true}).session(session))throw new Refused('classClosed');
      const batches=await Batch.find({classGroup:input.classGroup,active:true,...(input.batch?{_id:input.batch}:{})})
        .select('trialWeekdays trialStart trialEnd').limit(2).session(session).lean<TrialBatch[]>();
      if(input.batch&&!batches.length)throw new Refused('changed');
      const batch=batches.length===1?batches[0]:null;
      const timed=!!batch&&validWeeklySchedule(batch.trialWeekdays,batch.trialStart,batch.trialEnd);
      if(timed&&!validBatchTrialDates(input.days,batch.trialWeekdays!,today))throw new Refused('batchDay');
      const [program]=await LeadTrial.create([{lead:input.lead,classGroup:input.classGroup,batch:batch?._id??null,
        trialStart:batch?.trialStart||'',trialEnd:batch?.trialEnd||'',days:input.days.map(date=>({date,present:null})),createdBy:actorId}],{session});
      const moved=await Lead.updateOne(free,{$set:{status:'trial_booked',trialProgram:program._id},
        $push:{notes:{at:now,by:actorId,text:note,outcome:'interested'}}},{session,runValidators:true});
      if(moved.matchedCount!==1)throw new Refused('changed');
    });
    await audit(actorId,'lead.trial.schedule',input.lead);
    return {ok:true};
  }catch(error){return refused(error)}finally{await session.endSession()}
}

/** The next class dates of one trial's own class or batch, after the dates it already has. */
async function moreDays(trial:{classGroup:unknown;batch:unknown;days:{date:string}[]},today:string):Promise<string[]>{
  const classId=String(trial.classGroup);
  const [batch,off]=await Promise.all([
    trial.batch?Batch.findOne({_id:trial.batch,active:true}).select('trialWeekdays trialStart trialEnd').lean<TrialBatch|null>():null,
    classDaysOff([classId],today)]);
  const weekdays=batch&&validWeeklySchedule(batch.trialWeekdays,batch.trialStart,batch.trialEnd)?batch.trialWeekdays:undefined;
  const {offDays,holidays}=off.get(classId)!;
  return nextClassDays({from:today,count:DEFAULT_TRIAL_DAYS,weekdays,offDays:weekdays?[]:offDays,holidays:[...holidays,...trial.days.map(day=>day.date)]});
}

/** A family that said no comes back: the same trial opens again with new dates. Old days and feedback stay. */
export async function reopenTrial(lead:string,actorId:string,note:string,now:Date=new Date()):Promise<TrialWrite>{
  if(!isId(lead))return {ok:false,code:'invalid'};
  const session=await mongoose.startSession();
  try{
    const closed={lead,status:'declined',student:null};
    const trial=await LeadTrial.findOne(closed).select('classGroup batch days.date').lean<{_id:unknown;classGroup:unknown;batch:unknown;days:{date:string}[]}|null>();
    if(!trial)throw new Refused('changed');
    if(!await CenterClassGroup.exists({_id:trial.classGroup,active:true}))throw new Refused('classClosed');
    const days=(await moreDays(trial,dhakaDay(now))).slice(0,MAX_TRIAL_DAYS-trial.days.length);
    if(!days.length)throw new Refused('full');
    await session.withTransaction(async()=>{
      const opened=await LeadTrial.updateOne({_id:trial._id,...closed},{$set:{status:'active',decisionReason:''},
        $push:{days:{$each:days.map(date=>({date,present:null})),$sort:{date:1}}}},{session,runValidators:true});
      const moved=await Lead.updateOne({_id:lead,student:null,admission:null,trialProgram:trial._id},{$set:{status:'trial_booked'},
        $push:{notes:{at:now,by:actorId,text:note,outcome:'interested'}}},{session,runValidators:true});
      if(opened.matchedCount!==1||moved.matchedCount!==1)throw new Refused('changed');
    });
    await audit(actorId,'lead.trial.reopen',lead);
    return {ok:true};
  }catch(error){return refused(error)}finally{await session.endSession()}
}
