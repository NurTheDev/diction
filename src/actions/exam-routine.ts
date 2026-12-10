'use server';
import {randomUUID} from 'node:crypto';
import mongoose from 'mongoose';
import {redirect} from 'next/navigation';
import {revalidatePath} from 'next/cache';
import {getCurrentUser} from '@/lib/current-user';
import {getExamScope} from '@/lib/exams/exam-actor';
import {CenterActivityLog,CenterClassGroup,CenterExam,CenterExamResult,CenterSettings,CenterStudent} from '@/models/CenterRecords';
import {CenterExamRoutine} from '@/models/CenterExamRoutine';
import {rangesToBands,DEFAULT_GRADING_RANGES} from '@/lib/exams/vocab';
import {keyOf,shiftsOf,validateEntry,validMonth} from '@/lib/exam-routine/rules';
import {asciiDigits} from '@/lib/admin/format';
import {acquireCenterLocks} from '@/lib/center/import-locks';
import {registerExamAdmissionsForNewDraft} from '@/lib/exams/exam-only-roster';
const get=(f:FormData,k:string)=>String(f.get(k)||'').trim();
const yearMonth=(d:string)=>d.slice(0,7);
const errors=new Set(['INVALID_ENTRY','INVALID_SCOPE','STALE','RESULTS_LOCKED','DUPLICATE','UNAVAILABLE','FAILED']);
async function actor(){
  const user=await getCurrentUser(),scope=await getExamScope('examRoutine');
  if(!user||user.mustChangePassword||!scope||!scope.write||!['teacher','staff','admin','superadmin','exam_manager'].includes(scope.role))throw Error('INVALID_SCOPE');
  // A disabled role cannot write even when the session is still valid.
  const settings=await CenterSettings.findOne({}).select('disabledRoles').lean() as {disabledRoles?:string[]}|null;
  if(settings?.disabledRoles?.includes(scope.role))throw Error('INVALID_SCOPE');
  return scope;
}
function refresh(){for(const locale of ['en','bn'])for(const path of ['/admin/students/exam-routine','/teacher/exam-routine','/dashboard','/dashboard/exam-routine','/parent/exam-routine','/teacher/exams','/admin/center-exams'])revalidatePath(`/${locale}${path}`)}
export async function saveExamRoutine(form:FormData):Promise<void>{
  const locale=get(form,'locale')==='en'?'en':'bn',role=get(form,'section')==='teacher'?'teacher':'admin/students';
  const classId=get(form,'classId'),shift=get(form,'shift'),month=get(form,'month');let failure='';
  try{
    const scope=await actor();
    if((scope.role==='teacher')!==(role==='teacher')||!mongoose.isValidObjectId(classId)||!validMonth(month)||!shift||
       (scope.classGroups&&!scope.classGroups.includes(classId)))throw Error('INVALID_SCOPE');
    const group=await CenterClassGroup.findOne({_id:classId,active:true}).select('shifts shift name').lean<{shifts?:string[];shift?:string;name:{bn:string;en?:string}}|null>();
    if(!group||!shiftsOf(group).includes(shift))throw Error('INVALID_SCOPE');
    const op=get(form,'operation'),id=get(form,'id');
    const date=get(form,'date'),subject=get(form,'subject'),syllabus=get(form,'syllabus').replace(/\r\n/g,'\n');
    const fullMarks=Number(asciiDigits(get(form,'fullMarks'))),passMarks=Number(asciiDigits(get(form,'passMarks')));
    if(op!=='delete')validateEntry({date,month,subject,syllabus,fullMarks,passMarks});
    const session=await mongoose.startSession();
    try{await session.withTransaction(async()=>{
      if(id){
        if(!mongoose.isValidObjectId(id))throw Error('STALE');
        const row=await CenterExamRoutine.findOne({_id:id,classGroup:classId,shift,month}).session(session);
        if(!row||Number(get(form,'revision'))!==row.revision)throw Error('STALE');
        const exam=await CenterExam.findById(row.exam).session(session);
        if(!exam)throw Error('UNAVAILABLE');
        const hasResults=!!await CenterExamResult.exists({exam:exam._id}).session(session);
        if(op==='delete'){
          if(hasResults||exam.status!=='draft')throw Error('RESULTS_LOCKED');
          await CenterExamRoutine.deleteOne({_id:row._id,revision:row.revision},{session});
          await CenterExam.deleteOne({_id:exam._id,status:'draft'},{session});
          await CenterActivityLog.create([{actor:scope.userId,action:'exam.routine.removed',target:row._id,after:{classId,shift,month,date:row.date,subject:row.subject}}],{session});
          return;
        }
        if(op!=='save')throw Error('INVALID_ENTRY');
        const shapeChanged=row.date!==date||row.subject!==subject||row.fullMarks!==fullMarks||row.passMarks!==passMarks;
        if(shapeChanged&&(hasResults||exam.status!=='draft'))throw Error('RESULTS_LOCKED');
        if(row.date===date&&row.subject===subject&&row.syllabus===syllabus&&row.fullMarks===fullMarks&&row.passMarks===passMarks)return;
        const collision=await CenterExamRoutine.exists({_id:{$ne:row._id},classGroup:classId,shift,date,subjectKey:keyOf(subject)}).session(session);
        if(collision)throw Error('DUPLICATE');
        const version={date:row.date,subject:row.subject,syllabus:row.syllabus,fullMarks:row.fullMarks,passMarks:row.passMarks,at:new Date(),by:scope.userId,reason:get(form,'reason').slice(0,500)};
        if(shapeChanged){exam.date=date;exam.name={bn:`${subject} · ${shift}`,en:''};exam.subjects=[{name:{bn:subject,en:''},fullMarks,passMarks}] as typeof exam.subjects;await exam.save({session})}
        const changed=await CenterExamRoutine.updateOne({_id:row._id,revision:row.revision},{$set:{date,subject,subjectKey:keyOf(subject),syllabus,fullMarks,passMarks,updatedBy:scope.userId},$push:{history:version},$inc:{revision:1}},{session,runValidators:true});
        if(changed.modifiedCount!==1)throw Error('STALE');
        await CenterActivityLog.create([{actor:scope.userId,action:'exam.routine.changed',target:row._id,before:version,after:{date,subject,syllabus,fullMarks,passMarks}}],{session});
      }else{
        if(op!=='save')throw Error('INVALID_ENTRY');
        const requestId=get(form,'requestId');if(!/^[a-f0-9-]{36}$/.test(requestId))throw Error('INVALID_ENTRY');
        const replay=await CenterExamRoutine.findOne({requestId}).session(session);
        if(replay){if(String(replay.createdBy)!==scope.userId||String(replay.classGroup)!==classId||replay.month!==month||replay.shift!==shift||replay.date!==date||replay.subject!==subject||replay.syllabus!==syllabus||replay.fullMarks!==fullMarks||replay.passMarks!==passMarks)throw Error('STALE');return}
        if(await CenterExamRoutine.exists({classGroup:classId,shift,date,subjectKey:keyOf(subject)}).session(session))throw Error('DUPLICATE');
        await acquireCenterLocks([`exam-class:${classId.toLowerCase()}`],session);
        const [exam]=await CenterExam.create([{requestId:randomUUID(),createdBy:scope.userId,name:{bn:`${subject} · ${shift}`,en:''},date,type:'monthly',
          classGroups:[classId],examShift:shift,subjects:[{name:{bn:subject,en:''},fullMarks,passMarks}],gradeBands:rangesToBands(DEFAULT_GRADING_RANGES).map(b=>({min:b.min,label:b.label,point:b.point})),scaleName:'default',status:'draft'}],{session});
        await registerExamAdmissionsForNewDraft(exam,scope.userId,session);
        const [created]=await CenterExamRoutine.create([{requestId,classGroup:classId,shift,month:yearMonth(date),date,subject,subjectKey:keyOf(subject),syllabus,fullMarks,passMarks,exam:exam._id,createdBy:scope.userId,updatedBy:scope.userId}],{session});
        await CenterActivityLog.create([{actor:scope.userId,action:'exam.routine.published',target:created._id,after:{classId,shift,month,date,subject,exam:exam._id}}],{session});
      }
    })}finally{await session.endSession()}
    refresh();
  }catch(e){const code=e instanceof Error?e.message:'FAILED';failure=errors.has(code)?code:(e instanceof Error&&('code' in e)&&e.code===11000?'DUPLICATE':'FAILED');console.error('Exam routine change refused:',failure)}
  redirect(`/${locale}/${role}/exam-routine?class=${encodeURIComponent(classId)}&shift=${encodeURIComponent(shift)}&month=${encodeURIComponent(month)}`+(failure?`&error=${failure}`:'&notice=saved'));
}
/** Assign an actual shift to an enrolled child; never infer one for a multi-shift class. */
export async function assignStudentExamShift(form:FormData):Promise<void>{
  const locale=get(form,'locale')==='en'?'en':'bn',id=get(form,'student'),shift=get(form,'shift');let error='';
  try{
    const scope=await actor();if(!['admin','superadmin'].includes(scope.role)||!mongoose.isValidObjectId(id))throw Error('INVALID_SCOPE');
    const student=await CenterStudent.findOne({_id:id,status:{$ne:'removed'}}).select('classGroup examShift revision');
    if(!student)throw Error('UNAVAILABLE');
    const group=await CenterClassGroup.findById(student.classGroup).select('shift shifts').lean<{shift?:string;shifts?:string[]}|null>();
    if(!group||!shiftsOf(group).includes(shift))throw Error('INVALID_SCOPE');
    const old=String(student.examShift||'');
    if(old!==shift){
      const revision=Number(student.revision||0);
      const changed=await CenterStudent.updateOne({_id:student._id,classGroup:student.classGroup,status:{$ne:'removed'},
        ...(revision===0?{$or:[{revision:0},{revision:{$exists:false}}]}:{revision})},
        {$set:{examShift:shift},$inc:{revision:1}},{runValidators:true});
      if(changed.modifiedCount!==1)throw Error('STALE');
      await CenterActivityLog.create({actor:scope.userId,action:'student.examShift',target:student._id,before:{shift:old},after:{shift}});
    }
    for(const language of ['en','bn']){revalidatePath(`/${language}/admin/students/${id}`);revalidatePath(`/${language}/dashboard`);revalidatePath(`/${language}/dashboard/exam-routine`)}
  }catch{error='INVALID_SCOPE'}
  redirect(`/${locale}/admin/students/${encodeURIComponent(id)}`+(error?`?examShiftError=${error}`:'?examShiftSaved=1'));
}
