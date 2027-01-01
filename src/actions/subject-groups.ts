'use server';
/** Science / Commerce / Arts: who is in which, and which subjects each one sits. */
import mongoose from 'mongoose';
import {revalidatePath} from 'next/cache';
import {requireFeaturePermission} from '@/lib/admin/guard';
import {getExamScope} from '@/lib/exams/exam-actor';
import {STUDENT_GROUPS,isStudentGroup,readPlan,type StudentGroup} from '@/lib/exams/subject-groups';
import {CenterActivityLog,CenterExamAdmission,CenterSettings,CenterStudent} from '@/models/CenterRecords';
import {Lead} from '@/models/Lead';

export interface GroupState{status:'idle'|'ok'|'error';count?:number;reason?:'nobody'|'invalid'|'failed'}
const refresh=()=>{for(const lang of ['bn','en'])revalidatePath(`/${lang}/admin/students/groups`)};
const NO_GROUP={group:{$nin:STUDENT_GROUPS}};

/** One write for many students. A changed group forgets the old differences: they were about the old group. */
async function give(group:StudentGroup|'',students:string[],examOnly:string[],actor:string):Promise<number>{
  const change={$set:{group,subjectsOff:[],subjectsOn:[]}},other={group:group?{$ne:group}:{$in:STUDENT_GROUPS}};
  const session=await mongoose.startSession();let count=0;
  try{await session.withTransaction(async()=>{
    const one=await CenterStudent.updateMany({_id:{$in:students},status:{$ne:'removed'},...other},{...change,$inc:{revision:1}},{session,runValidators:true});
    const two=await CenterExamAdmission.updateMany({_id:{$in:examOnly},...other},change,{session,runValidators:true});
    count=one.modifiedCount+two.modifiedCount;
    if(count)await CenterActivityLog.create([{actor,action:'student.group',target:new mongoose.Types.ObjectId((students[0]||examOnly[0])),after:{group,students,examOnly}}],{session});
  })}finally{await session.endSession()}
  return count;
}

export async function setStudentGroupsAction(_:GroupState,form:FormData):Promise<GroupState>{
  const user=await requireFeaturePermission('students');
  const group=String(form.get('group')||''),students=form.getAll('student').map(String);
  // Exam-only students are kept with the exam money, so they need that door too.
  const examOnly=(await getExamScope())?.publish?form.getAll('examOnly').map(String):[];
  if(group!=='none'&&!isStudentGroup(group)||[...students,...examOnly].some(id=>!mongoose.isValidObjectId(id))||students.length+examOnly.length>1000)return {status:'error',reason:'invalid'};
  if(!students.length&&!examOnly.length)return {status:'error',reason:'nobody'};
  try{const count=await give(isStudentGroup(group)?group:'',students,examOnly,user.id);refresh();return {status:'ok',count}}
  catch{return {status:'error',reason:'failed'}}
}

/** The group a visitor already told the front desk, given to the student they became. Never replaces one. */
export async function groupsFromVisitorsAction(_:GroupState,form:FormData):Promise<GroupState>{
  const user=await requireFeaturePermission('students'),classGroup=String(form.get('class')||'');
  if(!mongoose.isValidObjectId(classGroup))return {status:'error',reason:'invalid'};
  try{
    const missing=await CenterStudent.find({classGroup,status:{$ne:'removed'},...NO_GROUP}).select('_id').lean<{_id:mongoose.Types.ObjectId}[]>();
    const leads=await Lead.find({student:{$in:missing.map(row=>row._id)},group:{$in:STUDENT_GROUPS}}).select('student group').lean<{student:mongoose.Types.ObjectId;group:StudentGroup}[]>();
    let count=0;
    for(const group of STUDENT_GROUPS){
      const students=leads.filter(lead=>lead.group===group).map(lead=>String(lead.student));
      if(students.length)count+=await give(group,students,[],user.id);
    }
    refresh();return {status:'ok',count};
  }catch{return {status:'error',reason:'failed'}}
}

/** The list every exam reads. Saved marks and published results are never touched by it. */
export async function saveSubjectPlanAction(_:GroupState,form:FormData):Promise<GroupState>{
  const scope=await getExamScope();
  if(!scope?.scale)return {status:'error',reason:'failed'};
  const reset=form.get('reset')==='yes',plan=reset?null:readPlan(Object.fromEntries(form));
  if(!reset&&!plan)return {status:'error',reason:'invalid'};
  const before=await CenterSettings.findOne({key:'main'}).select('subjectGroups').lean<{_id:mongoose.Types.ObjectId;subjectGroups?:unknown}|null>();
  const saved=await CenterSettings.findOneAndUpdate({key:'main'},plan?{$set:{subjectGroups:plan}}:{$unset:{subjectGroups:1}},{upsert:true,new:true,runValidators:true}).select('_id').lean<{_id:mongoose.Types.ObjectId}>();
  await CenterActivityLog.create({actor:scope.userId,action:'exam.subjectGroups',target:saved!._id,before:before?.subjectGroups??null,after:plan});
  refresh();
  for(const lang of ['bn','en'])revalidatePath(`/${lang}`);
  return {status:'ok'};
}
