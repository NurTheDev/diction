/** Teacher-only record boundary. Admin workspace guards deliberately exclude teachers. */
import 'server-only';
import mongoose from 'mongoose';
import {getPortalUser} from '@/lib/portal-guard';
import {featureAccess,type IndividualFeature} from '@/lib/admin/individual-permissions';
import {teacherClassGroups} from '@/lib/exams/exam-scope';
import {CenterStudent} from '@/models/CenterRecords';

export type TeacherRecordFeature='students'|'payments'|'sms';
export async function requireTeacherFeature(feature:TeacherRecordFeature,mode:'read'|'write'='read'){
  const teacher=await getPortalUser('teacher');
  if(!teacher||!featureAccess(teacher.role,teacher.featurePermissions,feature,mode))throw Error('UNAUTHORIZED');
  const groups=await teacherClassGroups(teacher.id);
  return {teacher,groups};
}
export async function requireTeacherStudent(feature:TeacherRecordFeature,id:string,mode:'read'|'write'='read'){
  const {teacher,groups}=await requireTeacherFeature(feature,mode);
  if(!mongoose.isValidObjectId(id)||!groups.length)throw Error('UNAUTHORIZED');
  const student=await CenterStudent.findOne({_id:id,classGroup:{$in:groups},status:{$ne:'removed'}}).lean();
  if(!student)throw Error('UNAUTHORIZED');
  return {teacher,groups,student};
}
export function teacherCan(feature:IndividualFeature,overrides:Parameters<typeof featureAccess>[1],mode:'read'|'write'='read'){
  return featureAccess('teacher',overrides,feature,mode);
}
