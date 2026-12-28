/** One weekday off for every class, and its undo. The weeks themselves are made in `centre-week.ts`. */
import {MasterRoutine} from '@/models/Routine';
import {classShiftWords} from '@/lib/classes/shift-words';
import {setMasterDayType} from './engine';
import {masterWeek,routineClasses,shiftsForClass} from './read';

/**
 * Make one weekday the day off of every class and shift. A class that has periods or its weekly exam on
 * that day is left alone and named, because its day off would cancel something somebody planned.
 */
export async function closeWeekday({weekday,actor}:{weekday:number;actor:string}):Promise<{closed:string[];kept:string[]}>{
  const words=await classShiftWords(),closed:string[]=[],kept=new Set<string>();
  for(const group of await routineClasses('bn'))for(const shift of await shiftsForClass(group,words)){
    const day=(await masterWeek(group.id,shift,'bn'))[weekday];
    if(day.dayType==='off')continue;
    if(day.dayType!=='class'||day.periods.length){kept.add(group.id);continue}
    const saved=await setMasterDayType({classId:group.id,shift,weekday,dayType:'off',actor});
    if(saved.status==='ok'&&saved.id)closed.push(saved.id);else kept.add(group.id);
  }
  return {closed,kept:[...kept]};
}

/** Undo of the above: the days it closed, and only those that are still closed, are class days again. */
export async function reopenDays({ids,actor}:{ids:string[];actor:string}):Promise<void>{
  for(const day of await MasterRoutine.find({_id:{$in:ids},dayType:'off'}).select('classGroup shift weekday').lean<{classGroup:unknown;shift:string;weekday:number}[]>())
    await setMasterDayType({classId:String(day.classGroup),shift:day.shift,weekday:day.weekday,dayType:'class',actor});
}
