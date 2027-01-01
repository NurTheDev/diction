/** The database half of `subject-groups.ts`: the owner's list, and who is not in an exam because of it. */
import type mongoose from 'mongoose';
import {CenterExam,CenterExamAdmission,CenterExamResult,CenterSettings,CenterStudent} from '../../models/CenterRecords';
import type {MovedStudent} from './exam-roster';
import {DEFAULT_SUBJECT_PLAN,PLAN_PARTS,STUDENT_GROUPS,groupSubjectIds,type GroupChoice,type SubjectPlan} from './subject-groups';

type Id=mongoose.Types.ObjectId;
/** The saved list, or the built-in one while nobody has changed it. */
export async function subjectPlan(session:mongoose.ClientSession|null=null):Promise<SubjectPlan>{
  const saved=(await CenterSettings.findOne({key:'main'}).select('subjectGroups').session(session).lean<{subjectGroups?:Partial<SubjectPlan>}|null>())?.subjectGroups;
  return saved&&PLAN_PARTS.every(part=>saved[part]?.length)?saved as SubjectPlan:DEFAULT_SUBJECT_PLAN;
}

/** An exam-only student's group lives on their admission; an exam holds only a registration of it. */
export async function guestGroups(guests:readonly {_id:Id;admission?:Id}[],session:mongoose.ClientSession|null=null):Promise<Map<string,GroupChoice>>{
  const linked=guests.filter(guest=>guest.admission);
  if(!linked.length)return new Map();
  const rows=await CenterExamAdmission.find({_id:{$in:linked.map(guest=>guest.admission)}}).select('group subjectsOff subjectsOn').session(session).lean<(GroupChoice&{_id:Id})[]>();
  const byId=new Map(rows.map(row=>[String(row._id),row]));
  return new Map(linked.flatMap(guest=>{const row=byId.get(String(guest.admission));return row?[[String(guest._id),row] as const]:[]}));
}

/** Per exam, the active students of these classes who have no subject in it. */
export async function notSitting(examIds:readonly Id[],classIds:readonly (Id|string)[]):Promise<Map<string,string[]>>{
  const away=new Map<string,string[]>();
  if(!examIds.length||!classIds.length)return away;
  const [plan,exams]=await Promise.all([subjectPlan(),CenterExam.find({_id:{$in:examIds}}).select('classGroups movedStudents subjects._id subjects.name subjects.groups subjectSelections.student excludedStudents.student')
    .lean<{_id:Id;movedStudents?:MovedStudent[];classGroups:Id[];subjects:{_id:Id;name:{bn:string};groups?:string[]}[];subjectSelections?:{student:Id}[];excludedStudents?:{student:Id}[]}[]>()]);
  const asked=new Set(classIds.map(String)),moved=exams.flatMap(exam=>(exam.movedStudents||[]).filter(row=>asked.has(String(row.classGroup))).map(row=>row.student));
  const students=await CenterStudent.find({status:'active',group:{$in:STUDENT_GROUPS},$or:[{classGroup:{$in:classIds}},...(moved.length?[{_id:{$in:moved}}]:[])]}).select('classGroup group subjectsOff subjectsOn').limit(5001).lean<(GroupChoice&{_id:Id;classGroup:Id})[]>();
  if(!students.length)return away;
  const out=exams.map(exam=>{
    const sat=new Set((exam.movedStudents||[]).filter(row=>asked.has(String(row.classGroup))).map(row=>String(row.student)));
    const classes=new Set(exam.classGroups.map(String)),decided=new Set([...(exam.subjectSelections||[]),...(exam.excludedStudents||[])].map(row=>String(row.student)));
    const subjects=exam.subjects.map(subject=>({id:String(subject._id),name:subject.name.bn,groups:subject.groups}));
    return {exam:exam._id,students:students.filter(student=>(classes.has(String(student.classGroup))||sat.has(String(student._id)))&&!decided.has(String(student._id))&&!groupSubjectIds(plan,student,subjects)?.length).map(student=>student._id)};
  }).filter(row=>row.students.length);
  if(!out.length)return away;
  // Marks saved before the group was known still put a student on the roster.
  const marked=new Set((await CenterExamResult.find({exam:{$in:out.map(row=>row.exam)},student:{$in:out.flatMap(row=>row.students)}}).select('exam student').lean<{exam:Id;student:Id}[]>()).map(row=>`${row.exam}:${row.student}`));
  for(const row of out)away.set(String(row.exam),row.students.filter(id=>!marked.has(`${row.exam}:${id}`)).map(String));
  return away;
}
/** For counters: how many they are. */
export async function notSittingCounts(examIds:readonly Id[],classIds:readonly (Id|string)[]):Promise<Map<string,number>>{
  return new Map([...await notSitting(examIds,classIds)].map(([exam,students])=>[exam,students.length]));
}
