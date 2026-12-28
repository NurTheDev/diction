/** The times each class sits, for the public front page: read from the saved weekly routine, never typed twice. */
import {connectDB} from '@/lib/db';
import {MasterRoutine} from '@/models/Routine';
import {WHOLE_CLASS} from '@/lib/classes/class-shared';
import {routineClasses} from './read';
import {usualTime,type DayOfTimes,type UsualTime} from './usual-time';
import type {Language} from './time';

export interface ClassTimes{id:string;name:string;shifts:Record<string,UsualTime>}

/** [] when nothing is written yet or the database is away: the page then leaves the whole part out. */
export async function publicClassTimes(language:Language):Promise<ClassTimes[]>{
  try{
    await connectDB();
    const classes=(await routineClasses(language)).filter(group=>group.active);
    const days=await MasterRoutine.find({classGroup:{$in:classes.map(group=>group.id)},active:{$ne:false},deletedAt:null})
      .select('classGroup shift dayType periods.start periods.end periods.deletedAt').lean<(DayOfTimes&{classGroup:unknown;shift:string})[]>();
    return classes.map(group=>{
      const own=days.filter(day=>String(day.classGroup)===group.id),shifts:ClassTimes['shifts']={};
      for(const word of new Set(own.map(day=>day.shift||WHOLE_CLASS))){
        const time=usualTime(own.filter(day=>(day.shift||WHOLE_CLASS)===word));
        if(time)shifts[word]=time;
      }
      return {id:group.id,name:group.name,shifts};
    }).filter(row=>Object.keys(row.shifts).length);
  }catch{console.error('Public class times unavailable; the front page leaves them out.');return []}
}
