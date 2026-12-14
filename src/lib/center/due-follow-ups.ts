import mongoose from 'mongoose';
import {CenterClassGroup,CenterStudent} from '@/models/CenterRecords';
import {CenterDueFollowUp,type DueContact,type DueContactOutcome,type DueFollowUpRecord} from '@/models/CenterDueFollowUp';
import {dhakaDay} from '@/lib/admin/today';
import {liveClassDues,type DueRow} from './dues-query';
import {monthKey} from './dues';
import {dueContactState,validContactInput} from './due-follow-up-rules';

export type DueFollowUpView={outcome:DueContactOutcome;nextDay:string;at:string;note:string;by:string;state:'new'|'scheduled'|'today'|'overdue'};
function view(row:DueRow,latest:DueContact|null|undefined,today:string):DueFollowUpView|null{
  if(!latest)return null;
  // A previous month's settled contact still matters as context, even when this is new debt.
  const state=dueContactState(row.months,latest,today);
  return {outcome:latest.outcome,nextDay:latest.nextDay,at:latest.at.toISOString(),note:latest.note,by:String(latest.by),state};
}

/** One read for the visible page. Fully paid, waived or removed students cannot retain an active prompt. */
export async function followUpsForDueRows(rows:readonly DueRow[],today=dhakaDay()):Promise<Map<string,DueFollowUpView>>{
  const result=new Map<string,DueFollowUpView>();
  if(!rows.length)return result;
  const found=await CenterDueFollowUp.find({student:{$in:rows.map(row=>row.student._id)}}).select('student latest').lean<DueFollowUpRecord[]>();
  const byStudent=new Map(rows.map(row=>[String(row.student._id),row]));
  for(const item of found){const row=byStudent.get(String(item.student));const current=row&&view(row,item.latest,today);if(row&&current)result.set(String(item.student),current)}
  return result;
}

/** Only recorded staff contact; it cannot create, settle or change a monthly fee. */
export async function saveDueContact(input:{studentId:string;actorId:string;outcome:string;nextDay:string;note:string},now=new Date()):Promise<'ok'|'invalid'|'not_due'> {
  const today=dhakaDay(now),note=input.note.trim();
  if(!mongoose.isValidObjectId(input.studentId)||!mongoose.isValidObjectId(input.actorId)||
    !validContactInput(input.outcome,input.nextDay,note,today))return 'invalid';
  const student=await CenterStudent.findOne({_id:input.studentId,status:{$in:['active','on_hold']}}).select('classGroup').lean<{classGroup:mongoose.Types.ObjectId}|null>();
  if(!student||!await CenterClassGroup.exists({_id:student.classGroup,active:true}))return 'not_due';
  const dues=await liveClassDues(String(student.classGroup),now);
  const row=dues.rows.find(item=>String(item.student._id)===input.studentId);
  if(!row)return 'not_due';
  const latest:DueContact={at:now,by:new mongoose.Types.ObjectId(input.actorId),outcome:input.outcome,
    nextDay:input.nextDay,note,months:row.months.map(month=>monthKey(month.year,month.month))};
  await CenterDueFollowUp.init();
  await CenterDueFollowUp.updateOne({student:row.student._id},{
    $set:{latest,nextDay:input.nextDay},$setOnInsert:{student:row.student._id},
    $push:{history:{$each:[latest],$slice:-30}},
  },{upsert:true,runValidators:true});
  return 'ok';
}

export type DueFollowUpBoardRow={id:string;name:string;studentId:string;guardianPhone:string;total:number;nextDay:string;outcome:DueContactOutcome|null;state:'new'|'today'|'overdue';contact:DueFollowUpView|null};
/** Overview and the dues-list filter show the same live, owed work: never-contacted
 * students and reminders due now. A future contact defers only its own unpaid months. */
export async function dueFollowUpBoard(now=new Date()):Promise<{newCount:number;today:number;overdue:number;rows:DueFollowUpBoardRow[]}>{
  const day=dhakaDay(now);
  const groups=await CenterClassGroup.find({active:true}).select('_id').sort({_id:1}).limit(201).lean<{_id:mongoose.Types.ObjectId}[]>();
  if(groups.length>200)throw Error('FOLLOW_UP_GROUP_LIMIT');
  const dueRows:DueRow[]=[];
  for(const group of groups){
    const dues=await liveClassDues(String(group._id),now);
    dueRows.push(...dues.rows);
    if(dueRows.length>5000)throw Error('FOLLOW_UP_LIMIT');
  }
  const contacts=await followUpsForDueRows(dueRows,day);
  const rows:DueFollowUpBoardRow[]=[];
  for(const row of dueRows){
    const contact=contacts.get(String(row.student._id));
    if(contact?.state==='scheduled')continue;
    rows.push({id:String(row.student._id),name:row.student.name.bn,studentId:row.student.studentId,
      guardianPhone:row.student.guardianPhone||'',total:row.total,
      nextDay:contact?.state==='today'||contact?.state==='overdue'?contact.nextDay:'',
      outcome:contact?.state==='today'||contact?.state==='overdue'?contact.outcome:null,
      state:contact?.state==='today'||contact?.state==='overdue'?contact.state:'new',contact:contact||null});
  }
  const rank={overdue:0,today:1,new:2};
  rows.sort((a,b)=>rank[a.state]-rank[b.state]||a.nextDay.localeCompare(b.nextDay)||a.name.localeCompare(b.name));
  return {newCount:rows.filter(row=>row.state==='new').length,
    today:rows.filter(row=>row.state==='today').length,
    overdue:rows.filter(row=>row.state==='overdue').length,rows};
}
