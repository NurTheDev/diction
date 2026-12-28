import {notSittingCounts} from '@/lib/exams/subject-plan';
import 'server-only';
import mongoose from 'mongoose';
import {CenterAttendance} from '@/models/CenterAttendance';
import {CenterClassGroup,CenterExam,CenterExamResult,CenterStudent} from '@/models/CenterRecords';
import {CenterHomework} from '@/models/CenterHomework';
import {Lead} from '@/models/Lead';
import {absentCallList} from '@/lib/attendance/absent-calls';
import {missedRollWork} from '@/lib/attendance/follow-up';
import {parentCallbackQueue} from '@/lib/portal/parent-callback';
import {Admission,ContactMessage} from '@/models/Intake';
import {liveClassDues,liveClassDueSummary} from '@/lib/center/dues-query';
import {visitorCallFilter} from '@/lib/leads/leads';
import {teacherClassGroups} from '@/lib/exams/exam-scope';
import type {MovedStudent} from '@/lib/exams/exam-roster';
import {myDueTaskCount} from '@/lib/work-task-board';
import {dhakaDay} from './today';
import {morningAccess,pendingMorningJobs,type MorningJob,type MorningKey} from './morning-jobs-rules';
import type {PermissionOverrides} from './individual-permissions';

export type MorningResult={items:MorningJob[];incomplete:boolean;day:string};
export type MorningActor={id:string;role:string;featurePermissions?:PermissionOverrides};
type Work={count:number;href:string};
/** Absent students nobody has called about today, over every class or only a teacher's own. */
export async function absenceWork(now=new Date(),classIds?:string[]):Promise<Work>{
 const day=dhakaDay(now),page=classIds?'/teacher/attendance':'/admin/students/attendance';
 if(classIds&&!classIds.length)return {count:0,href:page};
 const rolls=await CenterAttendance.find(classIds?{day,classGroup:{$in:classIds}}:{day}).select('classGroup').limit(201).lean<{classGroup:mongoose.Types.ObjectId}[]>();
 if(rolls.length>200)throw Error('TOO_MANY_ROLLS');
 const active=await CenterClassGroup.find({_id:{$in:rolls.map(r=>r.classGroup)},active:true}).select('_id').lean<{_id:mongoose.Types.ObjectId}[]>();
 const pending=await Promise.all(active.map(async g=>({id:String(g._id),count:(await absentCallList(String(g._id),day,now)).filter(row=>!row.outcome).length})));
 const count=pending.reduce((n,row)=>n+row.count,0),first=pending.find(row=>row.count>0)?.id;
 return {count,href:`${page}${first?`?class=${first}&day=${day}`:''}`};
}
/** No counts from a role the user cannot perform; failed reads are explicitly unknown, never zero. */
export async function loadMorningJobs(actor:MorningActor,now=new Date(),assignedTasks?:number):Promise<MorningResult>{
 const day=dhakaDay(now),access=morningAccess(actor.role,actor.featurePermissions),teacher=actor.role==='teacher';
 const rows:Partial<Record<MorningKey,Work>>={};let incomplete=false;
 const classIds=teacher&&Object.entries(access).some(([key,value])=>value&&['dues','absences','homework','marks','rolls'].includes(key))
  ?await teacherClassGroups(actor.id).catch(()=>{incomplete=true;return [] as string[]}):[];
 const work:Partial<Record<MorningKey,()=>Promise<Work>>>= {
  dues:async()=>{
   if(teacher){if(!classIds.length)return {count:0,href:'/teacher/records'};let count=0;for(const id of classIds){const due=await liveClassDues(id,now,undefined,{held:false});count+=due.rows.length}return {count,href:'/teacher/records'}}
   const due=await liveClassDueSummary(now,undefined,{held:false});if(due.rows.some(x=>x.partial))throw Error('INCOMPLETE_DUES');return {count:due.rows.reduce((sum,x)=>sum+x.owing,0),href:'/admin/students/collect'};
  },
  visitors:async()=>({count:await Lead.countDocuments(visitorCallFilter(now)),href:teacher?'/teacher/visitors':'/admin/leads#visitor-calls'}),
  absences:()=>absenceWork(now,teacher?classIds:undefined),
  rolls:()=>missedRollWork(now,teacher?classIds:undefined),
  callbacks:async()=>({count:(await parentCallbackQueue(now)).length,href:'/admin/leads'}),
  admissions:async()=>({count:await Admission.countDocuments({status:'pending'}),href:'/admin/admissions?status=pending'}),
  messages:async()=>({count:await ContactMessage.countDocuments({read:false}),href:'/admin/messages'}),
  homework:async()=>{
   if(!classIds.length)return {count:0,href:'/teacher/homework'};
   const homework=await CenterHomework.find({classGroup:{$in:classIds},dueDate:day}).select('classGroup submitted').sort({_id:1}).limit(501).lean<{_id:mongoose.Types.ObjectId;classGroup:mongoose.Types.ObjectId;submitted:mongoose.Types.ObjectId[]}[]>();
   if(homework.length>500)throw Error('TOO_MANY_HOMEWORK');
   const students=await CenterStudent.find({classGroup:{$in:classIds},status:'active'}).select('classGroup').limit(5001).lean<{_id:mongoose.Types.ObjectId;classGroup:mongoose.Types.ObjectId}[]>();
   if(students.length>5000)throw Error('TOO_MANY_STUDENTS');
   const byClass=new Map<string,Set<string>>();for(const student of students){const id=String(student.classGroup),set=byClass.get(id)||new Set<string>();set.add(String(student._id));byClass.set(id,set)}
   const waiting=homework.filter(row=>{const current=byClass.get(String(row.classGroup));return current?.size&&[...current].some(id=>!(row.submitted||[]).some(done=>String(done)===id))});
   return {count:waiting.length,href:waiting[0]?`/teacher/homework/${waiting[0]._id}`:'/teacher/homework'};
  },
  marks:async()=>{
   if(teacher&&!classIds.length)return {count:0,href:'/teacher/exams'};
   const exams=await CenterExam.find({status:'draft',date:{$lte:day},...(teacher?{classGroups:{$in:classIds}}:{})}).select('classGroups movedStudents excludedStudents.student').sort({date:1,_id:1}).limit(201).lean<{_id:mongoose.Types.ObjectId;movedStudents?:MovedStudent[];classGroups:mongoose.Types.ObjectId[];excludedStudents?:{student:mongoose.Types.ObjectId}[]}[]>();
   if(exams.length>200)throw Error('TOO_MANY_EXAMS');
   if(!exams.length)return {count:0,href:teacher?'/teacher/exams':'/admin/center-exams'};
   const relevant=new Set(exams.flatMap(x=>x.classGroups.map(String)).filter(id=>!teacher||classIds.includes(id)));
   // Students who sat one of these exams and have moved on since (exam-roster.ts).
   const movedOf=(exam:{movedStudents?:MovedStudent[]})=>(exam.movedStudents||[]).filter(row=>relevant.has(String(row.classGroup))).map(row=>String(row.student));
   const students=await CenterStudent.find({status:'active',$or:[{classGroup:{$in:[...relevant]}},{_id:{$in:exams.flatMap(movedOf)}}]}).select('classGroup').limit(5001).lean<{_id:mongoose.Types.ObjectId;classGroup:mongoose.Types.ObjectId}[]>();
   if(students.length>5000)throw Error('TOO_MANY_STUDENTS');
   const byClass=new Map<string,number>();for(const s of students)byClass.set(String(s.classGroup),(byClass.get(String(s.classGroup))||0)+1);
   const marked=await CenterExamResult.aggregate<{_id:mongoose.Types.ObjectId;count:number}>([{$match:{exam:{$in:exams.map(x=>x._id)},student:{$in:students.map(x=>x._id)}}},{$group:{_id:'$exam',count:{$sum:1}}}]);
   const counts=new Map(marked.map(x=>[String(x._id),x.count]));
   const notSitting=await notSittingCounts(exams.map(x=>x._id),[...relevant]);
   const onRoster=new Set(students.map(s=>String(s._id)));
   const waiting=exams.filter(x=>x.classGroups.filter(g=>relevant.has(String(g))).reduce((sum,g)=>sum+(byClass.get(String(g))||0),0)+movedOf(x).filter(id=>onRoster.has(id)).length-(x.excludedStudents||[]).filter(e=>onRoster.has(String(e.student))).length-(notSitting.get(String(x._id))||0)>(counts.get(String(x._id))||0));
   return {count:waiting.length,href:waiting[0]?`${teacher?'/teacher/exams':'/admin/center-exams'}/${waiting[0]._id}`:teacher?'/teacher/exams':'/admin/center-exams'};
  },
  tasks:async()=>({count:assignedTasks??await myDueTaskCount(actor.id,day),href:teacher?'/teacher/tasks':'/admin/tasks'}),
 };
 await Promise.all((Object.keys(work) as MorningKey[]).filter(key=>access[key]).map(async key=>{
  try{rows[key]=await work[key]!()}catch{incomplete=true}
 }));
 return {items:pendingMorningJobs(rows,access),incomplete,day};
}
