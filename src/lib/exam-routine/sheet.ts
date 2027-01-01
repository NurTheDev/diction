import 'server-only';
/** The exam spreadsheet on the server: a month to start from, what a sent tab would change, and using it. */
import {createHash,randomUUID} from 'node:crypto';
import mongoose from 'mongoose';
import bn from '@/messages/bn.json';
import en from '@/messages/en.json';
import {CenterExam,CenterExamResult,CenterStudent} from '@/models/CenterRecords';
import {CenterExamRoutine} from '@/models/CenterExamRoutine';
import {RoutineSheet} from '@/models/RoutineSheet';
import {audit} from '@/lib/admin/helpers';
import {softDelete} from '@/lib/admin/recycle';
import {dhakaDay} from '@/lib/admin/today';
import {asciiDigits} from '@/lib/admin/format';
import {acquireCenterLocks} from '@/lib/center/import-locks';
import {splitsIntoGroups} from '@/lib/classes/class-catalog';
import {CLASS_SHIFT_KEYS,SAVED_SHIFT_WORDS,shiftLabelsOf} from '@/lib/classes/class-shared';
import {STUDENT_GROUPS,type StudentGroup} from '@/lib/exams/subject-groups';
import {subjectPlan} from '@/lib/exams/subject-plan';
import {classDaysOff} from './clash-data';
import {monthBoard,monthRows} from './month-data';
import {ANY_DAY,fillMonth,monthDates} from './month-plan';
import {shiftsOf,validMonth} from './rules';
import {USUAL_MARKS,monthOfGrid,planExamSheet,tablesOf,writeExamGrid,type ExamLine,type ExamSheetPlan,type Grid,type SheetPlace,type TableFrame} from './sheet-grid';
import {changeEntry,createEntry,openEntry} from './write';

const KEY='exams' as const,LABELS=[en,bn].map(words=>shiftLabelsOf(key=>words.classAdmin[key]));
/** A shift as the office writes it above a table: "Morning", "Day", "Evening" first, then every other word for it. */
function shiftNames(shift:string):string[]{
  const at=Math.max((CLASS_SHIFT_KEYS as readonly string[]).indexOf(shift),SAVED_SHIFT_WORDS.indexOf(shift));
  if(at<0)return shift==='general'?[]:[shift];
  const key=CLASS_SHIFT_KEYS[at];
  return [`${key[0].toUpperCase()}${key.slice(1)}`,...LABELS.map(words=>words[key]),SAVED_SHIFT_WORDS[at]];
}

type Lean={_id:unknown;classGroup:unknown;shift:string;date:string;subject:string;syllabus?:string;fullMarks:number;passMarks:number;groups?:StudentGroup[];exam:unknown;revision:number};
/** Every class and shift of that month with the exams it has. */
async function placesOf(month:string):Promise<(SheetPlace&{title:{bn:string;en:string}})[]>{
  const rows=await monthRows(month,null),ids=rows.map(row=>String(row._id));
  const [lines,off,students]=await Promise.all([
    CenterExamRoutine.find({month,classGroup:{$in:ids}}).select('classGroup shift date subject syllabus fullMarks passMarks groups exam revision').sort({date:1,subjectKey:1}).lean<Lean[]>(),
    classDaysOff(ids,`${month}-01`),
    CenterStudent.aggregate<{_id:{classGroup:unknown;shift:string;group:StudentGroup}}>([{$match:{status:'active',classGroup:{$in:rows.map(row=>row._id)},group:{$in:[...STUDENT_GROUPS]}}},{$group:{_id:{classGroup:'$classGroup',shift:'$examShift',group:'$group'}}}]),
  ]);
  const exams=lines.map(line=>line.exam),[out,marked]=exams.length?await Promise.all([CenterExam.distinct('_id',{_id:{$in:exams},status:{$ne:'draft'}}),CenterExamResult.distinct('exam',{exam:{$in:exams}})]):[[],[]];
  const locked=new Set([...out,...marked].map(String));
  return rows.flatMap(row=>{
    const classId=String(row._id),shifts=shiftsOf(row),away=off.get(classId);
    return shifts.map(shift=>({classId,shift,title:{bn:row.name.bn,en:row.name.en||row.name.bn},names:[...new Set([row.name.en||row.name.bn,row.name.bn])],shiftNames:shiftNames(shift),
      split:splitsIntoGroups({id:classId,name:row.name,level:row.level,year:row.academicYear})===true,holidays:away?.holidays||[],offDays:away?.offDays||[],
      students:STUDENT_GROUPS.filter(group=>students.some(({_id})=>String(_id.classGroup)===classId&&_id.group===group&&(_id.shift===shift||shifts.length===1))),
      lines:lines.filter(line=>String(line.classGroup)===classId&&line.shift===shift).map(line=>({id:String(line._id),revision:line.revision,locked:locked.has(String(line.exam)),
        date:line.date,subject:line.subject,syllabus:line.syllabus||'',fullMarks:line.fullMarks,passMarks:line.passMarks,groups:[...(line.groups||[])]}))}));
  });
}

/* ── a month to start from ── */

/** "2/2027", "2027-02", "Feb 2027", "2", or nothing for the month the office is busy with. '' when it is no month to plan. */
export function askedMonth(typed:string,today:string):string{
  const now=today.slice(0,7),next=(month:string)=>{const [year,number]=month.split('-').map(Number);return number===12?`${year+1}-01`:`${year}-${String(number+1).padStart(2,'0')}`};
  const words=asciiDigits(typed).toLowerCase().trim();
  if(!words)return Number(today.slice(8))>=20?next(now):now;
  const names='jan feb mar apr may jun jul aug sep oct nov dec'.split(' '),named=names.findIndex(name=>new RegExp(`\\b${name}`).test(words))+1;
  const year=/\b(20\d{2})\b/.exec(words)?.[1],number=named||Number(/(?:^|\D)(\d{1,2})(?:\D|$)/.exec(words.replace(/\b20\d{2}\b/,' '))?.[1]);
  if(!number||number>12)return '';
  const in_=(own:string)=>`${own}-${String(number).padStart(2,'0')}`,month=year?in_(year):in_(now.slice(0,4))>=now?in_(now.slice(0,4)):in_(String(Number(now.slice(0,4))+1));
  return validMonth(month)&&month>=now?month:'';
}
export interface ExamSheetStart{title:string;grid:Grid;frames:TableFrame[]}
/** A tab with the exams the website has. A month without one exam gets the centre's usual order on the exam days, to correct. */
export async function startExamSheet(month:string):Promise<ExamSheetStart>{
  const [places,board,plan]=await Promise.all([placesOf(month),monthBoard(month,'en',null),subjectPlan()]),today=dhakaDay(),begun=places.some(place=>place.lines.length),bands=new Map<string,{title:string;lines:ExamLine[]}[]>();
  for(const place of places){
    const usual=board.find(row=>row.id===place.classId&&row.shift===place.shift);
    const dates=begun||!usual||usual.weekday===ANY_DAY?[]:monthDates(month,usual.weekday).filter(date=>date>today&&!usual.holidays.includes(date));
    const lines:ExamLine[]=begun?place.lines:fillMonth(usual?.order||[],dates,3).map(row=>({date:row.date,subject:row.name,syllabus:'',fullMarks:USUAL_MARKS.full,passMarks:USUAL_MARKS.pass,groups:[]}));
    bands.set(place.shift,[...(bands.get(place.shift)||[]),...tablesOf(place,[...usual?.parts||[],...place.students],lines,plan)]);
  }
  const order=(shift:string)=>{const at=Math.max((CLASS_SHIFT_KEYS as readonly string[]).indexOf(shift),SAVED_SHIFT_WORDS.indexOf(shift));return at<0?9:at};
  return {title:new Intl.DateTimeFormat('en',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(`${month}-15T00:00:00Z`)),
    ...writeExamGrid([...bands].sort((a,b)=>order(a[0])-order(b[0])).map(([,tables])=>tables),plan)};
}

/* ── what came in ── */

export interface ExamSheetCheck extends ExamSheetPlan{titles:Map<string,{bn:string;en:string}>}
/** What a tab says, beside the exam routine of this moment. Writes nothing. */
export async function checkExamSheet(grid:Grid):Promise<ExamSheetCheck>{
  const month=monthOfGrid(grid),places=validMonth(month)?await placesOf(month):[];
  return {...planExamSheet(grid,places,await subjectPlan(),dhakaDay()),titles:new Map(places.map(place=>[place.classId,place.title]))};
}
export const examSheetSummary=(check:ExamSheetPlan)=>{
  const errors=check.marks.filter(mark=>mark.kind==='error').length;
  return {errors,warnings:check.marks.length-errors,lines:check.lines,changes:check.changes.reduce((sum,row)=>sum+row.added.length+row.edited.length+row.removed.length,0),tables:check.tables};
};
const signOf=(plan:ExamSheetPlan)=>createHash('sha256').update(JSON.stringify(plan.changes)).digest('hex');
export interface ExamSheetState{linked:boolean;seenAt:Date|null;usedAt:Date|null;draft:{sentAt:Date;sign:string;check:ExamSheetCheck}|null}
export async function examSheetState():Promise<ExamSheetState>{
  const row=await RoutineSheet.findOne({key:KEY}).lean(),check=row?.draft?await checkExamSheet(JSON.parse(row.draft.grid) as Grid):null;
  return {linked:!!row?.tokenHash,seenAt:row?.seenAt||null,usedAt:row?.usedAt||null,draft:check?{sentAt:row!.draft!.sentAt,sign:signOf(check),check}:null};
}

export type ApplyExamSheet={status:'ok';exams:number}|{status:'none'|'errors'|'changed'};
/**
 * Put the sent month on the website, one class and shift at a time, each of them whole or not at all. When it
 * stops halfway the draft stays and shows only what is left, so pressing again finishes it. An exam the sheet
 * no longer has goes to the recycle bin.
 */
export async function applyExamSheet({sign,actor}:{sign:string;actor:string}):Promise<ApplyExamSheet>{
  const draft=(await examSheetState()).draft;
  if(!draft)return {status:'none'};
  const {check}=draft;
  if(check.marks.some(mark=>mark.kind==='error'))return {status:'errors'};
  if(draft.sign!==sign)return {status:'changed'};
  let exams=0;
  for(const {classId,shift,added,edited,removed} of check.changes){
    const place={classId,shift,month:check.month},session=await mongoose.startSession(),gone:string[]=[];
    try{await session.withTransaction(async()=>{
      gone.length=0;
      await acquireCenterLocks([`exam-class:${classId.toLowerCase()}`],session);
      for(const {id,revision} of removed){
        const entry=await openEntry(id,place,revision,session);
        if(entry.locked)throw Error('RESULTS_LOCKED');
        gone.push(String(entry.exam._id));
      }
      for(const {id,revision,after} of edited)await changeEntry(await openEntry(id,place,revision,session),after,actor,session);
      for(const line of added)await createEntry({requestId:randomUUID(),classId,shift,...line},actor,session);
    })}finally{await session.endSession()}
    for(const exam of gone)await softDelete('centerExam',exam,actor);
    exams+=added.length+edited.length+removed.length;
  }
  await RoutineSheet.updateOne({key:KEY},{$set:{draft:null,usedAt:new Date()}});
  await audit(actor,'exam.sheet.use',`${check.month}: ${exams}`);
  return {status:'ok',exams};
}
