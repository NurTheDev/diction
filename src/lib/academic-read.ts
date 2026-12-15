import {Student,Batch,Attendance,type IStudent} from '@/models/Academic';
import {User} from '@/models/User';
import type {Types} from 'mongoose';

export type LearnerView={id:string;name:string;grade:string;school:string;
  batches:{id:string;name:string;schedule:string;subjects?:{name:string;teachers:string[]}[]}[];
  attendance:{id:string;day:string;batch:string;status:string}[]};
/** Legacy batch academics provide enrollment and attendance only. Exam results live in
 * the centre's /dashboard/results and /parent/results, not in a second batch-exam system. */
export async function learnerView(profile:IStudent & {_id:Types.ObjectId},locale:string):Promise<LearnerView>{
  const [user,batches,attendance]=await Promise.all([
    User.findById(profile.user).select('name').lean(),
    Batch.find({_id:{$in:profile.batches}}).lean(),
    Attendance.find({student:profile._id,batch:{$in:profile.batches}})
      .sort({day:-1,createdAt:-1}).limit(20).lean(),
  ]);
  const names=new Map(batches.map(batch=>[String(batch._id),locale==='bn'?batch.titleBn:batch.titleEn]));
  const teacherIds=batches.flatMap(batch=>(batch.subjectAssignments||[]).flatMap(subject=>subject.teachers));
  const teachers=teacherIds.length?await User.find({_id:{$in:teacherIds},role:'teacher'}).select('name').lean():[];
  const teacherNames=new Map(teachers.map(teacher=>[String(teacher._id),teacher.name]));
  return {id:String(profile._id),name:user?.name||'—',grade:profile.grade,school:profile.school,
    batches:batches.map(batch=>({id:String(batch._id),name:locale==='bn'?batch.titleBn:batch.titleEn,
      schedule:(locale==='bn'?batch.scheduleBn:batch.scheduleEn)||'',
      subjects:(batch.subjectAssignments||[]).map(subject=>({name:locale==='bn'?subject.subjectBn:subject.subjectEn,teachers:subject.teachers.map(id=>teacherNames.get(String(id))||'—')}))})),
    attendance:attendance.map(row=>({id:String(row._id),day:row.day,
      batch:names.get(String(row.batch))||'—',status:row.status}))};
}
