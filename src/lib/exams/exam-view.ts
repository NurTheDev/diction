/**
 * R5 · Exams — the read side: what an exam screen is allowed to see, assembled once.
 *
 * Two screens show the same exam (the owner's `/admin/center-exams/[id]` and the teacher's
 * `/teacher/exams/[id]`), and the numbers on them must agree, so the view is built here rather than in
 * either page. The scope is an argument, not an afterthought: a teacher's view is filtered to the class
 * groups assigned to them BEFORE anything is read, so a class they do not take never reaches the page —
 * not its students, not its marks, not its averages.
 *
 * What this module deliberately does not read: fees, payments, receipts, dues, the cashbook. An exam view
 * has no reason to touch a ledger, and the brief's rule that a teacher never sees payment data is kept
 * here by never asking for it — a field nobody queries cannot leak.
 */
import mongoose from 'mongoose';
import {CenterClassGroup,CenterExam,CenterExamResult,CenterExamParticipant,CenterGradingScale,CenterStudent} from '../../models/CenterRecords';
import {scopeClasses,scopeCoversClass,type ExamScope} from './exam-scope';
import {classSummary,positionOf,type ClassSummary,type SummaryRow} from './grading';
import {asciiDigits} from '../admin/format';
import {resultMessage,type ResultMessageValues} from './result-message';
import {applicableSubjects,choicesOf,subjectSelectionConfirmed} from './subject-selection';
import {groupMatters,groupSubjectIds,isStudentGroup,unlistedSubjects,type GroupChoice} from './subject-groups';
import {guestGroups,subjectPlan} from './subject-plan';
import {splitsIntoGroups} from '../classes/class-catalog';
import {asExamStudent,rosterFilter,type MovedStudent} from './exam-roster';
import {modelTestSubjectName} from './exam-defaults';

/** A class group as a screen names it: the name in the page's language plus the session year. */
export interface ViewClass{id:string;name:string}
export interface ViewSubject{id:string;name:string;full:number;pass:number;parts:{name:string;marks:number}[]}
export interface ViewBand{min:number;label:string;point:number}
export interface ViewStudent{
  id:string;name:string;studentId:string;roll:string;version:number;examOnly?:boolean;applicable?:string[];subjectsAssigned?:boolean;
  /** Science, Commerce or Arts; `needsGroup` marks a class 9–12 student this exam cannot choose subjects for. */
  group?:string;needsGroup?:boolean;
  marks:Record<string,{obtained:number|null;absent:boolean;parts:{name:string;obtained:number|null;absent?:boolean}[]}>;
}
export interface ViewResult{
  id:string;studentId:string;name:string;classId:string;examOnly?:boolean;
  marks:Record<string,{obtained:number|null;absent:boolean;parts?:{name:string;obtained:number|null;absent?:boolean}[]}>;
  total:number;fullTotal:number;percentage:number;grade:string;point:number;position:number|null;
}
export interface ExamListView{id:string;name:string;type:string;date:string;status:string;classes:string[];results:number}

interface ExamDoc{
  _id:mongoose.Types.ObjectId;name:{bn:string;en?:string};type:string;date:string;status:string;
  scaleName?:string;examShift?:string;classGroups:mongoose.Types.ObjectId[];requireSubjectSelection?:boolean;subjectSelections?:{student:mongoose.Types.ObjectId;subjects:mongoose.Types.ObjectId[];offered?:mongoose.Types.ObjectId[]}[];
  subjects:{_id:mongoose.Types.ObjectId;name:{bn:string;en?:string};groups?:string[];fullMarks:number;passMarks:number;parts?:{name:{bn:string;en?:string};marks:number}[]}[];
  gradeBands:{min:number;label:string;point?:number}[];
  excludedStudents?:{student:mongoose.Types.ObjectId;classGroup?:mongoose.Types.ObjectId;result?:unknown}[];
  pastClasses?:ClassDoc[];
  movedStudents?:MovedStudent[];
}
interface ClassDoc{_id:mongoose.Types.ObjectId;name:{bn:string;en?:string};academicYear:number;shift?:string;level?:string}
interface ResultDoc{
  _id:mongoose.Types.ObjectId;student:mongoose.Types.ObjectId;classGroup?:mongoose.Types.ObjectId;
  revision?:number;marks:{subject:mongoose.Types.ObjectId;obtained:number|null;absent:boolean;parts?:{name:string;obtained:number|null;absent?:boolean}[]}[];
  total:number;fullTotal:number;percentage:number;grade:string;point?:number;position?:number;
}
interface StudentDoc{_id:mongoose.Types.ObjectId;studentId:string;name:{bn:string;en?:string};roll?:string;classGroup:mongoose.Types.ObjectId;examShift?:string;defaultExamSubjects?:string[];group?:string;subjectsOff?:string[];subjectsOn?:string[]}

const localName=(name:{bn:string;en?:string},locale:string):string=>(locale==='en'?name.en||name.bn:name.bn)||name.bn;

/* The classes this actor may see are the classes this actor may write: one function, in the scope module,
   answers both, so a read can never be narrower or wider than the write behind it. */
const visibleClasses=scopeClasses;

export interface ExamDetailView{
  id:string;name:string;type:string;date:string;status:string;scaleName:string;examShift:string;
  classes:ViewClass[];subjects:ViewSubject[];bands:ViewBand[];strictReadiness:boolean;
  students:ViewStudent[];results:ViewResult[];summary:ClassSummary;
  /** Left out of this exam: on no roster, never ranked or texted, and one press away from coming back. */
  excluded:{id:string;name:string;roll:string;hasMarks:boolean}[];
  /** Their group has no subject in this exam, so they are on no roster. A hand choice brings one in. */
  notSitting:ViewStudent[];
  /** Subjects the group list does not know: everybody is given them. */
  unlisted:string[];
  /** True when the class is bigger than the grid is willing to hold at once (500 rows). */
  tooMany:boolean;
  /** True when this actor may enter marks: the exam is a draft and the class is theirs. */
  canWrite:boolean;
}

/** The row ceiling for one grid: a class beyond it is marked in pages, not scrolled forever. */
export const MAX_GRID_ROWS=500;

/**
 * The roll a class list is read by, as a number — or `null` when the roll is not one.
 *
 * Rolls are typed by whoever keeps the register, so the same column holds `7`, `৭`, `০৭`, `7-A` and
 * blanks. A plain sort of those strings puts roll ১০ above roll ২, which is not how a teacher reads a
 * class; so digits are read as digits (in either script) and a number is taken from the front of the
 * string. A roll that begins with something else stays a string and sorts after every number, by name —
 * still in one place on the sheet, just not pretending to be a number it is not.
 */
export function rollOrder(roll:string):number|null{
  const lead=/^\s*0*(\d+)/.exec(asciiDigits(String(roll||'')));
  return lead?Number(lead[1]):null;
}

/**
 * The order a marks grid is walked in: roll first, because a paper roll is numbered; then the name,
 * so two children who share a roll number (or who have none) still arrive in the same order every time.
 */
export function compareRoster(a:{roll?:string;name:string},b:{roll?:string;name:string}):number{
  const one=rollOrder(a.roll||''),two=rollOrder(b.roll||'');
  if(one!==null&&two!==null&&one!==two)return one-two;
  if(one!==null&&two===null)return -1;
  if(one===null&&two!==null)return 1;
  const name=String(a.name||'').localeCompare(String(b.name||''),'bn');
  return name!==0?name:String(a.roll||'').localeCompare(String(b.roll||''),'bn');
}

/**
 * One exam as one screen shows it.
 *
 * Returns `null` when the exam does not exist or this actor may not see a single one of its classes —
 * which is what makes a teacher asking for another class's exam by id get a not-found rather than a
 * grid of children they do not teach.
 */
export async function examDetailView(examId:string,scope:ExamScope,locale:string):Promise<ExamDetailView|null>{
  if(!mongoose.isValidObjectId(examId))return null;
  const exam=await CenterExam.findById(examId).lean<ExamDoc>();
  if(!exam)return null;
  const classIds=visibleClasses(scope,exam.classGroups);
  if(!classIds.length)return null;
  const groups=await CenterClassGroup.find({_id:{$in:classIds}}).select('name academicYear shift level').lean<ClassDoc[]>();
  // A deleted class is still named on its old exams.
  groups.push(...(exam.pastClasses||[]).filter(past=>classIds.some(id=>String(id)===String(past._id))&&!groups.some(group=>String(group._id)===String(past._id))));
  /* The class list arrives in roll order, because that is the order the grid is marked in — see
     `compareRoster` for what a roll that is not a number does. */
  const students=(await CenterStudent.find({status:'active',...rosterFilter(exam,classIds)}).select('studentId name roll classGroup defaultExamSubjects group subjectsOff subjectsOn')
    .sort({'name.bn':1,_id:1}).limit(MAX_GRID_ROWS+1).lean<StudentDoc[]>()).map(student=>asExamStudent(exam,student));
  const guests=await CenterExamParticipant.find({exam:exam._id,classGroup:{$in:classIds}}).select('_id name roll classGroup admission').limit(MAX_GRID_ROWS+1).lean<{_id:mongoose.Types.ObjectId;name:string;roll?:string;classGroup:mongoose.Types.ObjectId;admission?:mongoose.Types.ObjectId}[]>();
  const [plan,guestGroup]=await Promise.all([subjectPlan(),guestGroups(guests)]);
  students.push(...guests.map(guest=>({...guestGroup.get(String(guest._id)),_id:guest._id,studentId:'',name:{bn:guest.name},roll:guest.roll||'',classGroup:guest.classGroup})));
  const leftOut=(exam.excludedStudents||[]).filter(entry=>!entry.classGroup||classIds.some(id=>String(id)===String(entry.classGroup)));
  const outIds=leftOut.map(entry=>entry.student),outSet=new Set(outIds.map(String));
  for(let index=students.length-1;index>=0;index-=1)if(outSet.has(String(students[index]._id)))students.splice(index,1);
  // Read by id alone: a student who has since left the class can still be brought back.
  const outPeople=outIds.length?[
    ...await CenterStudent.find({_id:{$in:outIds}}).select('name roll').lean<{_id:mongoose.Types.ObjectId;name:{bn:string;en?:string};roll?:string}[]>(),
    ...guests.filter(guest=>outSet.has(String(guest._id))).map(guest=>({_id:guest._id,name:{bn:guest.name},roll:guest.roll}))]:[];
  const excluded=outPeople.map(person=>({id:String(person._id),name:localName(person.name,locale),roll:String(person.roll||''),
    hasMarks:!!leftOut.find(entry=>String(entry.student)===String(person._id))?.result})).sort(compareRoster);
  const results=await CenterExamResult.find({exam:exam._id,classGroup:{$in:classIds},
    ...(exam.examShift?{student:{$in:students.map(student=>student._id)}}:{})})
    .select('student classGroup marks total fullTotal percentage grade point position revision')
    .limit(MAX_GRID_ROWS+1).lean<ResultDoc[]>();
  const subjects:ViewSubject[]=exam.subjects.map(subject=>({
    id:String(subject._id),name:localName(subject.name,locale),full:subject.fullMarks,pass:subject.passMarks,
    parts:(subject.parts||[]).map(part=>({name:localName(part.name,locale),marks:part.marks})),
  }));
  const byResult=new Map(results.map(row=>[String(row.student),row]));
  const guestIds=new Set(guests.map(guest=>String(guest._id)));
  const selections=choicesOf(exam),examSubjects=exam.subjects.map(subject=>({id:String(subject._id),name:subject.name.bn,groups:subject.groups}));
  const subjectNames=examSubjects.map(subject=>subject.name),matters=groupMatters(plan,subjectNames)||examSubjects.some(subject=>subject.groups?.length);
  const senior=new Set(groups.filter(group=>splitsIntoGroups({id:String(group._id),name:group.name,level:group.level,year:group.academicYear})).map(group=>String(group._id)));
  const everyone:ViewStudent[]=[...students].sort((a,b)=>compareRoster(
    {roll:String(a.roll||''),name:localName(a.name,locale)},{roll:String(b.roll||''),name:localName(b.name,locale)}),
  ).map(student=>{
    const row=byResult.get(String(student._id)),group=groupSubjectIds(plan,student as GroupChoice,examSubjects);
    return {
      id:String(student._id),name:localName(student.name,locale),studentId:String(student.studentId||''),
      roll:String(student.roll||''),version:row?row.revision??0:-1,examOnly:guestIds.has(String(student._id)),
      // A saved result already identifies exactly which subjects this student sat. Do not force
      // staff to reselect that same set after adding other students' subjects to a draft.
      group:student.group||'',needsGroup:!group&&matters&&senior.has(String(student.classGroup))&&!selections.some(entry=>entry.student===String(student._id)),
      subjectsAssigned:subjectSelectionConfirmed(!!exam.requireSubjectSelection,!!group||selections.some(entry=>entry.student===String(student._id)),row?.marks||[]),
      applicable:applicableSubjects(examSubjects,String(student._id),selections,student.defaultExamSubjects||[],
        (row?.marks||[]).map(mark=>String(mark.subject)),group),
      marks:Object.fromEntries((row?.marks||[]).map(mark=>[String(mark.subject),{obtained:mark.absent?null:mark.obtained,absent:!!mark.absent,parts:(mark.parts||[]).map(part=>({name:part.name,obtained:part.obtained,absent:!!part.absent}))}])),
    };
  });
  const absentGroup=(student:ViewStudent)=>isStudentGroup(student.group)&&!student.applicable?.length;
  const viewStudents=everyone.filter(student=>!absentGroup(student)),notSitting=everyone.filter(absentGroup);
  const names=new Map(students.map(student=>[String(student._id),localName(student.name,locale)]));
  // Somebody who sat this exam and has since left the class still has a name beside the result.
  const gone=results.filter(row=>!names.has(String(row.student))).map(row=>row.student);
  if(gone.length)for(const person of await CenterStudent.find({_id:{$in:gone}}).select('name').lean<{_id:mongoose.Types.ObjectId;name:{bn:string;en?:string}}[]>())names.set(String(person._id),localName(person.name,locale));
  const viewResults:ViewResult[]=results.map(row=>({
    id:String(row._id),studentId:String(row.student),
    name:names.get(String(row.student))||'',classId:String(row.classGroup||''),examOnly:guestIds.has(String(row.student)),
    marks:Object.fromEntries((row.marks||[]).map(mark=>[String(mark.subject),{obtained:mark.absent?null:mark.obtained,absent:!!mark.absent,parts:(mark.parts||[]).map(part=>({name:part.name,obtained:part.obtained,absent:!!part.absent}))}])),
    total:row.total??0,fullTotal:row.fullTotal??0,percentage:row.percentage??0,grade:String(row.grade||''),
    point:row.point??0,position:row.grade==='ABSENT'?null:row.position??null,
  }));
  // The summary is the stored results' own, so what the owner reads here is what was written, not what
  // the grid happens to hold in a browser tab.
  const summaryRows:SummaryRow[]=results.map(row=>({
    total:row.percentage??0,grade:String(row.grade||''),
    marks:(row.marks||[]).map(mark=>({subject:String(mark.subject),obtained:mark.absent?null:mark.obtained,absent:!!mark.absent})),
  }));
  return {
    id:String(exam._id),name:localName(exam.name,locale),type:exam.type,date:exam.date,status:exam.status,
    scaleName:String(exam.scaleName||''),examShift:String(exam.examShift||''),
    classes:groups.map(group=>({id:String(group._id),name:localName(group.name,locale)})),
    subjects,strictReadiness:!!exam.requireSubjectSelection||selections.length>0,
    bands:[...exam.gradeBands].sort((a,b)=>b.min-a.min).map(band=>({min:band.min,label:band.label,point:band.point??0})),
    students:viewStudents,results:viewResults,summary:classSummary(summaryRows,subjects.map(subject=>({id:subject.id,full:subject.full,pass:subject.pass})),viewStudents.length),
    excluded,notSitting,unlisted:unlistedSubjects(plan,subjectNames),
    tooMany:students.length>MAX_GRID_ROWS||results.length>MAX_GRID_ROWS,
    canWrite:exam.status==='draft',
  };
}

export interface ExamListFilters{type?:string;status?:string;classId?:string}

/**
 * The exam list this actor may see, filtered and paged.
 *
 * A teacher's list is narrowed to their classes before the query runs, so the count beside the heading is
 * the count of THEIR exams and not the centre's — a number that included other classes would tell a
 * teacher about exams they have no business knowing exist.
 */
export async function examListView(scope:ExamScope,filters:ExamListFilters,page:number,locale:string):Promise<{exams:ExamListView[];total:number;page:number;pages:number}>{
  const where:Record<string,unknown>={};
  if(filters.type)where.type=filters.type;
  if(filters.status==='draft'||filters.status==='published')where.status=filters.status;
  if(scope.classGroups){
    const classes=filters.classId&&scope.classGroups.includes(filters.classId)?[filters.classId]:scope.classGroups;
    where.classGroups={$in:classes};
  }else if(filters.classId&&mongoose.isValidObjectId(filters.classId))where.classGroups=filters.classId;
  const perPage=20,safePage=Math.min(Math.max(1,Number.isSafeInteger(page)?page:1),10000);
  const [docs,total]=await Promise.all([
    CenterExam.find(where).select('name date type status classGroups pastClasses subjects.name').sort({date:-1,_id:-1})
      .skip((safePage-1)*perPage).limit(perPage).lean<ExamDoc[]>(),
    CenterExam.countDocuments(where),
  ]);
  const ids=[...new Set(docs.flatMap(doc=>doc.classGroups.map(group=>String(group))))]
    .filter(id=>scopeCoversClass(scope,id));
  const groups=ids.length
    ? await CenterClassGroup.find({_id:{$in:ids}}).select('name academicYear').lean<ClassDoc[]>()
    : [];
  const past=docs.flatMap(doc=>doc.pastClasses||[]).filter(group=>ids.includes(String(group._id)));
  const names=new Map([...past,...groups].map(group=>[String(group._id),localName(group.name,locale)]));
  const counts=new Map(
    (await CenterExamResult.aggregate<{_id:mongoose.Types.ObjectId;count:number}>([
      {$match:{exam:{$in:docs.map(doc=>doc._id)}}},{$group:{_id:'$exam',count:{$sum:1}}},
    ])).map(row=>[String(row._id),row.count]),
  );
  const exams:ExamListView[]=docs.map(doc=>({
    id:String(doc._id),name:modelTestSubjectName(localName(doc.name,locale),doc.type,(doc.subjects||[]).map(subject=>localName(subject.name,locale))),
    type:doc.type,date:doc.date,status:doc.status,
    classes:doc.classGroups.map(group=>names.get(String(group))||'—').filter(Boolean),
    results:counts.get(String(doc._id))||0,
  }));
  return {exams,total,page:safePage,pages:Math.max(1,Math.ceil(total/perPage))};
}

/** One published result, as the per-student chips of a result SMS: `null` for a row with nothing to report. */
export interface ExamResultMessage{classId:string;studentId:string;values:ResultMessageValues}

/**
 * R5 slice 2 · The per-student half of a result SMS, read from the rows publishing wrote.
 *
 * `autoSendClassResults` calls this once for the exam and then attaches each bag to the candidate whose
 * `_id` it names, so the message a family receives quotes that child's own marks, total and position —
 * not the class's. The sentence itself is built in `result-message.ts`, which is pure and proved there;
 * this is only the fetch and the keying.
 *
 * No locale and no scope: the template catalog is Bangla, so the exam and subject names are read in Bangla
 * whatever the operator's language is, and the send is already narrowed to one class by its caller — a
 * scope argument here would only be a second way to be wrong. A draft exam returns nothing because it has
 * no positions yet, and an absent or unranked row is left out rather than turned into a message about it.
 */
export async function resultMessagesForExam(examId:string):Promise<ExamResultMessage[]>{
  return messageRows(examId,true);
}

/**
 * The same bags with the publication gate lifted, for the one reader that has to count a message before it
 * can exist: the publish prompt asks how many families a result would reach while the exam is still a
 * draft. Nothing sends from this — `autoSendClassResults` reads the gated one, so an unpublished exam can
 * never be quoted to a family by the sender however this is used.
 */
export async function resultMessagesIgnoringStatus(examId:string):Promise<ExamResultMessage[]>{
  return messageRows(examId,false);
}

async function messageRows(examId:string,publishedOnly:boolean):Promise<ExamResultMessage[]>{
  if(!mongoose.isValidObjectId(examId))return [];
  const exam=await CenterExam.findById(examId).select('name date subjects status').lean<ExamDoc>();
  if(!exam||(publishedOnly&&exam.status!=='published'))return [];
  const subjects=(exam.subjects||[])
    .map(subject=>({id:String(subject._id),name:(subject.name?.bn||'').trim(),full:subject.fullMarks}))
    .filter(subject=>!!subject.name);
  const examName=localName(exam.name,'bn');
  const results=await CenterExamResult.find({exam:exam._id})
    .select('student classGroup marks total fullTotal percentage grade position').lean<ResultDoc[]>();
  /* A draft holds no positions — publishing writes them — so the ungated reader ranks the draft rows with
     the same pure rule `publishCenterExam` uses. Without this the publish prompt would count zero messages
     for every exam it is asking about, because `resultMessage` refuses a row with no position, and a prompt
     that says "there is nothing to send" about an exam holding 200 marked rows is the exact lie the count
     exists to prevent. The gated reader never re-ranks: a published row's stored position is the truth. */
  // Publish repairs older partial-absence rows before ranking. Preview the same effective grade while
  // still a draft, without mutating stored data or promising a message for an entirely absent student.
  if(!publishedOnly)for(const row of results){
    if(row.grade==='ABSENT'&&(row.marks||[]).some(mark=>!mark.absent&&mark.obtained!==null))row.grade='FAIL';
  }
  const draftPositions=publishedOnly?new Map<string,number>():rankByRow(results);
  return results.flatMap(row=>{
    if(!row.grade||!(row.marks||[]).length)return [];
    /* Absence is the grade the engine wrote, exactly as `examDetailView` reads it — the result row itself
       has no absent flag, only its per-subject marks do. */
    const absent=row.grade==='ABSENT';
    const values=resultMessage({
      examName,examDate:exam.date,subjects:subjects.filter(subject=>(row.marks||[]).some(mark=>String(mark.subject)===subject.id)),
      marks:(row.marks||[]).map(mark=>({subject:String(mark.subject),obtained:mark.absent?null:mark.obtained,absent:!!mark.absent,parts:mark.parts||[]})),
      // A stored total is quoted, never recomputed here: the message and the result table have to agree.
      total:absent?null:row.total??null,fullTotal:absent?null:row.fullTotal??null,
      position:absent?null:(publishedOnly?row.position:draftPositions.get(String(row._id)))??null,absent,
    });
    if(!values)return [];
    return [{classId:String(row.classGroup||''),studentId:String(row.student),values}];
  });
}

/** Positions publishing will write, per class, keyed by result row — see `messageRows`. */
function rankByRow(rows:ResultDoc[]):Map<string,number>{
  const byClass=new Map<string,ResultDoc[]>();
  for(const row of rows){
    const key=String(row.classGroup||'');
    const list=byClass.get(key)||[];
    list.push(row);
    byClass.set(key,list);
  }
  const out=new Map<string,number>();
  for(const list of byClass.values()){
    const positions=positionOf(list.filter(row=>!!row.grade).map(row=>({student:String(row.student),total:row.percentage??0,grade:String(row.grade||'')})));
    for(const row of list){
      const at=positions.get(String(row.student));
      if(at)out.set(String(row._id),at);
    }
  }
  return out;
}

/** The active saved scales, for the exam form's scale picker. */
export async function gradingScales(){
  const scales=await CenterGradingScale.find({}).sort({active:-1,name:1}).limit(20)
    .lean<{_id:mongoose.Types.ObjectId;name:string;ranges:{min:number;max:number;grade:string;point:number}[];active:boolean}[]>();
  return scales.map(scale=>({
    id:String(scale._id),name:scale.name,active:scale.active,
    ranges:scale.ranges.map(range=>({min:range.min,max:range.max,grade:range.grade,point:range.point})),
  }));
}
