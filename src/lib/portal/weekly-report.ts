import 'server-only';
import {portalResultStudents,studentResultHistory} from '@/lib/exams/student-results';
import {loadStudentStatement} from '@/lib/reports/ledger-data';
import {CenterAttendance} from '@/models/CenterAttendance';
import {CenterHomework} from '@/models/CenterHomework';
import {CenterStudent} from '@/models/CenterRecords';
import type {NotYetDue} from './parent-home-dues';
import {completedWeek} from './completed-week';

export type WeeklyReport={student:{id:string;name:string};week:{start:string;end:string};attendance:{day:string;status:string}[];homework:{id:string;title:string;dueDate:string;done:boolean}[];homeworkKnown:boolean;marks:{id:string;name:string;date:string;total:number;fullTotal:number;grade:string}[];dues:{outstanding:number;dueMonths:string[];notYet?:NotYetDue|null}|null};
/** Account identity is rechecked before reading any child record, even when a URL supplies a student id. */
export async function weeklyReportForUser(user:{id:string;role:'parent'|'student'},studentId:string,start:string,locale:string,now=new Date()):Promise<WeeklyReport|null>{
  const week=completedWeek(start,now);
  if(!week)return null;
  const children=await portalResultStudents(user);
  const child=children.find(c=>c.id===studentId);
  if(!child)return null;
  const student=await CenterStudent.findOne({_id:child.id,status:{$ne:'removed'}}).select('name classGroup classHistory').lean<{_id:unknown;name:{bn:string;en?:string};classGroup:unknown;classHistory?:{classGroup:unknown;effectiveFrom:{year:number;month:number}}[]}|null>();
  if(!student)return null;
  const month=week.end.slice(0,7);
  const steps=(student.classHistory||[]).filter(step=>`${step.effectiveFrom.year}-${String(step.effectiveFrom.month).padStart(2,'0')}`<=month).sort((a,b)=>a.effectiveFrom.year-b.effectiveFrom.year||a.effectiveFrom.month-b.effectiveFrom.month);
  const homeworkKnown=!(student.classHistory?.length&&!steps.length);
  const classAt=steps.at(-1)?.classGroup||student.classGroup;
  const [rolls,assignments,history,statement]=await Promise.all([
    CenterAttendance.find({'marks.student':student._id,day:{$gte:week.start,$lte:week.end}}).select('day marks').sort({day:1}).lean(),
    homeworkKnown?CenterHomework.find({classGroup:classAt,dueDate:{$gte:week.start,$lte:week.end}}).select('title dueDate submitted').sort({dueDate:1,_id:1}).limit(100).lean():Promise.resolve([]),
    studentResultHistory(child.id,locale),
    loadStudentStatement(child.id,locale,now).catch(()=>null),
  ]);
  return {
    student:{id:child.id,name:(locale==='en'&&student.name.en)||student.name.bn},week,
    attendance:rolls.flatMap(row=>row.marks.filter(mark=>String(mark.student)===child.id).map(mark=>({day:row.day,status:mark.status}))),
    homework:assignments.map(row=>({id:String(row._id),title:row.title,dueDate:row.dueDate,done:row.submitted.some((id:unknown)=>String(id)===child.id)})),homeworkKnown,
    marks:(history?.results||[]).filter(result=>result.date>=week.start&&result.date<=week.end).map(result=>({id:result.examId,name:result.name,date:result.date,total:result.total,fullTotal:result.fullTotal,grade:result.grade})),
    dues:statement?{outstanding:statement.statement.summary.outstanding,dueMonths:statement.statement.summary.dueMonths.map(row=>row.monthKey),notYet:statement.statement.summary.notYet}:null,
  };
}
