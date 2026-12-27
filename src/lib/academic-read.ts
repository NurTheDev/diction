import {Student,Batch,Attendance,type IStudent} from '@/models/Academic';
import {User} from '@/models/User';
import {CenterClassGroup,CenterStudent} from '@/models/CenterRecords';
import {CenterAttendance} from '@/models/CenterAttendance';
import {portalResultStudents} from '@/lib/exams/student-results';
import {attendanceStreak,type AttendanceStreak} from '@/lib/attendance/streaks';
import {classScheduleText,type ScheduleLabels,SAVED_SHIFT_WORDS} from '@/lib/classes/class-shared';
import {localName} from '@/lib/portal/teacher-summary';
import {dhakaDay} from '@/lib/admin/today';
import bn from '@/messages/bn.json';
import en from '@/messages/en.json';
import type {Types} from 'mongoose';

export type LearnerView={id:string;name:string;grade:string;school:string;
  batches:{id:string;name:string;schedule:string;subjects?:{name:string;teachers:string[]}[]}[];
  attendance:{id:string;day:string;batch:string;status:string}[];
  streak?:AttendanceStreak};

type Language='bn'|'en';
type Name={bn:string;en?:string};
type StudentDoc={_id:Types.ObjectId;name:Name;school?:string;classGroup?:Types.ObjectId};
type GroupDoc={_id:Types.ObjectId;name:Name;level?:string;shift?:string;shifts?:string[];room?:string};
type RollMarkRow={_id:Types.ObjectId;classGroup:Types.ObjectId;day:string;status:string|null};
type RollMark=RollMarkRow&{status:string};

const scheduleLabels=(locale:string):ScheduleLabels=>{
  const catalog=locale==='en'?en.classAdmin:bn.classAdmin;
  return {morning:catalog.shiftMorning,day:catalog.shiftDay,evening:catalog.shiftEvening,night:catalog.shiftNight,room:catalog.room};
};
const bnShiftLabels=SAVED_SHIFT_WORDS;

/** Legacy batch academics provide enrollment and attendance only. Exam results live in
 * the centre's /dashboard/results and /parent/results, not in a second batch-exam system. */
export async function learnerView(profile:IStudent & {_id:Types.ObjectId},locale:string,today=dhakaDay()):Promise<LearnerView>{
  const [user,batches,attendance]=await Promise.all([
    User.findById(profile.user).select('name').lean(),
    Batch.find({_id:{$in:profile.batches}}).lean(),
    Attendance.find({student:profile._id,batch:{$in:profile.batches}})
      .sort({day:-1,createdAt:-1}).lean(),
  ]);
  const names=new Map(batches.map(batch=>[String(batch._id),locale==='bn'?batch.titleBn:batch.titleEn]));
  const teacherIds=batches.flatMap(batch=>(batch.subjectAssignments||[]).flatMap(subject=>subject.teachers));
  const teachers=teacherIds.length?await User.find({_id:{$in:teacherIds},role:'teacher'}).select('name').lean():[];
  const teacherNames=new Map(teachers.map(teacher=>[String(teacher._id),teacher.name]));
  const rows=attendance.map(row=>({id:String(row._id),day:row.day,
    batch:names.get(String(row.batch))||'—',status:row.status}));
  return {id:String(profile._id),name:user?.name||'—',grade:profile.grade,school:profile.school,
    batches:batches.map(batch=>({id:String(batch._id),name:locale==='bn'?batch.titleBn:batch.titleEn,
      schedule:(locale==='bn'?batch.scheduleBn:batch.scheduleEn)||'',
      subjects:(batch.subjectAssignments||[]).map(subject=>({name:locale==='bn'?subject.subjectBn:subject.subjectEn,teachers:subject.teachers.map(id=>teacherNames.get(String(id))||'—')}))})),
    attendance:rows.slice(0,20),streak:attendanceStreak(attendance,today)};
}

/** The one identity rule of this file: which centre students an account may read. */
const linkedStudents=(user:{id:string;role:string})=>portalResultStudents(user);

/**
 * Roadmap #44 · The portal's one read of a learner: centre records for an account linked to a
 * `CenterStudent`, legacy `Student`/`Batch`/`Attendance` only when no linked centre record resolves.
 *
 * Identity comes from `portalResultStudents` — the same rule the results screens use — and nowhere
 * else. Centre attendance is `CenterAttendance` marks for that student; legacy data is never merged
 * with centre rows and nothing legacy is deleted.
 */
async function centreLearnerViews(
  user:{id:string;role:string},locale:string,language:Language,today:string,
):Promise<LearnerView[]>{
  const identities=await linkedStudents(user);
  if(!identities.length)return [];
  const ids=identities.map(identity=>identity.id);
  const docs=await CenterStudent.find({_id:{$in:ids},status:{$ne:'removed'}})
    .select('name school classGroup').lean<StudentDoc[]>();
  const byId=new Map(docs.map(doc=>[String(doc._id),doc]));
  const kept=identities.filter(identity=>byId.has(identity.id));
  if(!kept.length)return [];
  const rolls=await Promise.all(kept.map(async identity=>{
    const doc=byId.get(identity.id)!;
    const rows=await CenterAttendance.aggregate<RollMarkRow>([
      {$match:{'marks.student':doc._id}},
      {$sort:{day:-1,createdAt:-1}},
      {$project:{classGroup:1,day:1,status:{$arrayElemAt:[{$map:{
        input:{$filter:{input:'$marks',as:'m',cond:{$eq:['$$m.student',doc._id]}}},
        as:'m',in:'$$m.status',
      }},0]}}},
    ]);
    return [identity.id,rows.filter((row):row is RollMark=>typeof row.status==='string')] as const;
  }));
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
    const rows=rollByStudent.get(identity.id)||[];
    const attendance=rows.slice(0,20).map(row=>{
      const at=groupsById.get(String(row.classGroup));
      return {id:String(row._id),day:row.day,batch:at?localName(at.name,language):'—',status:row.status};
    });
    return {
      id:identity.id,
      name:localName(doc.name,language)||identity.name,
      grade:String(group?.level||'').trim()||className||'—',
      school:String(doc.school||''),
      batches:group?[{id:String(group._id),name:className,schedule}]:[],
      attendance,
      streak:attendanceStreak(rows,today),
    };
  });
}

/** Portal learner views for a signed-in student or parent, centre first with legacy fallback. */
export async function portalLearnerViews(
  user:{id:string;role:string},locale:string,today=dhakaDay(),
):Promise<LearnerView[]>{
  const language:Language=locale==='en'?'en':'bn';
  const centre=await centreLearnerViews(user,locale,language,today);
  if(centre.length)return centre;
  if(user.role==='student'){
    const profile=await Student.findOne({user:user.id}).lean();
    return profile?[await learnerView(profile,locale,today)]:[];
  }
  if(user.role==='parent'){
    const profiles=await Student.find({parent:user.id}).limit(50).lean();
    return Promise.all(profiles.map(profile=>learnerView(profile,locale,today)));
  }
  return [];
}

export type AttendanceHistoryRow={id:string;student:string;batch:string;day:string;status:string};
/**
 * One page of the whole roll-call history: the centre's own daily roll for a linked account, the old
 * batch register only when no centre record is linked — the same rule as the portal home above it.
 */
export async function attendanceHistory(user:{id:string;role:'student'|'parent'},locale:string,page:number,size=20)
  :Promise<{total:number;rows:AttendanceHistoryRow[]}>{
  const language:Language=locale==='en'?'en':'bn',skip=(page-1)*size;
  const identities=await linkedStudents(user);
  if(identities.length){
    const docs=await CenterStudent.find({_id:{$in:identities.map(identity=>identity.id)},status:{$ne:'removed'}}).select('name').lean<StudentDoc[]>();
    const names=new Map(docs.map(doc=>[String(doc._id),localName(doc.name,language)])),ids=docs.map(doc=>doc._id);
    const [found]=ids.length?await CenterAttendance.aggregate<{rows:{_id:Types.ObjectId;classGroup:Types.ObjectId;day:string;marks:{student:Types.ObjectId;status:string}}[];count:{total:number}[]}>([
      {$match:{'marks.student':{$in:ids}}},{$project:{classGroup:1,day:1,marks:1}},{$unwind:'$marks'},{$match:{'marks.student':{$in:ids}}},
      {$facet:{rows:[{$sort:{day:-1,'marks.student':1,_id:-1}},{$skip:skip},{$limit:size}],count:[{$count:'total'}]}},
    ]):[];
    const rows=found?.rows||[];
    const groups=await CenterClassGroup.find({_id:{$in:rows.map(row=>row.classGroup)}}).select('name').lean<GroupDoc[]>();
    const classes=new Map(groups.map(group=>[String(group._id),localName(group.name,language)]));
    return {total:found?.count[0]?.total||0,rows:rows.map(row=>({id:`${String(row._id)}:${String(row.marks.student)}`,day:row.day,status:row.marks.status,
      student:names.get(String(row.marks.student))||'—',batch:classes.get(String(row.classGroup))||'—'}))};
  }
  const profiles=await Student.find(user.role==='student'?{user:user.id}:{parent:user.id})
    .select('user batches').limit(user.role==='student'?1:50).lean();
  if(!profiles.length)return {total:0,rows:[]};
  const scope=profiles.map(profile=>({student:profile._id,batch:{$in:profile.batches}}));
  const [total,attendance,accounts]=await Promise.all([
    Attendance.countDocuments({$or:scope}),
    Attendance.find({$or:scope}).select('student batch day status').sort({day:-1,createdAt:-1,_id:-1}).skip(skip).limit(size).lean(),
    User.find({_id:{$in:profiles.map(profile=>profile.user)}}).select('name').lean(),
  ]);
  const batches=await Batch.find({_id:{$in:attendance.map(row=>row.batch)}}).select('titleBn titleEn').lean();
  const accountNames=new Map(accounts.map(account=>[String(account._id),account.name]));
  const names=new Map(profiles.map(profile=>[String(profile._id),accountNames.get(String(profile.user))||'—']));
  const batchNames=new Map(batches.map(batch=>[String(batch._id),locale==='bn'?batch.titleBn:batch.titleEn]));
  return {total,rows:attendance.map(row=>({id:String(row._id),day:row.day,status:row.status,
    student:names.get(String(row.student))||'—',batch:batchNames.get(String(row.batch))||'—'}))};
}
