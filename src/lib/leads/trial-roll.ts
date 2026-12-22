import 'server-only';
import mongoose from 'mongoose';
import {audit} from '@/lib/admin/helpers';
import {dhakaDay} from '@/lib/admin/today';
import {rollDayAllowed} from '@/lib/attendance/rules';
import type {ProgressScope} from '@/lib/progress/data';
import {Lead} from '@/models/Lead';
import {LeadTrial} from '@/models/LeadTrial';
import {MAX_TRIAL_DAYS,OPEN_TRIAL} from './trial-program-rules';

/** `dayNumber` is null on a day that was not planned. No phone number: teachers read this too. */
export type TrialRollRow={id:string;name:string;dayNumber:number|null;total:number;mark:boolean|null};
type Row={_id:unknown;lead:unknown;days:{date:string;present:boolean|null}[]};

/** A trial student is expected from the first planned day until a week after the last one. */
const LATE_DAYS=7;
const addDays=(day:string,by:number)=>new Date(Date.parse(`${day}T00:00:00Z`)+by*86400000).toISOString().slice(0,10);
const inWindow=(row:Row,day:string)=>!!row.days.length&&row.days[0].date<=day&&day<=addDays(row.days.at(-1)!.date,LATE_DAYS);

export async function trialsForClass(classId:string,day:string):Promise<TrialRollRow[]>{
  if(!mongoose.isValidObjectId(classId))return [];
  const rows=(await LeadTrial.find({classGroup:classId,status:{$in:OPEN_TRIAL},'days.0.date':{$lte:day}})
    .select('lead days.date days.present').limit(300).lean<Row[]>()).filter(row=>inWindow(row,day));
  if(!rows.length)return [];
  const people=new Map((await Lead.find({_id:{$in:rows.map(row=>row.lead)},student:null}).select('studentName').lean<{_id:unknown;studentName:string}[]>())
    .map(lead=>[String(lead._id),lead.studentName]));
  return rows.filter(row=>people.has(String(row.lead))).map(row=>{
    const at=row.days.findIndex(item=>item.date===day);
    return {id:String(row._id),name:people.get(String(row.lead))!,dayNumber:at<0?null:at+1,total:row.days.length,mark:at<0?null:row.days[at].present??null};
  }).sort((a,b)=>a.name.localeCompare(b.name));
}

export type TrialMarkResult={ok:true;lead:string}|{ok:false;code:'UNAUTHORIZED'|'DAY'|'CLASS'};
/** Who may take a roll: the office (all classes) and a teacher (only the classes they teach). */
const ROLL_ROLES=['superadmin','admin','staff','teacher'];

/**
 * One tap on a trial student. The mark stays on the trial itself: CenterAttendance feeds progress reports,
 * dropout warnings and parent messages, and a visitor is not a student yet.
 */
export async function markTrial(scope:ProgressScope|null,input:{section:string;trialId:string;classId:string;day:string;present:boolean},now:Date=new Date()):Promise<TrialMarkResult>{
  if(!scope||!ROLL_ROLES.includes(scope.role)||(scope.role==='teacher')!==(input.section==='teacher')
    ||scope.classes!==null&&!scope.classes.includes(input.classId))return {ok:false,code:'UNAUTHORIZED'};
  if(!rollDayAllowed(input.day,dhakaDay(now),scope.role))return {ok:false,code:'DAY'};
  if(!mongoose.isValidObjectId(input.trialId)||!mongoose.isValidObjectId(input.classId))return {ok:false,code:'CLASS'};
  const open={_id:input.trialId,classGroup:input.classId,status:{$in:OPEN_TRIAL},student:null};
  const row=await LeadTrial.findOne(open).select('lead days.date days.present').lean<Row|null>();
  if(!row||!inWindow(row,input.day)||!await Lead.exists({_id:row.lead,trialProgram:row._id}))return {ok:false,code:'CLASS'};
  const mark=()=>LeadTrial.updateOne({...open,days:{$elemMatch:{date:input.day}}},{$set:{'days.$.present':input.present}},{runValidators:true});
  let saved=await mark();
  if(!saved.matchedCount){
    // The student came on another date. The filter lets only one of two quick taps add the day.
    saved=await LeadTrial.updateOne({...open,'days.date':{$ne:input.day},[`days.${MAX_TRIAL_DAYS-1}`]:{$exists:false}},
      {$push:{days:{$each:[{date:input.day,present:input.present}],$sort:{date:1}}}},{runValidators:true});
    if(!saved.matchedCount)saved=await mark();
  }
  if(!saved.matchedCount)return {ok:false,code:'CLASS'};
  await audit(scope.userId,'lead.trial.day',String(row.lead));
  return {ok:true,lead:String(row.lead)};
}
