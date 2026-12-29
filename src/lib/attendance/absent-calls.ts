import 'server-only';
import mongoose from 'mongoose';
import {connectDB} from '@/lib/db';
import {CenterAttendance} from '@/models/CenterAttendance';
import {CenterStudent,CenterClassGroup} from '@/models/CenterRecords';
import {User} from '@/models/User';
import {dhakaDay} from '@/lib/admin/today';
import {leavesOn} from '@/lib/family/leave';
import type {LeaveNote} from '@/lib/family/leave-rules';

export type AbsentCall={id:string;name:{bn:string;en?:string};roll:string;phone:string;outcome:'called'|'no_answer'|null;by:string;at:Date|null;leave?:LeaveNote};
/** Authorized caller only: today's SAVED absences, and only current active members of this class. */
export async function absentCallList(classId:string,day:string,now=new Date()):Promise<AbsentCall[]>{
  if(!mongoose.isValidObjectId(classId)||day!==dhakaDay(now))return [];
  await connectDB();
  const roll=await CenterAttendance.findOne({classGroup:classId,day}).select('marks').lean();
  if(!roll)return [];
  const absent=roll.marks.filter(mark=>mark.status==='absent');
  const students=await CenterStudent.find({_id:{$in:absent.map(mark=>mark.student)},classGroup:classId,status:'active'})
    .select('name roll guardianPhone').sort({roll:1,'name.bn':1}).limit(501)
    .lean<{_id:mongoose.Types.ObjectId;name:{bn:string;en?:string};roll?:string;guardianPhone?:string}[]>();
  if(students.length>500)throw Error('TOO_MANY_ABSENT_CALLS');
  const byStudent=new Map(absent.map(mark=>[String(mark.student),mark.call]));
  const actorIds=students.map(student=>byStudent.get(String(student._id))?.by).filter((id):id is mongoose.Types.ObjectId=>!!id);
  const actors=actorIds.length?await User.find({_id:{$in:actorIds}}).select('name').lean<{_id:mongoose.Types.ObjectId;name:string}[]>():[];
  const leaves=await leavesOn(students.map(student=>student._id),day);
  const names=new Map(actors.map(actor=>[String(actor._id),actor.name]));
  // Who told us beforehand stands last: there is nobody to call.
  return students.sort((a,b)=>Number(leaves.has(String(a._id)))-Number(leaves.has(String(b._id)))).map(student=>{
    const call=byStudent.get(String(student._id));
    return {id:String(student._id),name:student.name,roll:student.roll||'',phone:student.guardianPhone||'',
      outcome:call?.outcome||null,by:call?.by?names.get(String(call.by))||'':'',at:call?.at||null,leave:leaves.get(String(student._id))};
  });
}
/** Atomic per-student outcome and revision bump, so a concurrently saved roll cannot erase a tick. */
export async function markAbsentCall(classId:string,studentId:string,day:string,outcome:string,actorId:string,now=new Date()):Promise<boolean>{
  if(day!==dhakaDay(now)||!mongoose.isValidObjectId(classId)||!mongoose.isValidObjectId(studentId)||
      !mongoose.isValidObjectId(actorId)||!['called','no_answer'].includes(outcome))return false;
  await connectDB();
  const [active,group]=await Promise.all([
    CenterStudent.exists({_id:studentId,classGroup:classId,status:'active'}),
    CenterClassGroup.exists({_id:classId,active:true}),
  ]);
  if(!active||!group)return false;
  const updated=await CenterAttendance.updateOne({classGroup:classId,day,marks:{$elemMatch:{student:studentId,status:'absent'}}},
    {$set:{'marks.$.call':{outcome,by:actorId,at:now}},$inc:{revision:1}},{runValidators:true});
  return updated.matchedCount===1;
}
