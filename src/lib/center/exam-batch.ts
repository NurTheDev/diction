/**
 * Internal transaction engines for the centre's exams. Live authorization and flags must be enforced by
 * callers (`lib/exams/exam-scope` decides who may write, and the actions ask it before coming here).
 *
 * The rules this layer keeps, because a result is a document about a child and every one of them is a
 * way of not writing a wrong one:
 *
 *   • **Every write is a transaction with the locks taken first.** Marks for one student take the exam
 *     lock and that student's lock, in a sorted order, so two teachers saving in the same second cannot
 *     interleave: one wins, the other gets a refusal rather than a half-written row.
 *   • **A request id makes a create replayable.** A retried submission that carries the same id and the
 *     same shape returns the exam it already made; the same id with a DIFFERENT shape is a conflict, not
 *     a second exam, because "the button was pressed twice" and "two exams were asked for" look
 *     identical from the network and only the payload can tell them apart.
 *   • **Marks are revision-checked.** A save names the revision it read; if the row moved on, the write
 *     is refused as stale instead of overwriting somebody else's mark.
 *   • **A published exam is frozen.** Marks cannot be entered against it, and its shape cannot be
 *     edited; an owner who has to correct it unpublishes first, which is logged and is the only door
 *     back into a draft.
 *   • **Position is a class fact.** Ranking happens inside the class group the student belongs to, ties
 *     share a position, and an absent student is left out entirely — so an exam covering three classes
 *     produces three 1st places, not one.
 */
import mongoose from 'mongoose';import {z} from 'zod';import {CenterExam,CenterExamResult,CenterExamParticipant,CenterExamAdmission,CenterStudent,CenterClassGroup,CenterActivityLog} from '@/models/CenterRecords';import {acquireCenterLocks,studentLock} from './import-locks';import {calculateExam,validateBands} from './exam-marks';import {pointFor} from '@/lib/exams/grading';
import {validExamScore,sumExamScores} from '@/lib/exams/score';
import {positionOf} from '@/lib/exams/grading';
import {applicableSubjects,choicesOf,subjectSelectionConfirmed} from '@/lib/exams/subject-selection';
import {groupSubjectIds,isStudentGroup,rememberChoice,type GroupChoice,type SubjectPlan} from '@/lib/exams/subject-groups';
import {guestGroups,subjectPlan} from '@/lib/exams/subject-plan';
import {asExamStudent,rosterFilter,type MovedStudent} from '@/lib/exams/exam-roster';
import {registerExamAdmissionsForNewDraft} from '@/lib/exams/exam-only-roster';
const id=z.string().regex(/^[a-f0-9]{24}$/i),uuid=z.string().uuid(),validDate=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(x=>{const d=new Date(x+'T00:00:00Z');return !isNaN(+d)&&d.toISOString().slice(0,10)===x});
const subjectInput=z.object({name:z.string().trim().min(1).max(100),full:z.number().int().min(1).max(10000),pass:z.number().int().min(0).max(10000),parts:z.array(z.object({name:z.string().trim().min(1).max(100),marks:z.number().int().min(1).max(10000)})).max(8).default([])});
const bandInput=z.object({min:z.number().int().min(0).max(100),label:z.string().trim().min(1).max(20),point:z.number().min(0).max(5).default(0)});
const examShape={classIds:z.array(id).min(1).max(12),name:z.string().trim().min(1).max(120),date:validDate,type:z.enum(['monthly','model_test','term','class_test','other']),scaleName:z.string().trim().max(80).default(''),subjects:z.array(subjectInput).min(1).max(24),bands:z.array(bandInput).min(1).max(12)};
const examShapeSchema=z.object(examShape),examInput=examShapeSchema.extend({requestId:uuid});
/** The two shape rules a schema cannot express on its own: a pass mark at or under its full mark, and
    a band list that is a scale (sorted, distinct, and reaching 0 — see validateBands). */
function checkShape(data:z.infer<typeof examShapeSchema>):void{
  if(data.subjects.some(s=>s.pass>s.full))throw Error('INVALID_EXAM');
  try{validateBands(data.bands.map(b=>({min:b.min,label:b.label})))}catch{throw Error('INVALID_EXAM')}
}
/** An exam's bands with the GPA point each one carries, sorted from the top down and re-validated. */
const bandsWithPoints=(exam:Ex)=>{const bands=[...exam.gradeBands].sort((a,b)=>b.min-a.min).map(b=>({min:b.min,label:b.label,point:b.point??0}));validateBands(bands.map(b=>({min:b.min,label:b.label})));return bands};

/* `allowedClasses` is the actor's slice of the exam: absent for an owner or an exam manager, who reach
   every class, and the assigned list for a teacher. The narrowing happens in here, inside the same
   transaction as the write, rather than in the caller — a check made outside the transaction is a check
   against a database that may have moved by the time the mark lands. */
const allowed=z.array(z.string()).optional();
/* Group 3: a mark may carry its component scores. They are context the grid typed, checked here against
   the subject's own parts, and stored so a result can show how it was built — never graded twice. */
const score=z.number().max(10000).refine(validExamScore).transform(value=>Math.round(value*100)/100);
const partShape=z.object({name:z.string().trim().min(1).max(200),obtained:score.nullable(),absent:z.boolean().optional()});
const markShape=z.object({subject:id,obtained:score.nullable(),absent:z.boolean(),parts:z.array(partShape).max(12).optional()});
const markInput=z.object({examId:id,studentId:id,version:z.number().int().min(-1),allowedClasses:allowed,marks:z.array(markShape).min(1).max(24)});
const batchInput=z.object({examId:id,allowedClasses:allowed,rows:z.array(z.object({studentId:id,version:z.number().int().min(-1),marks:z.array(markShape).min(1).max(24)})).min(1).max(500)});
type Ex={_id:mongoose.Types.ObjectId;examShift?:string;movedStudents?:MovedStudent[];requestId?:string;createdBy?:mongoose.Types.ObjectId;name:{bn:string};type:string;date:string;scaleName?:string;classGroups:mongoose.Types.ObjectId[];gradeBands:{min:number;label:string;point?:number}[];subjects:{_id:mongoose.Types.ObjectId;name:{bn:string};groups?:string[];fullMarks:number;passMarks:number;parts?:{name:{bn:string};marks:number}[]}[];status:string;requireSubjectSelection?:boolean;subjectSelections?:{student:mongoose.Types.ObjectId;subjects:mongoose.Types.ObjectId[];offered?:mongoose.Types.ObjectId[]}[];excludedStudents?:{student:mongoose.Types.ObjectId;classGroup?:mongoose.Types.ObjectId;guest?:boolean;result?:(Row&Record<string,unknown>)|null}[]};
type Row={_id:mongoose.Types.ObjectId;student:mongoose.Types.ObjectId;classGroup?:mongoose.Types.ObjectId;revision?:number;marks?:{subject:string;obtained:number|null;absent:boolean;parts?:{name:string;obtained:number|null;absent?:boolean}[]}[];total?:number;grade?:string;percentage?:number;position?:number};
/** An exam may be asked for one class at a time (the old single-class form) or several at once (R5). */
export function classIdsOf(input:unknown):string[]{const raw=(input as {classIds?:unknown;classId?:unknown})||{};const list=Array.isArray(raw.classIds)?raw.classIds:raw.classId?[raw.classId]:[];return [...new Set(list.map(x=>String(x).toLowerCase()))]}
const sortedIds=(list:{toString():string}[])=>list.map(x=>String(x).toLowerCase()).sort();
/**
 * The classes of this exam the actor may write into.
 *
 * A student outside it is refused as `STUDENT_UNAVAILABLE` — the same answer the engine already gives for a
 * student who is not in the exam at all, and deliberately so: to a caller who forged a row for another
 * teacher's class, the two cases are one sentence, and neither confirms who is in whose class.
 */
function reachable(exam:Ex,allowedClasses?:string[]){
  const classes=exam.classGroups.map(group=>String(group).toLowerCase());
  if(!allowedClasses?.length)return classes;
  const slice=new Set(allowedClasses.map(group=>group.toLowerCase()));
  return classes.filter(group=>slice.has(group));
}
/** Students left out of this exam, as lowercase ids. They are on no roster, so no write may reach them. */
const leftOut=(exam:Ex)=>new Set((exam.excludedStudents||[]).map(entry=>String(entry.student).toLowerCase()));
/** The derived half of a stored row, from marks already saved; an unfinished set of marks has no grade. */
function derived(exam:Ex,subjectIds:string[],marks:NonNullable<Row['marks']>){
  const bands=bandsWithPoints(exam);
  const calculated=marks.length&&marks.length===subjectIds.length?calculateExam(exam.subjects.filter(s=>subjectIds.includes(String(s._id))).map(s=>({id:String(s._id),full:s.fullMarks,pass:s.passMarks})),bands,
    marks.map(m=>({subject:String(m.subject),obtained:m.absent?null:m.obtained,absent:!!m.absent}))):null;
  if(calculated&&marks.some(mark=>mark.parts?.some(part=>part.absent))&&calculated.grade!=='ABSENT')calculated.grade='FAIL';
  return {total:calculated?.total??0,fullTotal:calculated?.fullTotal??0,percentage:calculated?.percentage??0,
    grade:calculated?.grade??'',point:calculated?pointFor(bands,calculated.percentage,calculated.grade):0};
}
/** One student's marks, recalculated, as the row stores them. Shared by the single save and the batch. */
function applyMarks(exam:Ex,studentId:string,version:number,marks:{subject:string;obtained:number|null;absent:boolean;parts?:{name:string;obtained:number|null;absent?:boolean}[]}[],actor:string,classGroup:string,applicable:string[]){
  if(marks.length!==applicable.length||new Set(marks.map(mark=>mark.subject.toLowerCase())).size!==applicable.length||marks.some(mark=>!applicable.includes(mark.subject.toLowerCase())))throw Error('INVALID_MARKS');
  /* A component score may not exceed the component's own ceiling, and the components may not add up to
     more than the subject's total: the grid refuses these as they are typed, and the engine refuses them
     again here, because a stored result is read by people who never saw the grid. */
  for(const mark of marks){
    if(!mark.parts?.length)continue;
    const subject=exam.subjects.find(s=>String(s._id).toLowerCase()===mark.subject.toLowerCase());
    const defs=subject?.parts||[];
    if(mark.parts.length>defs.length)throw Error('INVALID_MARKS');
    const scoredParts:number[]=[];
    for(let i=0;i<mark.parts.length;i+=1){
      const got=mark.parts[i].obtained;
      if(mark.parts[i].absent){if(got!==null)throw Error('INVALID_MARKS');continue}
      if(got==null)continue;
      if(!validExamScore(got)||got>defs[i].marks)throw Error('INVALID_MARKS');
      scoredParts.push(got);
    }
    if(mark.obtained!=null&&mark.parts.every(part=>part.obtained!=null||part.absent)&&sumExamScores(scoredParts)!==mark.obtained)throw Error('INVALID_MARKS');
  }
  const normalized=marks.map(m=>({...m,parts:m.parts||[],subject:m.subject.toLowerCase()})),bands=bandsWithPoints(exam);
  const calculated=calculateExam(exam.subjects.filter(s=>applicable.includes(String(s._id))).map(s=>({id:String(s._id),full:s.fullMarks,pass:s.passMarks})),bands,normalized);
  // A missed component is not a zero: retain the MCQ score but fail the result, rather than erasing the whole sitting.
  if(calculated.grade!=='ABSENT'&&normalized.some(m=>m.parts?.some(p=>p.absent))){calculated.grade='FAIL';calculated.failed=true}
  return {value:{classGroup,marks:normalized,total:calculated.total,fullTotal:calculated.fullTotal,percentage:calculated.percentage,grade:calculated.grade,point:pointFor(bands,calculated.percentage,calculated.grade),recordedBy:actor},calculated,bands,normalized};
}
type Person={defaultExamSubjects?:string[]}&GroupChoice;
const PERSON_FIELDS='_id classGroup defaultExamSubjects group subjectsOff subjectsOn';
const namedSubjects=(exam:Ex)=>exam.subjects.map(s=>({id:String(s._id),name:s.name.bn,groups:s.groups}));
function subjectsFor(exam:Ex,plan:SubjectPlan,studentId:string,person:Person|null|undefined,savedMarks:string[]=[]):string[]{
  const subjects=namedSubjects(exam);
  return applicableSubjects(subjects,studentId,choicesOf(exam),person?.defaultExamSubjects,savedMarks,groupSubjectIds(plan,person,subjects));
}
export async function createCenterExam(input:unknown,actor:string){
  if(!mongoose.isValidObjectId(actor))throw Error('INVALID_ACTOR');
  const parsed=examInput.safeParse({...input as object,classIds:classIdsOf(input)});if(!parsed.success)throw Error('INVALID_EXAM');
  const p=parsed.data,classIds=sortedIds(p.classIds),req=p.requestId.toLowerCase();
  await CenterExam.init();const session=await mongoose.startSession();let resultId='';
  try{
    await session.withTransaction(async()=>{
      await acquireCenterLocks([`exam-create:${req}`,...classIds.map(id=>`exam-class:${id.toLowerCase()}`)],session);
      const found=await CenterExam.findOne({requestId:req}).session(session).lean<Ex>();
      if(found){
        /* A replay is the same request asking again, so it is answered with the exam already written —
           but only if every part of the shape agrees. The comparison carries the subject's components
           because the input always has them (an empty list for a subject with a single total): a replay
           that read the stored subject without its parts would answer REQUEST_CONFLICT to the centre's
           own double-click, which is the one thing a request id exists to prevent. */
        if(String(found.createdBy)!==actor.toLowerCase()||found.name.bn!==p.name||found.type!==p.type||found.date!==p.date||JSON.stringify(sortedIds(found.classGroups))!==JSON.stringify(classIds)||JSON.stringify(found.subjects.map(s=>({name:s.name.bn,full:s.fullMarks,pass:s.passMarks,parts:(s.parts||[]).map(part=>({name:part.name.bn,marks:part.marks}))})))!==JSON.stringify(p.subjects)||JSON.stringify(validateBands(found.gradeBands))!==JSON.stringify(validateBands(p.bands.map(b=>({min:b.min,label:b.label})))))throw Error('REQUEST_CONFLICT');
        resultId=String(found._id);return;
      }
      const groups=await CenterClassGroup.find({_id:{$in:classIds},active:true}).session(session).select('_id').lean<{_id:mongoose.Types.ObjectId}[]>();
      if(groups.length!==classIds.length)throw Error('CLASS_UNAVAILABLE');
      const [created]=await CenterExam.create([{requestId:req,createdBy:actor,name:{bn:p.name,en:''},date:p.date,type:p.type,scaleName:p.scaleName,classGroups:groups.map(g=>g._id),subjects:p.subjects.map(s=>({name:{bn:s.name,en:''},fullMarks:s.full,passMarks:s.pass,parts:(s.parts||[]).map(part=>({name:{bn:part.name,en:''},marks:part.marks}))})),gradeBands:validateBands(p.bands.map(b=>({min:b.min,label:b.label}))).map((b,i)=>({...b,point:p.bands.find(x=>x.min===b.min)?.point??0})),status:'draft'}],{session});
      resultId=String(created._id);
      await registerExamAdmissionsForNewDraft(created,actor,session);
      await CenterActivityLog.create([{actor,action:'exam.create',target:created._id,after:{classGroups:classIds,name:p.name,date:p.date,type:p.type,subjects:p.subjects.length}}],{session});
    });
    return {id:resultId};
  }finally{await session.endSession()}
}
/**
 * Change a draft exam's shape.
 *
 * A published exam refuses everything (`EXAM_PUBLISHED`): the owner unpublishes first, so a correction
 * to a result somebody has already been told about is a deliberate, logged act rather than an edit.
 * Subjects are frozen once the first result exists (`SUBJECTS_LOCKED`) — a mark of 90 against a full
 * mark that moved to 80 is a number that no longer means what it said, and no recalculation can recover
 * what the teacher actually wrote. Bands are NOT frozen: changing a boundary recomputes every stored
 * result's grade and point inside the same transaction, because a grade is derived and a mark is not.
 */
export async function updateCenterExam(input:unknown,actor:string){
  if(!mongoose.isValidObjectId(actor))throw Error('INVALID_ACTOR');
  const raw=input as {examId?:string};
  if(!raw?.examId||!mongoose.isValidObjectId(raw.examId))throw Error('INVALID_EXAM');
  const parsed=examShapeSchema.safeParse({...raw,classIds:classIdsOf(raw)});
  if(!parsed.success)throw Error('INVALID_EXAM');
  checkShape(parsed.data);
  const p=parsed.data,classIds=sortedIds(p.classIds),examId=String(raw.examId).toLowerCase();
  const session=await mongoose.startSession();
  try{
    await session.withTransaction(async()=>{
      await acquireCenterLocks([`exam:${examId}`],session);
      const exam=await CenterExam.findById(examId).session(session).lean<Ex>();
      if(!exam)throw Error('EXAM_UNAVAILABLE');
      if(exam.examShift)throw Error('EXAM_UNAVAILABLE'); // Routine shape is changed only with its published syllabus.
      if(exam.status!=='draft')throw Error('EXAM_PUBLISHED');
      const before={name:exam.name.bn,type:exam.type,date:exam.date,classGroups:sortedIds(exam.classGroups),subjects:exam.subjects.map(s=>({id:String(s._id),name:s.name.bn,full:s.fullMarks,pass:s.passMarks})),bands:exam.gradeBands.map(b=>({min:b.min,label:b.label,point:b.point??0}))};
      const results=await CenterExamResult.find({exam:exam._id}).session(session).lean<Row[]>();
      // Marks kept for a left-out student still point at these subjects: they lock the shape like any result.
      const hasMarks=results.length>0||(exam.excludedStudents||[]).some(entry=>entry.result);
      const sameSubjects=JSON.stringify(before.subjects.map(s=>({name:s.name,full:s.full,pass:s.pass})))===JSON.stringify(p.subjects.map(s=>({name:s.name,full:s.full,pass:s.pass})));
      if(hasMarks&&!sameSubjects&&(!p.subjects.length||exam.subjects.some((s,i)=>{const proposed=p.subjects[i];return !proposed||s.name.bn!==proposed.name||s.fullMarks!==proposed.full||s.passMarks!==proposed.pass||JSON.stringify((s.parts||[]).map(part=>({name:part.name.bn,marks:part.marks})))!==JSON.stringify(proposed.parts||[])})))throw Error('SUBJECTS_LOCKED');
      const removed=before.classGroups.filter(group=>!classIds.includes(group));
      if(removed.length&&results.some(row=>row.classGroup&&removed.includes(String(row.classGroup).toLowerCase())))throw Error('CLASS_HAS_RESULTS');
      // A class closed at New Year stays on the exams it already has.
      const groups=await CenterClassGroup.find({_id:{$in:classIds},$or:[{active:true},{_id:{$in:exam.classGroups}}]}).session(session).select('_id').lean<{_id:mongoose.Types.ObjectId}[]>();
      if(groups.length!==classIds.length)throw Error('CLASS_UNAVAILABLE');
      const bands=validateBands(p.bands.map(b=>({min:b.min,label:b.label}))).map(b=>({...b,point:p.bands.find(x=>x.min===b.min)?.point??0}));
      // A subject that keeps its name keeps its id, so the subjects chosen for a student still point at it.
      const oldIds=new Map(exam.subjects.map(s=>[s.name.bn,s._id]));
      const keptId=(name:string)=>{const _id=oldIds.get(name);oldIds.delete(name);return _id?{_id}:{}};
      const bandsChanged=JSON.stringify(bands)!==JSON.stringify(before.bands.map(b=>({min:b.min,label:b.label,point:b.point})));
      // Subjects are written only while no result exists: once a mark is stored it points at a subject
      // id, and a subject that moved would leave that mark describing something else.
      await CenterExam.updateOne({_id:exam._id,status:'draft'},{$set:{name:{bn:p.name,en:''},date:p.date,type:p.type,scaleName:p.scaleName,classGroups:groups.map(g=>g._id),gradeBands:bands,...(hasMarks&&!sameSubjects?{requireSubjectSelection:true}:{}),...(hasMarks&&sameSubjects?{}:{subjects:[...(hasMarks?exam.subjects:[]),...p.subjects.slice(hasMarks?exam.subjects.length:0).map(s=>({...(hasMarks?{}:keptId(s.name)),name:{bn:s.name,en:''},fullMarks:s.full,passMarks:s.pass,parts:(s.parts||[]).map(part=>({name:{bn:part.name,en:''},marks:part.marks}))}))]})}},{session,runValidators:true});
      // A boundary that moved moves every grade already stored: recompute inside the same transaction so
      // the exam never holds two different ideas of what 79% is worth.
      let recomputed=0;
      if(bandsChanged&&results.length){
        for(const row of results){
          /* `subject` is stored as an ObjectId and the engine compares ids as lowercase hex, so it is read
             through `String` here exactly as `applyMarks` normalizes it on the way in. Without that, every
             row looks like a mark for a subject this exam does not have, and tightening a scale on an exam
             anyone has sat fails with INVALID_MARKS instead of moving the grades. */
          const marks=(row.marks||[]).map(m=>({subject:String(m.subject).toLowerCase(),obtained:m.absent?null:m.obtained,absent:!!m.absent}));
          if(!marks.length)continue;
          const calculated=calculateExam(exam.subjects.filter(s=>marks.some(m=>m.subject===String(s._id))).map(s=>({id:String(s._id),full:s.fullMarks,pass:s.passMarks})),bands,marks);
          if(calculated.grade!=='ABSENT'&&(row.marks||[]).some(m=>m.parts?.some(part=>part.absent))){calculated.grade='FAIL';calculated.failed=true}
          await CenterExamResult.updateOne({_id:row._id},{$set:{grade:calculated.grade,percentage:calculated.percentage,point:pointFor(bands,calculated.percentage,calculated.grade)}},{session,runValidators:true});
          recomputed+=1;
        }
      }
      await CenterActivityLog.create([{actor,action:'exam.update',target:exam._id,before,after:{name:p.name,type:p.type,date:p.date,classGroups:classIds,subjects:p.subjects.length,bands:bands.map(b=>({min:b.min,label:b.label,point:b.point})),recomputed}}],{session});
    });
    return {id:examId};
  }finally{await session.endSession()}
}
export async function saveCenterExamMarks(input:unknown,actor:string){
  if(!mongoose.isValidObjectId(actor))throw Error('INVALID_ACTOR');
  const x=markInput.safeParse(input);if(!x.success)throw Error('INVALID_MARKS');
  const p=x.data;await CenterExamResult.init();const session=await mongoose.startSession();
  try{
    await session.withTransaction(async()=>{
      await acquireCenterLocks([`exam:${p.examId.toLowerCase()}`,studentLock(p.studentId)],session);
      const ex=await CenterExam.findById(p.examId).session(session).lean<Ex>();
      if(!ex||ex.status!=='draft'||!ex.classGroups.length)throw Error('EXAM_UNAVAILABLE');
      const student=await CenterStudent.findOne({_id:p.studentId,status:'active',...rosterFilter(ex,reachable(ex,p.allowedClasses))}).session(session).select(PERSON_FIELDS).lean<{_id:mongoose.Types.ObjectId;classGroup:mongoose.Types.ObjectId}&Person>();
      const guest=student?null:await CenterExamParticipant.findOne({_id:p.studentId,exam:ex._id,classGroup:{$in:reachable(ex,p.allowedClasses)}}).session(session).select('_id classGroup admission').lean<{_id:mongoose.Types.ObjectId;classGroup:mongoose.Types.ObjectId;admission?:mongoose.Types.ObjectId}>();
      if(!student&&!guest||leftOut(ex).has(p.studentId.toLowerCase()))throw Error('STUDENT_UNAVAILABLE');
      const participant=student?asExamStudent(ex,student):guest!;
      const current=await CenterExamResult.findOne({exam:p.examId,student:p.studentId}).session(session).lean<Row>();
      if((current?(current.revision??0):-1)!==p.version)throw Error('STALE_RESULT');
      const person=student||(await guestGroups([guest!],session)).get(String(guest!._id));
      const applied=applyMarks(ex,p.studentId,p.version,p.marks,actor,String(participant.classGroup),subjectsFor(ex,await subjectPlan(session),p.studentId,person,(current?.marks||[]).map(m=>String(m.subject)))),value={exam:ex._id,student:p.studentId,...applied.value};
      if(current){
        const updated=await CenterExamResult.updateOne({_id:current._id,...(p.version===0?{$or:[{revision:0},{revision:{$exists:false}}]}:{revision:p.version})},{$set:value,$inc:{revision:1}},{session,runValidators:true});
        if(updated.modifiedCount!==1)throw Error('STALE_RESULT');
      }else await CenterExamResult.create([{...value,revision:0}],{session});
      if(student)await CenterStudent.updateOne({_id:p.studentId},{$inc:{revision:1}},{session});
      await CenterActivityLog.create([{actor,action:'exam.marks',target:ex._id,before:current?{student:p.studentId,marks:current.marks,total:current.total,grade:current.grade}:null,after:{student:p.studentId,marks:value.marks,total:applied.calculated.total,grade:applied.calculated.grade}}],{session});
    });
  }finally{await session.endSession()}
}
export interface BatchRowOutcome{studentId:string;status:'saved'|'stale'|'refused';reason?:string}
/**
 * One round trip for every row the grid changed, which is what makes an autosave usable.
 *
 * Each row is still revision-checked on its own and a row that went stale is reported rather than
 * retried or forced: the batch is a convenience for the network, never a licence to overwrite. Rows
 * whose student is not in one of the exam's classes, or whose marks do not match the exam's subjects,
 * come back `refused` with the reason, and the rows that did land are committed with them — so a sheet
 * pasted over a class that has one wrong name still saves the rest and says which one it did not.
 */
export async function saveCenterExamMarksBatch(input:unknown,actor:string):Promise<{saved:number;rows:BatchRowOutcome[]}>{
  if(!mongoose.isValidObjectId(actor))throw Error('INVALID_ACTOR');
  const parsed=batchInput.safeParse(input);if(!parsed.success)throw Error('INVALID_MARKS');
  const p=parsed.data;await CenterExamResult.init();const session=await mongoose.startSession();
  const rows:BatchRowOutcome[]=[];let saved=0;
  try{
    await session.withTransaction(async()=>{
      // MongoDB may retry the callback after a transient write conflict. Only the committed attempt
      // may contribute to the answer; otherwise an aborted pass duplicates refusals and counts.
      rows.length=0;saved=0;
      const students=[...new Set(p.rows.map(r=>r.studentId.toLowerCase()))];
      await acquireCenterLocks([`exam:${p.examId.toLowerCase()}`,...students.map(studentLock)].sort(),session);
      const ex=await CenterExam.findById(p.examId).session(session).lean<Ex>();
      if(!ex||ex.status!=='draft'||!ex.classGroups.length)throw Error('EXAM_UNAVAILABLE');
      const roster=await CenterStudent.find({_id:{$in:students},status:'active',...rosterFilter(ex,reachable(ex,p.allowedClasses))}).session(session).select(PERSON_FIELDS).lean<({_id:mongoose.Types.ObjectId;classGroup:mongoose.Types.ObjectId}&Person)[]>();
      const guests=await CenterExamParticipant.find({_id:{$in:students},exam:ex._id,classGroup:{$in:reachable(ex,p.allowedClasses)}}).session(session).select('_id classGroup admission').lean<{_id:mongoose.Types.ObjectId;classGroup:mongoose.Types.ObjectId;admission?:mongoose.Types.ObjectId}[]>();
      const plan=await subjectPlan(session),people=new Map<string,Person>([...roster.map(s=>[String(s._id),s] as const),...await guestGroups(guests,session)]);
      const byId=new Map([...roster.map(student=>asExamStudent(ex,student)),...guests].map(s=>[String(s._id).toLowerCase(),s]));
      const out=leftOut(ex);
      const enrolled=new Set(roster.map(s=>String(s._id).toLowerCase()));
      const existing=await CenterExamResult.find({exam:ex._id,student:{$in:students}}).session(session).lean<Row[]>();
      const currentByStudent=new Map(existing.map(row=>[String(row.student).toLowerCase(),row]));
      for(const row of p.rows){
        const key=row.studentId.toLowerCase();
        const student=byId.get(key);
        if(!student||out.has(key)){rows.push({studentId:row.studentId,status:'refused',reason:'STUDENT_UNAVAILABLE'});continue}
        const current=currentByStudent.get(key);
        if((current?(current.revision??0):-1)!==row.version){rows.push({studentId:row.studentId,status:'stale',reason:'STALE_RESULT'});continue}
        try{
          const applied=applyMarks(ex,row.studentId,row.version,row.marks,actor,String(student.classGroup),subjectsFor(ex,plan,key,people.get(key),(current?.marks||[]).map(m=>String(m.subject)))),value={exam:ex._id,student:student._id,...applied.value};
          if(current){
            const updated=await CenterExamResult.updateOne({_id:current._id,...(row.version===0?{$or:[{revision:0},{revision:{$exists:false}}]}:{revision:row.version})},{$set:value,$inc:{revision:1}},{session,runValidators:true});
            if(updated.modifiedCount!==1){rows.push({studentId:row.studentId,status:'stale',reason:'STALE_RESULT'});continue}
          }else{const [created]=await CenterExamResult.create([{...value,revision:0}],{session});currentByStudent.set(key,{_id:created._id,student:student._id,classGroup:student.classGroup,revision:0,marks:value.marks,total:value.total,grade:value.grade})}
          if(enrolled.has(key))await CenterStudent.updateOne({_id:student._id},{$inc:{revision:1}},{session});
          await CenterActivityLog.create([{actor,action:'exam.marks',target:ex._id,before:current?{student:key,marks:current.marks,total:current.total,grade:current.grade}:null,after:{student:key,marks:value.marks,total:applied.calculated.total,grade:applied.calculated.grade}}],{session});
          saved+=1;rows.push({studentId:row.studentId,status:'saved'});
        }catch(error){rows.push({studentId:row.studentId,status:'refused',reason:(error as Error)?.message||'INVALID_MARKS'})}
      }
    });
    return {saved,rows};
  }finally{await session.endSession()}
}
/**
 * Publish: freeze the exam and write each class's positions.
 *
 * Positions are computed here rather than at marks time because a position is a fact about the whole
 * class, and the whole class is only complete when the owner says it is. Ranking is per class group,
 * ties share a position and the next one skips (1st, 2nd, 2nd, 4th), and an absent student gets no
 * position at all — the `—` on the sheet is the truth, and a number there would be a rank nobody earned.
 * Publishing twice is a no-op, so a double-click cannot re-rank a published result.
 */
export async function publishCenterExam(examId:string,actor:string){
  if(!mongoose.isValidObjectId(examId)||!mongoose.isValidObjectId(actor))throw Error('INVALID_REQUEST');
  const session=await mongoose.startSession();let published=false;
  try{
    await session.withTransaction(async()=>{
      await acquireCenterLocks([`exam:${examId.toLowerCase()}`],session);
      const exam=await CenterExam.findById(examId).session(session).lean<Ex>();
      if(!exam)throw Error('EXAM_UNAVAILABLE');
      if(exam.status==='published')return;
      const results=await CenterExamResult.find({exam:exam._id}).session(session).lean<Row[]>();
      if(!results.length)throw Error('NO_RESULTS');
      if(exam.requireSubjectSelection||(exam.subjectSelections||[]).length){
        const enrolled=await CenterStudent.find({status:'active',...rosterFilter(exam,exam.classGroups)})
          .session(session).select(PERSON_FIELDS).lean<({_id:mongoose.Types.ObjectId}&Person)[]>();
        const guests=await CenterExamParticipant.find({exam:exam._id,classGroup:{$in:exam.classGroups}}).session(session).select('_id admission').lean<{_id:mongoose.Types.ObjectId;admission?:mongoose.Types.ObjectId}[]>();
        const plan=await subjectPlan(session),fromAdmission=await guestGroups(guests,session);
        const byStudent=new Map(results.map(row=>[String(row.student),row]));
        const out=leftOut(exam);
        for(const student of [...enrolled,...guests.map(guest=>({...fromAdmission.get(String(guest._id)),_id:guest._id}) as {_id:mongoose.Types.ObjectId}&Person)]){
          if(out.has(String(student._id)))continue;
          const row=byStudent.get(String(student._id));
          const applicable=subjectsFor(exam,plan,String(student._id),student,(row?.marks||[]).map(mark=>String(mark.subject)));
          if(!applicable.length&&isStudentGroup(student.group))continue; // their group has no subject in this exam
          if(!subjectSelectionConfirmed(!!exam.requireSubjectSelection,isStudentGroup(student.group)||(exam.subjectSelections||[]).some(entry=>String(entry.student)===String(student._id)),row?.marks||[]))throw Error('RESULTS_NOT_READY');
          if(!applicable.length||!row?.grade||row.marks?.length!==applicable.length||
             row.marks.some(mark=>{
               const subject=exam.subjects.find(entry=>String(entry._id)===String(mark.subject));
               if(!subject||!applicable.includes(String(mark.subject))||(!mark.absent&&mark.obtained===null))return true;
               return !mark.absent&&((mark.parts||[]).length!==(subject.parts||[]).length||
                 (mark.parts||[]).some(part=>!part.absent&&part.obtained===null));
             }))throw Error('RESULTS_NOT_READY');
        }
      }
      // Older saves treated one missed subject as absence for the whole exam. On the deliberate
      // unpublish → republish path, restore the scored subjects and re-rank the entire class together.
      let corrected=0;
      const bands=bandsWithPoints(exam);
      for(const row of results){
        if(row.grade!=='ABSENT'||!(row.marks||[]).some(mark=>!mark.absent&&mark.obtained!==null))continue;
        const marks=(row.marks||[]).map(mark=>({subject:String(mark.subject),obtained:mark.absent?null:mark.obtained,absent:!!mark.absent}));
        const grade=calculateExam(exam.subjects.filter(subject=>marks.some(mark=>mark.subject===String(subject._id))).map(subject=>({id:String(subject._id),full:subject.fullMarks,pass:subject.passMarks})),bands,marks);
        if(grade.grade==='ABSENT')continue;
        row.grade=grade.grade;row.percentage=grade.percentage;row.total=grade.total;
        if((row.marks||[]).some(mark=>mark.parts?.some(part=>part.absent)))row.grade='FAIL';
        await CenterExamResult.updateOne({_id:row._id},{$set:{grade:row.grade,total:grade.total,fullTotal:grade.fullTotal,percentage:grade.percentage,point:pointFor(bands,grade.percentage,row.grade)}},{session,runValidators:true});
        corrected++;
      }
      const byClass=new Map<string,Row[]>();
      for(const row of results){const key=String(row.classGroup||'');const list=byClass.get(key)||[];list.push(row);byClass.set(key,list)}
      for(const [,list] of byClass){
        /* The ranking is the pure rule R5.1 proves — ties share a position, the next one skips, an absent
           student is not in the map at all — rather than a second copy of it written here, because the
           publish prompt counts the messages it would send by ranking a draft with the same function. Two
           implementations would be two chances for the count and the ranks a family is texted to drift. */
        const positions=positionOf(list.filter(row=>!!row.grade).map(row=>({student:String(row.student),total:row.percentage??0,grade:String(row.grade||'')})));
        for(const row of list){
          const position=positions.get(String(row.student));
          await CenterExamResult.updateOne({_id:row._id},position?{$set:{position}}:{$unset:{position:1}},{session,runValidators:true});
        }
      }
      await CenterExam.updateOne({_id:examId,status:'draft'},{$set:{status:'published'}},{session,runValidators:true});
      published=true;
      await CenterActivityLog.create([{actor,action:'exam.publish',target:examId,after:{results:results.length,classes:byClass.size,correctedPartialAbsences:corrected}}],{session});
    });
    return {published};
  }finally{await session.endSession()}
}
/**
 * Take a published exam back to draft.
 *
 * The only door back into a result, and it is logged with the count of results it unfroze: a published
 * result may already have been sent to a guardian by SMS, so correcting one is an act somebody should be
 * able to see was done, by whom and when.
 */
export async function unpublishCenterExam(examId:string,actor:string){
  if(!mongoose.isValidObjectId(examId)||!mongoose.isValidObjectId(actor))throw Error('INVALID_REQUEST');
  const session=await mongoose.startSession();
  try{
    await session.withTransaction(async()=>{
      await acquireCenterLocks([`exam:${examId.toLowerCase()}`],session);
      const exam=await CenterExam.findById(examId).session(session).lean<Ex>();
      if(!exam)throw Error('EXAM_UNAVAILABLE');
      if(exam.status!=='published')return;
      await acquireCenterLocks(exam.classGroups.map(id=>`exam-class:${String(id).toLowerCase()}`),session);
      const results=await CenterExamResult.countDocuments({exam:exam._id}).session(session);
      await CenterExam.updateOne({_id:examId,status:'published'},{$set:{status:'draft'}},{session,runValidators:true});
      await registerExamAdmissionsForNewDraft(exam,actor,session);
      await CenterActivityLog.create([{actor,action:'exam.unpublish',target:examId,after:{results}}],{session});
    });
  }finally{await session.endSession()}
}

/** Change one candidate's subject set without disturbing marks in the retained subjects. */
export async function setExamStudentSubjects(examId:string,studentId:string,subjectIds:string[],saveDefault:boolean,actor:string,allowedClasses?:string[]){
  if(![examId,studentId,actor].every(mongoose.isValidObjectId)||!subjectIds.length||subjectIds.length>24||
     subjectIds.some(subject=>!mongoose.isValidObjectId(subject))||new Set(subjectIds).size!==subjectIds.length)throw Error('INVALID_REQUEST');
  const session=await mongoose.startSession();
  try{
    await session.withTransaction(async()=>{
      await acquireCenterLocks([`exam:${examId.toLowerCase()}`,studentLock(studentId)].sort(),session);
      const exam=await CenterExam.findById(examId).session(session).lean<Ex>();
      if(!exam||exam.status!=='draft')throw Error('EXAM_UNAVAILABLE');
      const available=new Set(exam.subjects.map(subject=>String(subject._id)));
      if(subjectIds.some(subject=>!available.has(subject)))throw Error('INVALID_REQUEST');
      const student=await CenterStudent.findOne({_id:studentId,status:'active',...rosterFilter(exam,reachable(exam,allowedClasses))})
        .session(session).select(PERSON_FIELDS).lean<{_id:mongoose.Types.ObjectId;classGroup:mongoose.Types.ObjectId}&Person>();
      const guest=student?null:await CenterExamParticipant.findOne({_id:studentId,exam:exam._id,classGroup:{$in:reachable(exam,allowedClasses)}})
        .session(session).select('_id classGroup admission').lean<{_id:mongoose.Types.ObjectId;classGroup:mongoose.Types.ObjectId;admission?:mongoose.Types.ObjectId}>();
      if(!student&&!guest||leftOut(exam).has(studentId.toLowerCase()))throw Error('STUDENT_UNAVAILABLE');
      const person=student||(await guestGroups([guest!],session)).get(String(guest!._id)),plan=await subjectPlan(session);
      if(saveDefault&&!student&&!isStudentGroup(person?.group))throw Error('STUDENT_UNAVAILABLE');
      const previous=(exam.subjectSelections||[]).filter(entry=>String(entry.student)!==studentId);
      await CenterExam.updateOne({_id:examId,status:'draft'},{$set:{subjectSelections:[...previous,{student:studentId,subjects:subjectIds,offered:exam.subjects.map(s=>s._id)}]}},{session,runValidators:true});
      if(saveDefault&&person&&isStudentGroup(person.group)){
        // With a group, "from now on" is the difference from the group, so new exams stay automatic.
        const change={$set:rememberChoice(plan,person,exam.subjects.map(s=>({name:s.name.bn,taken:subjectIds.includes(String(s._id))})))};
        if(student)await CenterStudent.updateOne({_id:studentId},change,{session,runValidators:true});
        else await CenterExamAdmission.updateOne({_id:guest!.admission},change,{session,runValidators:true});
      }else if(saveDefault)await CenterStudent.updateOne({_id:studentId},{$set:{defaultExamSubjects:exam.subjects.filter(s=>subjectIds.includes(String(s._id))).map(s=>s.name.bn)}}, {session,runValidators:true});
      const row=await CenterExamResult.findOne({exam:examId,student:studentId}).session(session).lean<Row>();
      if(row){
        const marks=(row.marks||[]).filter(mark=>subjectIds.includes(String(mark.subject)));
        await CenterExamResult.updateOne({_id:row._id},{$set:{marks,...derived(exam,subjectIds,marks)},
          $unset:{position:1},$inc:{revision:1}},{session,runValidators:true});
      }
      await CenterActivityLog.create([{actor,action:'exam.subjects.assign',target:exam._id,before:{student:studentId,subjects:subjectsFor(exam,plan,studentId,person,(row?.marks||[]).map(m=>String(m.subject)))},after:{student:studentId,subjects:subjectIds,saveDefault}}],{session});
    });
  }finally{await session.endSession()}
}

/**
 * Leave one student out of a draft exam, or bring them back.
 *
 * A left-out student is on no roster of this exam: nothing waits for their marks, and they are never
 * ranked, counted or texted. Nothing is deleted — a saved result moves into the exam's own
 * `excludedStudents` entry and returns, re-graded by the scale the exam has now, when they come back.
 */
export async function setExamParticipation(examId:string,studentId:string,takesPart:boolean,actor:string,allowedClasses?:string[]){
  if(![examId,studentId,actor].every(mongoose.isValidObjectId))throw Error('INVALID_REQUEST');
  const session=await mongoose.startSession();
  try{
    await session.withTransaction(async()=>{
      await acquireCenterLocks([`exam:${examId.toLowerCase()}`,studentLock(studentId)].sort(),session);
      const exam=await CenterExam.findById(examId).session(session).lean<Ex>();
      if(!exam)throw Error('EXAM_UNAVAILABLE');
      if(exam.status!=='draft')throw Error('EXAM_PUBLISHED');
      const entry=(exam.excludedStudents||[]).find(item=>String(item.student)===studentId.toLowerCase());
      if(takesPart===!entry)return; // a double click asks for what is already true
      const classes=reachable(exam,allowedClasses);
      if(entry){
        if(allowedClasses?.length&&!classes.includes(String(entry.classGroup)))throw Error('STUDENT_UNAVAILABLE');
        await CenterExam.updateOne({_id:exam._id,status:'draft'},{$pull:{excludedStudents:{student:entry.student}}},{session});
        if(entry.result){
          const marks=(entry.result.marks||[]).filter(mark=>exam.subjects.some(subject=>String(subject._id)===String(mark.subject)));
          await CenterExamResult.create([{...entry.result,marks,...derived(exam,marks.map(mark=>String(mark.subject)),marks)}],{session});
        }
      }else{
        const student=await CenterStudent.findOne({_id:studentId,...rosterFilter({movedStudents:exam.movedStudents},classes)}).session(session).select('_id classGroup').lean<{_id:mongoose.Types.ObjectId;classGroup:mongoose.Types.ObjectId}>();
        const guest=student?null:await CenterExamParticipant.findOne({_id:studentId,exam:exam._id,classGroup:{$in:classes}}).session(session).select('_id classGroup').lean<{_id:mongoose.Types.ObjectId;classGroup:mongoose.Types.ObjectId}>();
        const person=student?asExamStudent(exam,student):guest;
        if(!person)throw Error('STUDENT_UNAVAILABLE');
        const result=await CenterExamResult.findOne({exam:exam._id,student:person._id}).session(session).lean<Row>();
        await CenterExam.updateOne({_id:exam._id,status:'draft'},{$push:{excludedStudents:{student:person._id,classGroup:person.classGroup,guest:!student,by:actor,at:new Date(),result}}},{session,runValidators:true});
        if(result)await CenterExamResult.deleteOne({_id:result._id},{session});
      }
      await CenterActivityLog.create([{actor,action:takesPart?'exam.student.include':'exam.student.exclude',target:exam._id,after:{student:studentId}}],{session});
    });
  }finally{await session.endSession()}
}
