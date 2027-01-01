import mongoose from 'mongoose';
import {getFeaturePermission} from '@/lib/admin/guard';
import {getPortalUser} from '@/lib/portal-guard';
import {featureAccess} from '@/lib/admin/individual-permissions';
import {teacherClassGroups} from '@/lib/exams/exam-scope';
import {roleDisabled} from '@/lib/admin/role-switch';
import {CenterClassGroup,CenterStudent} from '@/models/CenterRecords';
import {CenterAttendance} from '@/models/CenterAttendance';
import {Lead} from '@/models/Lead';
import {liveClassDues} from './dues-query';

export type StudentQuickCard={id:string;name:{bn:string;en:string};photo:string;className:{bn:string;en:string};guardianPhone:string|null;dues:number|null;
 lastAttendance:{day:string;status:'present'|'absent'|'late'}|null};
/** A visitor without a recorded student link is not a student card. Every request rechecks the live
 * student permission and, for teachers, current class assignment before touching private fields. */
export async function studentQuickCard(kind:string,id:string):Promise<StudentQuickCard|null>{
 if(!mongoose.isValidObjectId(id)||!['student','lead'].includes(kind))return null;
 const staff=await getFeaturePermission('students','read');
 // Teachers use the portal guard, not the admin workspace's getStaff() (which excludes teachers).
 // Both the live Students grant and the role-disable switch are checked before any private read.
 const teacher=staff?null:await getPortalUser('teacher');
 const teacherAllowed=teacher&&featureAccess('teacher',teacher.featurePermissions,'students','read')&&
  !(await roleDisabled('teacher'));
 const viewer=staff||(teacherAllowed?teacher:null);
 if(!viewer)return null;
 const studentId=kind==='lead'?String((await Lead.findOne({_id:id,student:{$ne:null}}).select('student').lean<{student:unknown}|null>())?.student||''):id;
 if(!mongoose.isValidObjectId(studentId))return null;
 const student=await CenterStudent.findOne({_id:studentId,status:{$ne:'removed'}}).select('name photo classGroup guardianPhone status').lean<{
  _id:mongoose.Types.ObjectId;name:{bn:string;en:string};photo?:string;classGroup:mongoose.Types.ObjectId;guardianPhone:string;status:'active'|'on_hold'}|null>();
 if(!student)return null;
 const groupId=String(student.classGroup);
 if(viewer.role==='teacher'&&!(await teacherClassGroups(viewer.id)).includes(groupId))return null;
 const group=await CenterClassGroup.findOne({_id:groupId,active:true}).select('name').lean<{name:{bn:string;en:string}}|null>();
 if(!group)return null;
 const paymentAccess=viewer.role==='teacher'
  ?featureAccess('teacher',viewer.featurePermissions,'payments','read')
  :!!await getFeaturePermission('payments','read');
 const canReadRoll=['admin','superadmin','staff','teacher'].includes(viewer.role);
 const [due,roll]=await Promise.all([
  paymentAccess?liveClassDues(groupId).then(data=>data.rows.find(row=>String(row.student._id)===studentId)?.total||0).catch(()=>null):Promise.resolve(null),
  canReadRoll?CenterAttendance.findOne({'marks.student':student._id,...(viewer.role==='teacher'?{classGroup:groupId}:{})})
    .sort({day:-1,_id:-1}).select('day marks.student marks.status').lean<{day:string;marks:{student:mongoose.Types.ObjectId;status:'present'|'absent'|'late'}[]}|null>():Promise.resolve(null),
 ]);
 const latest=roll?.marks.find(mark=>String(mark.student)===studentId);
 return {id:studentId,name:student.name,photo:student.photo||'',className:group.name,
  guardianPhone:student.guardianPhone||null,dues:due,
  lastAttendance:roll&&latest?{day:roll.day,status:latest.status}:null};
}
