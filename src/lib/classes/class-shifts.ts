import type {ClientSession} from 'mongoose';
import {CenterClassGroup,CenterStudent} from '@/models/CenterRecords';
import {CLASS_SHIFT_KEYS,SAVED_SHIFT_WORDS,isShiftKey,shiftKeyOfWord} from './class-shared';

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
  // A class written before the shift boxes only has the word.
  const word=shiftKeyOfWord(String(group.shift||''),SAVED_SHIFT_WORDS),keys=(group.shifts||[]).filter(Boolean),has=keys.length?keys:word?[word]:[];
  const missing=[...new Set(wanted.filter(shift=>isShiftKey(shift)&&!has.includes(shift)))];
  if(!missing.length)return;
  if(has.length===1)await CenterStudent.updateMany({classGroup:classId,status:{$ne:'removed'},examShift:{$in:['','general',null]}},
    {$set:{examShift:has[0]}},{session,timestamps:false});
  const all=[...CLASS_SHIFT_KEYS.filter(key=>has.includes(key)||missing.includes(key)),...has.filter(word=>!isShiftKey(word))];
  await CenterClassGroup.updateOne({_id:classId},{$set:{shifts:all,...(group.shift?{}:{shift:SAVED_SHIFT_WORDS[CLASS_SHIFT_KEYS.indexOf(all[0] as typeof CLASS_SHIFT_KEYS[number])]||''})}},
    {session,timestamps:false});
}
