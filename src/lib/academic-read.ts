import {Student,Batch,Attendance,type IStudent} from '@/models/Academic';
import {User} from '@/models/User';
import {CenterClassGroup,CenterStudent} from '@/models/CenterRecords';
import {CenterAttendance} from '@/models/CenterAttendance';
import {portalResultStudents} from '@/lib/exams/student-results';
import {classScheduleText,type ScheduleLabels} from '@/lib/classes/class-shared';
import {localName} from '@/lib/portal/teacher-summary';
import bn from '@/messages/bn.json';
import en from '@/messages/en.json';
import type {Types} from 'mongoose';

export type LearnerView={id:string;name:string;grade:string;school:string;
  batches:{id:string;name:string;schedule:string;subjects?:{name:string;teachers:string[]}[]}[];
  attendance:{id:string;day:string;batch:string;status:string}[]};

type Language='bn'|'en';
type Name={bn:string;en?:string};
type StudentDoc={_id:Types.ObjectId;name:Name;school?:string;classGroup?:Types.ObjectId};
type GroupDoc={_id:Types.ObjectId;name:Name;level?:string;shift?:string;shifts?:string[];room?:string};
type AttendanceDoc={_id:Types.ObjectId;classGroup:Types.ObjectId;day:string;marks:{student:Types.ObjectId;status:string}[]};

const scheduleLabels=(locale:string):ScheduleLabels=>{
  const catalog=locale==='en'?en.classAdmin:bn.classAdmin;
  return {morning:catalog.shiftMorning,day:catalog.shiftDay,evening:catalog.shiftEvening,room:catalog.room};
};
const bnShiftLabels=[bn.classAdmin.shiftMorning,bn.classAdmin.shiftDay,bn.classAdmin.shiftEvening];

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

/**
 * Roadmap #44 · The portal's one read of a learner: centre records for an account linked to a
 * `CenterStudent`, legacy `Student`/`Batch`/`Attendance` only when no linked centre record resolves.
 *
 * Identity comes from `portalResultStudents` — the same rule the results screens use — and nowhere
 * else. Centre attendance is `CenterAttendance` marks for that student; legacy data is never merged
 * with centre rows and nothing legacy is deleted.
 */
async function centreLearnerViews(
  user:{id:string;role:string},locale:string,language:Language,
):Promise<LearnerView[]>{
  const identities=await portalResultStudents(user);
  if(!identities.length)return [];
  const ids=identities.map(identity=>identity.id);
  const docs=await CenterStudent.find({_id:{$in:ids},status:{$ne:'removed'}})
    .select('name school classGroup').lean<StudentDoc[]>();
  const byId=new Map(docs.map(doc=>[String(doc._id),doc]));
  const kept=identities.filter(identity=>byId.has(identity.id));
  if(!kept.length)return [];
  const rolls=await Promise.all(kept.map(async identity=>[
    identity.id,
    await CenterAttendance.find({'marks.student':byId.get(identity.id)!._id})
      .sort({day:-1,createdAt:-1}).limit(20).lean<AttendanceDoc[]>(),
  ] as const));
  const rollByStudent=new Map(rolls);
  const groupIds=new Set<string>();
  for(const identity of kept){
    const doc=byId.get(identity.id)!;
    if(doc.classGroup)groupIds.add(String(doc.classGroup));
    for(const row of rollByStudent.get(identity.id)||[])groupIds.add(String(row.classGroup));
  }
  const groups=groupIds.size
    ? await CenterClassGroup.find({_id:{$in:[...groupIds]}})
        .select('name level shift shifts room').lean<GroupDoc[]>()
    : [];
  const groupsById=new Map(groups.map(group=>[String(group._id),group]));
  const labels=scheduleLabels(locale);
  return kept.map(identity=>{
    const doc=byId.get(identity.id)!;
    const group=doc.classGroup?groupsById.get(String(doc.classGroup)):undefined;
    const className=group?localName(group.name,language):'';
    const schedule=group
      ? classScheduleText({shifts:group.shifts??[],shift:group.shift??'',room:group.room??''},labels,bnShiftLabels)
      : '';
    const attendance=(rollByStudent.get(identity.id)||[]).flatMap(row=>{
      const mark=(row.marks||[]).find(entry=>String(entry.student)===identity.id);
      if(!mark)return [];
      const at=groupsById.get(String(row.classGroup));
      return [{id:String(row._id),day:row.day,batch:at?localName(at.name,language):'—',status:mark.status}];
    });
    return {
      id:identity.id,
      name:localName(doc.name,language)||identity.name,
      grade:String(group?.level||'').trim()||className||'—',
      school:String(doc.school||''),
      batches:group?[{id:String(group._id),name:className,schedule}]:[],
      attendance,
    };
  });
}

/** Portal learner views for a signed-in student or parent, centre first with legacy fallback. */
export async function portalLearnerViews(
  user:{id:string;role:string},locale:string,
):Promise<LearnerView[]>{
  const language:Language=locale==='en'?'en':'bn';
  const centre=await centreLearnerViews(user,locale,language);
  if(centre.length)return centre;
  if(user.role==='student'){
    const profile=await Student.findOne({user:user.id}).lean();
    return profile?[await learnerView(profile,locale)]:[];
  }
  if(user.role==='parent'){
    const profiles=await Student.find({parent:user.id}).limit(50).lean();
    return Promise.all(profiles.map(profile=>learnerView(profile,locale)));
  }
  return [];
}
