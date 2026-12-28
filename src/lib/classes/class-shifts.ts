import type {ClientSession} from 'mongoose';
import {rememberExamRosters} from '@/lib/exams/exam-roster';
import {CenterClassGroup,CenterStudent} from '@/models/CenterRecords';
import {DailyRoutine,MasterRoutine} from '@/models/Routine';
import {CLASS_SHIFT_KEYS,SAVED_SHIFT_WORDS,WHOLE_CLASS,isShiftKey,shiftKeyOfWord} from './class-shared';

/** A class that gets its first shift keeps the routine it had: the whole-class week and dates go under that shift. */
export async function weekGetsShift(classId:unknown,word:string,session:ClientSession):Promise<void>{
  if(!word||word===WHOLE_CLASS)return;
  // A weekday or date the shift already has keeps its own; the whole-class one then stays where it is.
  const weekdays=await MasterRoutine.distinct('weekday',{classGroup:classId,shift:word}).session(session);
  await MasterRoutine.updateMany({classGroup:classId,shift:WHOLE_CLASS,weekday:{$nin:weekdays}},{$set:{shift:word}},{session,timestamps:false});
  const dates=await DailyRoutine.distinct('date',{classGroup:classId,shift:word}).session(session);
  await DailyRoutine.updateMany({classGroup:classId,shift:WHOLE_CLASS,date:{$nin:dates}},{$set:{shift:word}},{session,timestamps:false});
}

/** The shifts a class runs. One written before the shift boxes only has the word. */
export function shiftsRun(group:{shift?:string;shifts?:string[]}):string[]{
  const word=shiftKeyOfWord(String(group.shift||''),SAVED_SHIFT_WORDS),keys=(group.shifts||[]).filter(Boolean);
  return keys.length?keys:word?[word]:[];
}
const NO_SHIFT={$in:['',WHOLE_CLASS,null]};
/** The students of a one-shift class were never asked which one: they are in that one. */
const writeShift=(classId:unknown,shift:string,session:ClientSession)=>CenterStudent.updateMany(
  {classGroup:classId,status:{$ne:'removed'},examShift:NO_SHIFT},{$set:{examShift:shift}},{session,timestamps:false});

export type ShiftReply='ok'|'missing'|'last'|'students'|'routine';
/**
 * May a class go from these shifts to those? Its last shift, and one with students or a routine in it, is
 * never taken away under them. When a second shift comes, the students are written into the first.
 */
export async function mayRunShifts(classId:unknown,has:readonly string[],next:readonly string[],session:ClientSession):Promise<ShiftReply>{
  const gone=has.filter(shift=>!next.includes(shift));
  if(has.length>1&&gone.length){
    if(await CenterStudent.exists({classGroup:classId,status:{$ne:'removed'},examShift:{$in:gone}}).session(session))return 'students';
    const words=gone.map(shift=>SAVED_SHIFT_WORDS[CLASS_SHIFT_KEYS.indexOf(shift as typeof CLASS_SHIFT_KEYS[number])]||shift);
    if(await MasterRoutine.exists({classGroup:classId,shift:{$in:words},periods:{$elemMatch:{deletedAt:null}}}).session(session))return 'routine';
  }
  if(has.length===1&&next.length>1&&next.includes(has[0]))await writeShift(classId,has[0],session);
  return 'ok';
}

/** Take one shift off a class. */
export async function dropShift(classId:unknown,shift:string,session:ClientSession):Promise<ShiftReply>{
  const group=await CenterClassGroup.findById(classId).select('shift shifts').session(session).lean<{shift?:string;shifts?:string[]}|null>();
  if(!group)return 'missing';
  const has=shiftsRun(group),next=has.filter(own=>own!==shift);
  if(next.length===has.length)return 'ok';
  if(!next.length)return 'last';
  const may=await mayRunShifts(classId,has,next,session);
  if(may!=='ok')return may;
  await CenterClassGroup.updateOne({_id:classId},{$set:{shifts:next,shift:SAVED_SHIFT_WORDS[CLASS_SHIFT_KEYS.indexOf(next[0] as typeof CLASS_SHIFT_KEYS[number])]||next[0]}},{session,timestamps:false});
  return 'ok';
}

/** Put these students of a class into one of its shifts. An exam they already sat in their old shift keeps them. Returns how many changed. */
export async function putInShift(classId:unknown,shift:string,ids:readonly string[],today:string,session:ClientSession):Promise<number>{
  const filter={_id:{$in:ids},classGroup:classId,status:{$ne:'removed'},examShift:{$ne:shift}};
  const moving=await CenterStudent.find(filter).select('examShift').session(session).lean<{_id:unknown;examShift?:string}[]>();
  await rememberExamRosters(classId,moving.filter(row=>row.examShift).map(row=>({student:row._id,examShift:row.examShift!})),session,
    {date:{$lte:today},examShift:{$nin:['',WHOLE_CLASS,null]}});
  // The revision moves, so a student form that is still open does not put the old shift back.
  await CenterStudent.updateMany(filter,{$set:{examShift:shift},$inc:{revision:1}},{session});
  return moving.length;
}

/**
 * Make a class run these shifts too, because a student was put in one of them.
 *
 * A class with ONE shift never asked its students which one they are in. The moment it gets a second one,
 * those students are written into the first, or nobody could tell the two groups apart. The class keeps its
 * `updatedAt`: an open class form and the undo of a move are not disturbed by it.
 */
export async function runShifts(classId:unknown,wanted:readonly string[],session:ClientSession):Promise<void>{
  const group=await CenterClassGroup.findById(classId).select('shift shifts').session(session).lean<{shift?:string;shifts?:string[]}|null>();
  if(!group)return;
  const has=shiftsRun(group);
  const missing=[...new Set(wanted.filter(shift=>isShiftKey(shift)&&!has.includes(shift)))];
  if(!missing.length)return;
  if(has.length===1)await writeShift(classId,has[0],session);
  const all=[...CLASS_SHIFT_KEYS.filter(key=>has.includes(key)||missing.includes(key)),...has.filter(word=>!isShiftKey(word))];
  const shown=group.shift||SAVED_SHIFT_WORDS[CLASS_SHIFT_KEYS.indexOf(all[0] as typeof CLASS_SHIFT_KEYS[number])]||'';
  await CenterClassGroup.updateOne({_id:classId},{$set:{shifts:all,shift:shown}},{session,timestamps:false});
  await weekGetsShift(classId,shown,session);
}
