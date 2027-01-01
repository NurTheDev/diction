import 'server-only';
/** Writing one line of the exam routine with the draft exam its marks go in. Always inside a transaction. */
import {randomUUID} from 'node:crypto';
import mongoose from 'mongoose';
import bn from '@/messages/bn.json';
import {CenterActivityLog,CenterExam,CenterExamResult} from '@/models/CenterRecords';
import {CenterExamRoutine} from '@/models/CenterExamRoutine';
import {registerExamAdmissionsForNewDraft} from '@/lib/exams/exam-only-roster';
import type {StudentGroup} from '@/lib/exams/subject-groups';
import {DEFAULT_GRADING_RANGES,rangesToBands} from '@/lib/exams/vocab';
import {lineKey} from './rules';

export interface EntryText{date:string;subject:string;syllabus:string;fullMarks:number;passMarks:number}
export interface EntryPlace{classId:string;shift:string}
/** The two halves of Mathematics on two days must not carry one name in the marks list. */
const examName=(subject:string,shift:string,groups:readonly StudentGroup[])=>[subject,shift,groups.map(group=>bn.exams.groups[group]).join(', ')].filter(Boolean).join(' · ');
const subjectOf=({subject,fullMarks,passMarks}:EntryText,groups:readonly StudentGroup[])=>({name:{bn:subject,en:''},fullMarks,passMarks,...(groups.length?{groups}:{})});

/** One exam on the routine, with the draft exam its marks are written in. The caller holds the class's lock. */
export async function createEntry({requestId,classId,shift,groups=[],...text}:EntryText&EntryPlace&{requestId:string;groups?:StudentGroup[]},userId:string,session:mongoose.ClientSession){
  const {date,subject,syllabus,fullMarks,passMarks}=text,month=date.slice(0,7);
  const [exam]=await CenterExam.create([{requestId:randomUUID(),createdBy:userId,name:{bn:examName(subject,shift,groups),en:''},date,type:'monthly',
    classGroups:[classId],examShift:shift,subjects:[subjectOf(text,groups)],gradeBands:rangesToBands(DEFAULT_GRADING_RANGES).map(b=>({min:b.min,label:b.label,point:b.point})),scaleName:'default',status:'draft'}],{session});
  await registerExamAdmissionsForNewDraft(exam,userId,session);
  const [created]=await CenterExamRoutine.create([{requestId,classGroup:classId,shift,month,date,subject,subjectKey:lineKey(subject,groups),groups,syllabus,fullMarks,passMarks,exam:exam._id,createdBy:userId,updatedBy:userId}],{session});
  await CenterActivityLog.create([{actor:userId,action:'exam.routine.published',target:created._id,after:{classId,shift,month,date,subject,exam:exam._id}}],{session});
}

/** The line and its exam, when nobody changed the line since it was read. `locked`: marks are written or the result is out. */
export async function openEntry(id:string,place:EntryPlace&{month:string},revision:number,session:mongoose.ClientSession){
  if(!mongoose.isValidObjectId(id))throw Error('STALE');
  const row=await CenterExamRoutine.findOne({_id:id,classGroup:place.classId,shift:place.shift,month:place.month}).session(session);
  if(!row||revision!==row.revision)throw Error('STALE');
  const exam=await CenterExam.findById(row.exam).session(session);
  if(!exam)throw Error('UNAVAILABLE');
  return {row,exam,locked:exam.status!=='draft'||!!await CenterExamResult.exists({exam:exam._id}).session(session)};
}

/** Changes one line; its exam follows. After the first mark only the syllabus can change. `groups` left out stays as it is. */
export async function changeEntry({row,exam,locked}:Awaited<ReturnType<typeof openEntry>>,text:EntryText&{groups?:StudentGroup[];reason?:string},userId:string,session:mongoose.ClientSession):Promise<void>{
  const {date,subject,syllabus,fullMarks,passMarks,reason=''}=text,had=[...(row.groups||[])] as StudentGroup[],groups=text.groups||had;
  const subjectKey=lineKey(subject,groups);
  const shapeChanged=row.date!==date||row.subject!==subject||row.fullMarks!==fullMarks||row.passMarks!==passMarks||lineKey('',had)!==lineKey('',groups);
  if(shapeChanged&&locked)throw Error('RESULTS_LOCKED');
  if(!shapeChanged&&row.syllabus===syllabus)return;
  if(await CenterExamRoutine.exists({_id:{$ne:row._id},classGroup:row.classGroup,shift:row.shift,date,subjectKey}).session(session))throw Error('DUPLICATE');
  const version={date:row.date,subject:row.subject,syllabus:row.syllabus,fullMarks:row.fullMarks,passMarks:row.passMarks,at:new Date(),by:userId,reason:reason.slice(0,500)};
  if(shapeChanged){exam.date=date;exam.name={bn:examName(subject,row.shift,groups),en:''};exam.subjects=[subjectOf(text,groups)] as typeof exam.subjects;await exam.save({session})}
  const changed=await CenterExamRoutine.updateOne({_id:row._id,revision:row.revision},{$set:{date,subject,subjectKey,groups,syllabus,fullMarks,passMarks,updatedBy:userId},$push:{history:version},$inc:{revision:1}},{session,runValidators:true});
  if(changed.modifiedCount!==1)throw Error('STALE');
  await CenterActivityLog.create([{actor:userId,action:'exam.routine.changed',target:row._id,before:version,after:{date,subject,syllabus,fullMarks,passMarks}}],{session});
}
