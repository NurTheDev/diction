import mongoose from 'mongoose';
import {CenterClassGroup,CenterStudent} from '@/models/CenterRecords';
import {CenterDueFollowUp,type DueContact,type DueContactOutcome,type DueFollowUpRecord} from '@/models/CenterDueFollowUp';
import {dhakaDay} from '@/lib/admin/today';
import {liveClassDues,type DueRow} from './dues-query';
import {monthKey} from './dues';
import {dueContactState,validContactInput} from './due-follow-up-rules';
import {normalizePhone} from './phone';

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

/** One manually recorded conversation can cover explicitly selected students at the
 * same validated guardian number. Recheck every selection and every live balance in
 * one transaction; a changed phone or paid student cannot produce a partial log. */
export async function saveDueFamilyContact(input:{studentIds:string[];actorId:string;outcome:string;nextDay:string;note:string},now=new Date()):Promise<'ok'|'invalid'|'not_due'>{
  const ids=input.studentIds,note=input.note.trim(),outcome=input.outcome;
  if(!ids.length||ids.length>25||new Set(ids).size!==ids.length||
    !ids.every(id=>mongoose.isValidObjectId(id))||!mongoose.isValidObjectId(input.actorId)||
    !validContactInput(outcome,input.nextDay,note,dhakaDay(now)))return 'invalid';
  await CenterDueFollowUp.init();
  const session=await mongoose.startSession();
  try{
    return await session.withTransaction(async()=>{
      type Candidate={_id:mongoose.Types.ObjectId;classGroup:mongoose.Types.ObjectId;guardianPhone:string};
      const students=await CenterStudent.find({_id:{$in:ids},status:{$in:['active','on_hold']}})
        .select('classGroup guardianPhone').session(session).lean<Candidate[]>();
      if(students.length!==ids.length)return 'not_due' as const;
      const phone=normalizePhone(students[0].guardianPhone||'');
      if(!phone||students.some(student=>normalizePhone(student.guardianPhone||'')!==phone))return 'invalid' as const;
      const groups=[...new Set(students.map(student=>String(student.classGroup)))];
      if(await CenterClassGroup.countDocuments({_id:{$in:groups},active:true}).session(session)!==groups.length)return 'not_due' as const;
      const byId=new Map<string,DueRow>();
      for(const group of groups){
        const dues=await liveClassDues(group,now,session);
        for(const row of dues.rows)byId.set(String(row.student._id),row);
      }
      if(ids.some(id=>!byId.has(id)))return 'not_due' as const;
      for(const id of ids){
        const row=byId.get(id)!;
        const latest:DueContact={at:now,by:new mongoose.Types.ObjectId(input.actorId),outcome,
          nextDay:input.nextDay,note,months:row.months.map(month=>monthKey(month.year,month.month))};
        await CenterDueFollowUp.updateOne({student:row.student._id},{
          $set:{latest,nextDay:input.nextDay},$setOnInsert:{student:row.student._id},
          $push:{history:{$each:[latest],$slice:-30}},
        },{upsert:true,runValidators:true,session});
      }
      return 'ok' as const;
    }) as 'ok'|'invalid'|'not_due';
  }finally{await session.endSession()}
}

export type DueFollowUpBoardPerson={id:string;name:string;studentId:string;guardianPhone:string;total:number;nextDay:string;outcome:DueContactOutcome|null;state:'new'|'today'|'overdue'|'scheduled';contact:DueFollowUpView|null};
export type DueFollowUpBoardRow=DueFollowUpBoardPerson&{state:'new'|'today'|'overdue'};
/** Same per-student live state on the Overview and the full calling worklist. */
export function dueFollowUpPerson(row:DueRow,contact:DueFollowUpView|null):DueFollowUpBoardPerson{
  const state=contact?.state||'new';
  return {id:String(row.student._id),name:row.student.name.bn,studentId:row.student.studentId,
    guardianPhone:row.student.guardianPhone||'',total:row.total,
    nextDay:state==='new'?'':contact!.nextDay,outcome:state==='new'?null:contact!.outcome,
    state,contact};
}
export type DueFollowUpFamily={key:string;guardianPhone:string;members:DueFollowUpBoardPerson[];dueCount:number;total:number};
/** Keep uncallable debts visible for correction, but never treat them as phone calls. */
export function partitionDueCallingFamilies(families:readonly DueFollowUpFamily[]):{
  callable:DueFollowUpFamily[];needsPhone:DueFollowUpFamily[]}{
  const callable:DueFollowUpFamily[]=[],needsPhone:DueFollowUpFamily[]=[];
  for(const family of families)(normalizePhone(family.guardianPhone)?callable:needsPhone).push(family);
  return {callable,needsPhone};
}
const rank={overdue:0,today:1,new:2,scheduled:3};
/** Share a card only for a valid, identical guardian number. No number or an invalid
 * number never groups unrelated students; a scheduled sibling is shown for context
 * only when someone else at that number actually needs a call today. */
export function groupDueFollowUps(people:readonly DueFollowUpBoardPerson[]):DueFollowUpFamily[]{
  const byNumber=new Map<string,DueFollowUpFamily>();
  for(const person of people){
    const phone=normalizePhone(person.guardianPhone||'');
    const key=phone?`phone:${phone}`:`student:${person.id}`;
    let group=byNumber.get(key);
    if(!group){group={key,guardianPhone:phone||person.guardianPhone,members:[],dueCount:0,total:0};byNumber.set(key,group)}
    group.members.push(person);
    group.total+=person.total;
    if(person.state!=='scheduled')group.dueCount++;
  }
  const families=[...byNumber.values()].filter(group=>group.dueCount>0);
  for(const group of families)group.members.sort((a,b)=>rank[a.state]-rank[b.state]||a.name.localeCompare(b.name));
  families.sort((a,b)=>rank[a.members[0].state]-rank[b.members[0].state]||
    a.members[0].nextDay.localeCompare(b.members[0].nextDay)||a.members[0].name.localeCompare(b.members[0].name));
  return families;
}
/** Overview and the dues-list filter show the same live, owed work: never-contacted
 * students and reminders due now. A future contact defers only its own unpaid months. */
export async function dueFollowUpBoard(now=new Date()):Promise<{newCount:number;today:number;overdue:number;rows:DueFollowUpBoardRow[];families:DueFollowUpFamily[]}>{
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
  const people:DueFollowUpBoardPerson[]=[],rows:DueFollowUpBoardRow[]=[];
  for(const row of dueRows){
    const person=dueFollowUpPerson(row,contacts.get(String(row.student._id))||null);
    people.push(person);
    if(person.state!=='scheduled')rows.push(person as DueFollowUpBoardRow);
  }
  rows.sort((a,b)=>rank[a.state]-rank[b.state]||a.nextDay.localeCompare(b.nextDay)||a.name.localeCompare(b.name));
  return {newCount:rows.filter(row=>row.state==='new').length,
    today:rows.filter(row=>row.state==='today').length,
    overdue:rows.filter(row=>row.state==='overdue').length,rows,families:groupDueFollowUps(people)};
}
