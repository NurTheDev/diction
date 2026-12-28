/**
 * The two tools that write a whole week: the routine maker, and one day off for every class.
 *
 * Both follow the house rules: nothing written by hand is lost (old periods go to the day's own bin for
 * thirty days), one write leaves one line in a day's history, and a busy teacher is never booked twice.
 */
import mongoose from 'mongoose';
import {CenterClassGroup} from '@/models/CenterRecords';
import {MasterRoutine,TeachingAssignment} from '@/models/Routine';
import {User} from '@/models/User';
import {purgeAtFor} from '@/models/recycle';
import {audit} from '@/lib/admin/helpers';
import {classShiftWords} from '@/lib/classes/shift-words';
import type {MakeWeekInput,SaveWeekInput} from '@/schemas/routine';
import type {MasterDoc} from './bulk';
import {clashesFor,type RoutineClash} from './conflicts';
import {dayTypeOf} from './day';
import {refreshRoutine,setMasterDayType} from './engine';
import {recordHistory} from './history';
import {daySlots,makeWeek,type MadeWeek} from './maker';
import {actorName,centreWeek,masterWeek,routineClasses,shiftsForClass,type MasterDayView} from './read';

/** The weekdays the maker writes: taught days, and only the empty ones unless the old periods may go. */
const openDays=(week:readonly MasterDayView[],replace:boolean):number[]=>week
  .filter(day=>day.active&&day.dayType==='class'&&(replace||!day.periods.length)).map(day=>day.weekday);

/** Every other period of the centre. The week being written does not stand in its own way. */
async function othersOf(week:readonly MasterDayView[]){
  const own=new Set(week.flatMap(day=>day.periods.map(period=>period.id)));
  return (await centreWeek()).filter(slot=>!own.has(String(slot.periodId||'')));
}

/** What the maker proposes. Reads only. */
export async function planWeek(input:MakeWeekInput):Promise<MadeWeek>{
  const week=await masterWeek(input.classId,input.shift,'bn');
  return makeWeek({days:openDays(week,input.replace),slots:daySlots(input),subjects:input.subjects.filter(row=>row.perWeek),
    busy:await othersOf(week),seed:input.seed});
}

export type SaveWeekOutcome={status:'ok';periods:number;days:number}|{status:'invalid';fields:string[]}|{status:'clash';clashes:RoutineClash[]}|{status:'missing'};

/** Write the week that was shown, and remember who teaches what for the next time. */
export async function saveWeek({classId,shift,replace,periods,subjects,actor}:SaveWeekInput&{actor:string}):Promise<SaveWeekOutcome>{
  const group=await CenterClassGroup.findById(classId).select('name').lean<{name:{bn:string;en?:string}}|null>();
  if(!group)return {status:'missing'};
  const week=await masterWeek(classId,shift,'bn'),open=openDays(week,replace);
  // A day filled or closed since the preview is not written over.
  if(periods.some(period=>!open.includes(period.weekday)))return {status:'invalid',fields:['days']};
  const ids=[...new Set([...periods,...subjects].map(row=>row.teacher).filter(Boolean))];
  const teachers=new Map((await User.find({_id:{$in:ids},role:'teacher',active:true}).select('name').lean<{_id:unknown;name:string}[]>()).map(row=>[String(row._id),row.name]));
  if(teachers.size!==ids.length)return {status:'invalid',fields:['teacher']};
  const slots=periods.map((period,index)=>({periodId:`new-${index}`,classId,weekday:period.weekday,start:period.start,end:period.end,teacher:period.teacher,
    className:group.name.bn,subject:period.subjectBn,teacherName:teachers.get(period.teacher)||''}));
  const others=await othersOf(week),clashes=slots.flatMap(slot=>clashesFor(slot,others));
  if(clashes.length)return {status:'clash',clashes};

  const label={bn:group.name.bn,en:group.name.en||''},who=await actorName(actor),days=[...new Set(periods.map(period=>period.weekday))];
  const session=await mongoose.startSession();
  try{
    await session.withTransaction(async()=>{
      for(const weekday of days){
        const doc=await MasterRoutine.findOneAndUpdate({classGroup:classId,shift,weekday},
          {$set:{classLabel:label},$setOnInsert:{classGroup:classId,shift,weekday,active:true,createdBy:actor,periods:[]}},
          {upsert:true,new:true,setDefaultsOnInsert:true,runValidators:true,session}) as unknown as MasterDoc;
        const old=doc.periods.filter(period=>!(period.deletedAt instanceof Date));
        if(dayTypeOf(doc.dayType)!=='class'||old.length&&!replace)throw new Error('DAY_TAKEN');
        const now=new Date();
        for(const period of old){period.deletedAt=now;period.deletedBy=new mongoose.Types.ObjectId(actor);period.purgeAt=purgeAtFor(now)}
        const mine=periods.filter(period=>period.weekday===weekday).sort((a,b)=>a.start.localeCompare(b.start));
        doc.periods.push(...mine.map((period,index)=>({start:period.start,end:period.end,subject:{bn:period.subjectBn,en:period.subjectEn},
          teacher:period.teacher||null,room:'',jointWith:null,order:index+1,note:'',source:'own',masterPeriod:null})));
        recordHistory(doc,{actor,actorName:who,code:'weekMade',params:{count:mine.length}});
        await doc.save({session});
      }
      for(const row of subjects)if(row.teacher&&row.perWeek)await TeachingAssignment.updateOne(
        {teacher:row.teacher,classGroup:classId,'subject.bn':row.bn},
        {$set:{teacherLabel:teachers.get(row.teacher)||'',classLabel:label,'subject.en':row.en,periodsPerWeek:row.perWeek,active:true},
          $setOnInsert:{createdBy:actor}},{upsert:true,session,runValidators:true});
    });
  }catch(error){
    if((error as Error).message==='DAY_TAKEN')return {status:'invalid',fields:['days']};
    throw error;
  }finally{await session.endSession()}
  await audit(actor,'routine.week.make',classId);
  refreshRoutine();
  return {status:'ok',periods:periods.length,days:days.length};
}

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
