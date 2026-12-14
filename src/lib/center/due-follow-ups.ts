import mongoose from 'mongoose';
import {CenterClassGroup,CenterStudent} from '@/models/CenterRecords';
import {CenterDueFollowUp,type DueContact,type DueContactOutcome,type DueFollowUpRecord} from '@/models/CenterDueFollowUp';
import {dhakaDay} from '@/lib/admin/today';
import {liveClassDues,type DueRow} from './dues-query';
import {monthKey} from './dues';
import {applicableContact,dueContactState,validContactInput} from './due-follow-up-rules';

export type DueFollowUpView={outcome:DueContactOutcome;nextDay:string;at:string;note:string;by:string;state:'scheduled'|'today'|'overdue'};
function view(row:DueRow,latest:DueContact|null|undefined,today:string):DueFollowUpView|null{
  if(!latest||!applicableContact(row.months,latest))return null;
  const state=dueContactState(row.months,latest,today);
  if(state==='new')return null;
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

export type DueFollowUpBoardRow={id:string;name:string;studentId:string;total:number;nextDay:string;outcome:DueContactOutcome;state:'today'|'overdue'};
/** Overview and the due-list filter read the same promises, rechecked against live unpaid months. */
export async function dueFollowUpBoard(now=new Date()):Promise<{today:number;overdue:number;rows:DueFollowUpBoardRow[]}>{
  const day=dhakaDay(now);
  const saved=await CenterDueFollowUp.find({nextDay:{$lte:day}}).select('student latest nextDay').sort({nextDay:1,student:1}).limit(5001).lean<DueFollowUpRecord[]>();
  if(saved.length>5000)throw Error('FOLLOW_UP_LIMIT');
  if(!saved.length)return {today:0,overdue:0,rows:[]};
  const students=await CenterStudent.find({_id:{$in:saved.map(item=>item.student)},status:{$in:['active','on_hold']}}).select('classGroup').lean<{_id:mongoose.Types.ObjectId;classGroup:mongoose.Types.ObjectId}[]>();
  const groups=await CenterClassGroup.find({_id:{$in:students.map(row=>row.classGroup)},active:true}).select('_id').lean<{_id:mongoose.Types.ObjectId}[]>();
  const validGroups=new Set(groups.map(group=>String(group._id)));
  const byGroup=new Map<string,DueRow>();
  for(const group of validGroups){
    const dues=await liveClassDues(group,now);
    for(const row of dues.rows)byGroup.set(String(row.student._id),row);
  }
  const rows:DueFollowUpBoardRow[]=[];
  for(const item of saved){
    const row=byGroup.get(String(item.student));
    const contact=row&&view(row,item.latest,day);
    if(!row||!contact||contact.state==='scheduled')continue;
    rows.push({id:String(item.student),name:row.student.name.bn,studentId:row.student.studentId,
      total:row.total,nextDay:contact.nextDay,outcome:contact.outcome,state:contact.state});
  }
  return {today:rows.filter(row=>row.state==='today').length,overdue:rows.filter(row=>row.state==='overdue').length,rows};
}
