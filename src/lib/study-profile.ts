import 'server-only';
import type {Types} from 'mongoose';
import {placeOf} from '@/lib/classes/class-catalog';
import {portalResultStudents} from '@/lib/exams/student-results';
import {Student} from '@/models/Academic';
import {CenterClassGroup,CenterStudent} from '@/models/CenterRecords';

export type StudyProfile={_id:Types.ObjectId;grade:string;/** Of the old batch system, the only one the AI helper is open to. */old:boolean};

/**
 * Whose self-study rows a signed-in student writes, and the class their questions are for. An account of the
 * old batch system keeps its own record, so nobody loses points; everybody else is the center student they
 * are linked to. The class is the center's when there is one. Two students behind one phone are never guessed between.
 */
export async function studyProfile(userId:string):Promise<StudyProfile|null>{
  const own=await Student.findOne({user:userId}).select('_id grade').lean<{_id:Types.ObjectId;grade:string}|null>();
  const linked=await portalResultStudents({id:userId,role:'student'});
  const student=linked.length===1?await CenterStudent.findById(linked[0].id).select('classGroup').lean<{_id:Types.ObjectId;classGroup:Types.ObjectId}|null>():null;
  const group=student&&await CenterClassGroup.findById(student.classGroup).select('name level academicYear')
    .lean<{_id:Types.ObjectId;name:{bn:string;en?:string};level?:string;academicYear:number}|null>();
  const place=group&&placeOf({id:String(group._id),name:group.name,level:group.level,year:group.academicYear});
  // The Model Test batches revise the class whose exam they sit.
  const grade=place==='ssc'?'10':place==='hsc'?'12':place?place.slice(1):own?.grade||'0';
  if(own)return {_id:own._id,grade,old:true};
  return student?{_id:student._id,grade,old:false}:null;
}
