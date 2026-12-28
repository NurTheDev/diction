/**
 * Who an exam belongs to once its students have moved on.
 *
 * An exam finds its students by their class. On 1 January they are all in the next class, so the marks of a
 * December exam could not be entered or published any more. The move therefore writes on each exam of the old
 * class who sat in it, and every roster reads that list beside the class.
 */
import type {ClientSession} from 'mongoose';
import {oneShift} from '@/lib/classes/class-shared';
import {CenterExam} from '@/models/CenterRecords';

export type MovedStudent={student:unknown;classGroup:unknown;examShift?:string};
type RosterExam={examShift?:string;movedStudents?:readonly MovedStudent[]};
const same=(a:unknown,b:unknown)=>String(a).toLowerCase()===String(b).toLowerCase();

const movedIn=(exam:RosterExam,classes:readonly unknown[])=>(exam.movedStudents||[])
  .filter(row=>classes.some(id=>same(id,row.classGroup))&&(!oneShift(exam.examShift)||row.examShift===exam.examShift));

/** The students of an exam in these of its classes, as a query. */
export function rosterFilter(exam:RosterExam,classes:readonly unknown[]):Record<string,unknown>{
  const sitting={classGroup:{$in:classes},...(oneShift(exam.examShift)?{examShift:exam.examShift}:{})},moved=movedIn(exam,classes);
  return moved.length?{$or:[sitting,{_id:{$in:moved.map(row=>row.student)}}]}:sitting;
}

/** The same student in the class they sat this exam in: marks, ranks and messages belong to that class. */
export function asExamStudent<T extends {_id:unknown;classGroup?:unknown}>(exam:RosterExam,student:T):T{
  const row=(exam.movedStudents||[]).find(entry=>same(entry.student,student._id));
  return row?{...student,classGroup:row.classGroup}:student;
}

/** Written with the move, in its transaction. `which` narrows the exams, for a move that leaves some of them alone. */
export async function rememberExamRosters(classId:unknown,students:{student:unknown;examShift:string}[],session:ClientSession,which:object={}):Promise<void>{
  if(students.length)await CenterExam.updateMany({classGroups:classId,deletedAt:{$nin:[]},...which},
    {$push:{movedStudents:{$each:students.map(row=>({student:row.student,classGroup:classId,examShift:row.examShift}))}}},{session,timestamps:false});
}
export async function forgetExamRosters(classId:unknown,students:unknown[],session:ClientSession):Promise<void>{
  await CenterExam.updateMany({classGroups:classId,deletedAt:{$nin:[]}},
    {$pull:{movedStudents:{classGroup:classId,student:{$in:students}}}},{session,timestamps:false});
}
