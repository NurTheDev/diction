import {classChoices} from '@/lib/classes/class-choices';
import mongoose from 'mongoose';
import {CenterExamRoutine} from '@/models/CenterExamRoutine';
import {roleDisabled} from '@/lib/admin/role-switch';
import {CenterClassGroup,CenterStudent} from '@/models/CenterRecords';
import {getCurrentUser} from '@/lib/current-user';
import {getExamScope} from '@/lib/exams/exam-actor';
import {portalResultStudents} from '@/lib/exams/student-results';
import {dhakaCalendar} from '@/lib/center/month-status';
import {isStudentGroup,takesSubject,type GroupChoice,type StudentGroup} from '@/lib/exams/subject-groups';
import {subjectPlan} from '@/lib/exams/subject-plan';
import {assignedShift,shiftsOf,validMonth} from './rules';
export function currentMonth(){const now=dhakaCalendar(new Date());return `${now.year}-${String(now.month).padStart(2,'0')}`}
export async function operatorScope(){const user=await getCurrentUser(),scope=await getExamScope('examRoutine');if(!user||user.mustChangePassword||!scope||!['teacher','staff','admin','superadmin','exam_manager'].includes(scope.role))return null;
  return await roleDisabled(scope.role)?null:scope;
}
/** Who may use the exam spreadsheet: it holds every class, so not a teacher with classes of their own. */
export async function examSheetScope(){const scope=await operatorScope();return scope&&scope.write&&scope.role!=='teacher'&&!scope.classGroups?scope:null}
/** The classes of that month's own year: January is made in December for the classes that start then. */
export async function groupsFor(scope:{classGroups:string[]|null},month:string,keep?:string){
  const year=Number(month.slice(0,4)),past=year<dhakaCalendar(new Date()).year;
  const all=await classChoices('',scope.classGroups?{_id:{$in:scope.classGroups}}:{},{keep,past,now:new Date(`${month}-15T06:00:00Z`)});
  const twin=(row:typeof all[number])=>row.academicYear!==year&&!!row.place&&all.find(other=>other.academicYear===year&&other.place===row.place)||undefined;
  // A link to the same class of another year opens the one that sits exams that month.
  const kept=all.find(row=>String(row._id)===keep),asked=kept&&String((twin(kept)||kept)._id);
  return all.filter(row=>!twin(row)).map(row=>({...row,asked:String(row._id)===asked})).map(row=>({id:String(row._id),name:row.name,year:Number(row.academicYear),shifts:shiftsOf(row),asked:row.asked}));
}
export async function scheduleFor(classId:string,shift:string,month:string){
  if(!mongoose.isValidObjectId(classId)||!shift||!validMonth(month))return [];
  const rows=await CenterExamRoutine.find({classGroup:classId,shift,month})
    .select('date subject groups syllabus fullMarks passMarks exam revision history').sort({date:1,subjectKey:1}).limit(100).lean();
  return rows.map(row=>({id:String(row._id),date:String(row.date),subject:String(row.subject),groups:[...(row.groups||[])] as StudentGroup[],syllabus:String(row.syllabus||''),
    fullMarks:Number(row.fullMarks),passMarks:Number(row.passMarks),examId:String(row.exam),revision:Number(row.revision),historyCount:(row.history||[]).length}));
}
/** Fail closed when a student in a multi-shift class has not been assigned to one shift. */
/** Family reader projects only the assigned child's academic identity, shift, class and notice lines. */
export async function familySchedule(userId:string,role:'student'|'parent',month:string,requested?:string){
  const user=await getCurrentUser();
  if(!user||user.id!==userId||user.role!==role||user.mustChangePassword||!validMonth(month))return {linked:[],data:null};
  if(await roleDisabled(role))return {linked:[],data:null};
  const resolved=await portalResultStudents({id:userId,role});
  // A legacy student phone shared by siblings does not identify a particular child.
  const linked=role==='student'&&resolved.length!==1?[]:resolved;
  const selected=linked.find(row=>row.id===requested)||linked[0];
  if(!selected)return {linked,data:null};
  const student=await CenterStudent.findOne({_id:selected.id,status:{$ne:'removed'}}).select('classGroup examShift name group subjectsOff subjectsOn').lean<GroupChoice&{classGroup:mongoose.Types.ObjectId;examShift?:string;name:{bn:string;en?:string}}|null>();
  if(!student)return {linked,data:null};
  const group=await CenterClassGroup.findById(student.classGroup).select('name shift shifts active').lean<{name:{bn:string;en?:string};shift?:string;shifts?:string[];active:boolean}|null>();
  if(!group?.active)return {linked,data:null};
  const shift=assignedShift(group,student.examShift||'');
  // Science, Commerce and Arts share the dates; a child sees only what they sit.
  const takes=isStudentGroup(student.group)?takesSubject(await subjectPlan(),student):null;
  return {linked,data:{className:group.name,studentName:student.name,shift,needsShift:!shift,
    entries:shift?(await scheduleFor(String(student.classGroup),shift,month)).filter(row=>!takes||takes(row.subject,row.groups)).map(({date,subject,syllabus,fullMarks,passMarks,groups})=>
      ({date,subject,syllabus,fullMarks,passMarks,groups:takes?[]:groups})):[]}};
}
export async function studentSchedule(userId:string,month:string){
  return (await familySchedule(userId,'student',month)).data;
}
