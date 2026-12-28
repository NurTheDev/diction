import mongoose from 'mongoose';
import {CenterExamRoutine} from '@/models/CenterExamRoutine';
import {CLASS_SHIFT_KEYS} from '@/lib/classes/class-shared';
import {validDate,validMonth} from '@/lib/exam-routine/rules';

/** Published monthly entries are dated, not recurring. Never manufacture an exam from a weekday. */
export interface LinkedExam{
  id:string;date:string;subject:string;syllabus:string;fullMarks:number;passMarks:number;
}
type ExamDoc={_id:unknown;date:string;subject:string;syllabus:string;fullMarks:number;passMarks:number;classGroup?:unknown;shift?:string};
const view=(row:ExamDoc):LinkedExam=>({id:String(row._id),date:row.date,subject:row.subject,
  syllabus:row.syllabus||'',fullMarks:row.fullMarks,passMarks:row.passMarks});
const byDate=(a:LinkedExam,b:LinkedExam)=>a.date.localeCompare(b.date)||a.subject.localeCompare(b.subject);

/** Routine shifts use Bangla display words; the monthly publisher uses class shift keys.
 * Translate only when the class explicitly advertises that key. Legacy free-form shifts stay exact. */
export function examShiftForRoutine(group:{shift:string;shifts:string[]},routineShift:string,labels:readonly string[]):string{
  const index=labels.indexOf(routineShift);
  const key=index>=0?CLASS_SHIFT_KEYS[index]:undefined;
  if(key&&group.shifts.includes(key))return key;
  return routineShift;
}

export async function linkedExamsForMonth(classId:string,shift:string,month:string):Promise<LinkedExam[]>{
  if(!mongoose.isValidObjectId(classId)||!shift||!validMonth(month))return [];
  const rows=await CenterExamRoutine.find({classGroup:classId,shift,month})
    .select('date subject syllabus fullMarks passMarks').sort({date:1,subjectKey:1}).limit(100).lean<ExamDoc[]>();
  return rows.map(view).sort(byDate);
}

export async function linkedExamsForDate(classId:string,shift:string,date:string):Promise<LinkedExam[]>{
  if(!mongoose.isValidObjectId(classId)||!shift||!validDate(date,date.slice(0,7)))return [];
  const rows=await CenterExamRoutine.find({classGroup:classId,shift,date})
    .select('date subject syllabus fullMarks passMarks').sort({subjectKey:1}).limit(30).lean<ExamDoc[]>();
  return rows.map(view).sort(byDate);
}

/** Centre-wide print: one query, keyed by the monthly publisher's shift. */
export async function linkedExamsForNotice(date:string):Promise<Map<string,LinkedExam[]>>{
  const result=new Map<string,LinkedExam[]>();
  if(!validDate(date,date.slice(0,7)))return result;
  const rows=await CenterExamRoutine.find({date}).select('classGroup shift date subject syllabus fullMarks passMarks')
    .sort({subjectKey:1}).limit(500).lean<ExamDoc[]>();
  for(const row of rows){
    const key=`${String(row.classGroup)}~${row.shift}`;
    result.set(key,[...(result.get(key)||[]),view(row)]);
  }
  for(const values of result.values())values.sort(byDate);
  return result;
}
