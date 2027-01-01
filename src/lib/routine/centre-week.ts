/**
 * The whole centre's routine, on the server: what every class needs, the week the solver proposes, and one
 * class of it written down. House rules: nothing written by hand is lost (old periods go to their day's bin
 * for thirty days), one write leaves one line in a day's history, a teacher is never booked twice.
 */
import mongoose from 'mongoose';
import {CenterClassGroup,CenterStudent} from '@/models/CenterRecords';
import {MasterRoutine,TeachingAssignment} from '@/models/Routine';
import {User} from '@/models/User';
import {purgeAtFor} from '@/models/recycle';
import {audit} from '@/lib/admin/helpers';
import {WHOLE_CLASS,routineShiftWords} from '@/lib/classes/class-shared';
import {gradeOfGroup,placeOf} from '@/lib/classes/class-catalog';
import {classShiftWords} from '@/lib/classes/shift-words';
import {STUDENT_GROUPS,isStudentGroup} from '@/lib/exams/subject-groups';
import {classPlanSchema,type MakeCentreInput,type SaveCentreClassInput} from '@/schemas/routine';
import type {MasterDoc} from './bulk';
import {activeTracks,dayTypesOf,defaultPlan,fitPlan,withTeachers,type ClassPlan} from './centre-plan';
import {solveCentre,type CentreWeek,type Taken} from './centre-solver';
import {clashesFor,scanSlots,type RoutineClash,type RoutineSlot} from './conflicts';
import {refreshRoutine} from './engine';
import {recordHistory} from './history';
import {examShiftForRoutine} from './linked-exams';
import {actorName,centreWeek,knownRooms,masterWeek,routineClasses,shiftsForClass,teacherOptions,type RoutineClass,type RoutineTeacher} from './read';
import {hasDepartments,subjectNameOf,usualSubjects} from './subject-names';
import type {Language} from './time';

export interface CentreClass{id:string;name:string;plan:ClassPlan;fresh:ClassPlan;
  /** Class 9 and up: the week can be written for each department. */
  departments:boolean;
  /** Periods the routine has now. They are replaced, and stay in the bin for thirty days. */
  written:number}
export interface AwayTime{teacher:string;weekday:number;start:string;end:string}
export interface CentreBoard{classes:CentreClass[];teachers:RoutineTeacher[];away:AwayTime[];rooms:string[]}

type StoredDay={classGroup:unknown;shift:string;weekday:number;dayType?:string;periods:{subject?:{bn?:string};teacher?:unknown;group?:string;deletedAt?:Date|null}[]};
const count=(map:Map<string,number>,key:string)=>map.set(key,(map.get(key)||0)+1);

/** Every running class with its plan: the saved one, or the centre's usual week with the teachers already known. */
export async function centreBoard(language:Language):Promise<CentreBoard>{
  const groups=await routineClasses(language),ids=groups.map(group=>group.id),words=await classShiftWords();
  const [docs,jobs,saved,students,teachers,rooms,away]=await Promise.all([
    MasterRoutine.find({classGroup:{$in:ids}}).select('classGroup shift weekday dayType periods').lean<StoredDay[]>(),
    TeachingAssignment.find({classGroup:{$in:ids},active:true}).sort({periodsPerWeek:-1}).select('classGroup teacher subject').lean<{classGroup:unknown;teacher:unknown;subject:{bn:string}}[]>(),
    CenterClassGroup.find({_id:{$in:ids}}).select('+routinePlan room').lean<{_id:unknown;routinePlan?:unknown;room?:string}[]>(),
    CenterStudent.find({classGroup:{$in:ids},status:{$in:['active','on_hold']},group:{$in:['science','commerce','arts']}}).select('classGroup examShift group').lean<{classGroup:unknown;examShift?:string;group:string}[]>(),
    teacherOptions(),knownRooms(),
    User.find({role:'teacher',active:true,'offTimes.0':{$exists:true}}).select('offTimes').lean<{_id:unknown;offTimes:Omit<AwayTime,'teacher'>[]}[]>(),
  ]);
  const active=new Set(teachers.map(teacher=>teacher.id));
  const classes=groups.map((group):CentreClass=>{
    const own=saved.find(row=>String(row._id)===group.id),days=docs.filter(doc=>String(doc.classGroup)===group.id);
    const here=students.filter(row=>String(row.classGroup)===group.id),departments=hasDepartments(group);
    const shifts=routineShiftWords(group,words),shiftList=shifts.length?shifts:[WHOLE_CLASS];
    const fresh=defaultPlan({grade:gradeOfGroup(like(group)),shifts:shiftList,split:departments,room:own?.room||'',usual:usualSubjects(like(group)),
      departments:here.length?(shift,part)=>here.some(row=>row.group===part&&(!row.examShift||row.examShift===examShiftForRoutine(group,shift,words))):undefined},subjectNameOf);
    const live=days.flatMap(day=>day.periods.filter(period=>!period.deletedAt).map(period=>({bn:period.subject?.bn||'',teacher:String(period.teacher||''),shift:day.shift,group:period.group||''})));
    // A Model Test batch has no week of its own until the office says so.
    if(['ssc','hsc'].includes(String(placeOf(like(group)))))fresh.on=false;
    // The exam day and the days off the office has already set win over the usual ones.
    for(const track of fresh.tracks){
      const set=days.filter(day=>day.shift===track.shift&&(day.dayType==='exam'||day.dayType==='off'));
      if(!set.length)continue;
      const exam=set.find(day=>day.dayType==='exam');
      if(exam)track.exam=exam.weekday;
      const off=set.filter(day=>day.dayType==='off').map(day=>day.weekday);
      if(off.length)track.off=off;
    }
    const kept=classPlanSchema.safeParse(own?.routinePlan);
    const known=[...live,...jobs.filter(job=>String(job.classGroup)===group.id).map(job=>({bn:job.subject.bn,teacher:String(job.teacher)}))].filter(item=>active.has(item.teacher));
    const plan=kept.success?fitPlan(kept.data as ClassPlan,fresh):withTeachers(fresh,known);
    return {id:group.id,name:group.name,departments,written:live.length,fresh:withTeachers(fresh,known),plan:gone(plan,active)};
  });
  return {classes,teachers,rooms:[...new Set([...rooms,...classes.flatMap(item=>[...item.plan.tracks,...item.plan.joint].map(row=>row.room))])].filter(Boolean),
    away:away.flatMap(row=>row.offTimes.map(({weekday,start,end})=>({teacher:String(row._id),weekday,start,end})))};
}
const like=(group:RoutineClass)=>({id:group.id,name:{bn:group.nameBn,en:group.nameEn},level:group.level,year:group.year||0});
/** A teacher whose account is closed is nobody's teacher any more. */
const gone=(plan:ClassPlan,active:ReadonlySet<string>):ClassPlan=>({...plan,subjects:plan.subjects.map(row=>({...row,
  teachers:Object.fromEntries(Object.entries(row.teachers).filter(([,teacher])=>active.has(teacher)))}))});

export interface MadeCentre extends CentreWeek{seed:number;
  /** What stands still around the made classes, so a change by hand is checked against it on screen. */
  taken:Taken[]}

/** Keep what was typed, then arrange the classes named in `make`. Nothing of the routine itself is written. */
export async function makeCentre({plans,away,make,seed}:MakeCentreInput):Promise<MadeCentre>{
  const names=new Map((await routineClasses('bn')).map(group=>[group.id,group.name]));
  const mine=plans.filter(row=>names.has(row.id));
  await Promise.all(mine.map(row=>CenterClassGroup.updateOne({_id:row.id},{$set:{routinePlan:row.plan}},{timestamps:false})));
  const people=[...new Set(away.map(row=>row.teacher))];
  await User.updateMany({role:'teacher','offTimes.0':{$exists:true},_id:{$nin:people}},{$unset:{offTimes:1}},{timestamps:false});
  await Promise.all(people.map(teacher=>User.updateOne({_id:teacher,role:'teacher'},{$set:{offTimes:away.filter(row=>row.teacher===teacher).map(({weekday,start,end})=>({weekday,start,end}))}},{timestamps:false})));
  const classes=mine.filter(row=>make.includes(row.id)).map(row=>({id:row.id,name:names.get(row.id)!,plan:row.plan as ClassPlan})),ids=new Set(classes.map(row=>row.id));
  const taken:Taken[]=[...(await centreWeek()).filter(slot=>!ids.has(String(slot.classId))).map(({weekday,start,end,teacher,room,className})=>({weekday,start,end,teacher,room,className})),
    ...away.map(row=>({...row,away:true}))];
  const teaches=new Map<string,Set<string>>();
  for(const row of mine)for(const subject of row.plan.subjects)for(const teacher of Object.values(subject.teachers))
    if(teacher)teaches.set(teacher,(teaches.get(teacher)||new Set()).add(subject.bn));
  const week=solveCentre({classes,taken,seed,teachers:[...teaches].map(([id,subjects])=>({id,subjects:[...subjects]}))});
  return {...week,seed,taken};
}

/** Who teaches what in a class and how often a week, from its lessons. */
export async function saveJobs({classId,label,lessons,teachers,actor,session}:{classId:string;label:{bn:string;en:string};
  lessons:readonly {teacher:string;subjectBn:string;subjectEn:string}[];teachers:ReadonlyMap<string,string>;actor:string;session:mongoose.ClientSession}):Promise<void>{
  const jobs=new Map<string,number>();
  for(const lesson of lessons)if(lesson.teacher)count(jobs,JSON.stringify([lesson.teacher,lesson.subjectBn,lesson.subjectEn]));
  for(const [key,periodsPerWeek] of jobs){
    const [teacher,bn,en]=JSON.parse(key) as string[];
    await TeachingAssignment.updateOne({teacher,classGroup:classId,'subject.bn':bn},
      {$set:{teacherLabel:teachers.get(teacher)||'',classLabel:label,'subject.en':en,periodsPerWeek:Math.min(60,periodsPerWeek),active:true},
        $setOnInsert:{createdBy:actor}},{upsert:true,session,runValidators:true});
  }
}

export type SaveClassOutcome={status:'ok';periods:number}|{status:'invalid';fields:string[]}|{status:'clash';clashes:RoutineClash[]}|{status:'missing'};

/** Write one class of the week that was shown: every shift, all seven days, in one transaction. */
export async function saveCentreClass({classId,pending,lessons,actor}:SaveCentreClassInput&{actor:string}):Promise<SaveClassOutcome>{
  const group=await CenterClassGroup.findById(classId).select('+routinePlan name').lean<{name:{bn:string;en?:string};routinePlan?:unknown}|null>();
  const parsed=classPlanSchema.safeParse(group?.routinePlan);
  if(!group||!parsed.success)return {status:'missing'};
  const plan=parsed.data as ClassPlan,shifts=[...new Set(activeTracks(plan).map(track=>track.shift))];
  if(!shifts.length||lessons.some(lesson=>lesson.shifts.some(shift=>!shifts.includes(shift))))return {status:'invalid',fields:['shift']};
  const ids=[...new Set(lessons.map(lesson=>lesson.teacher).filter(Boolean))];
  const teachers=new Map((await User.find({_id:{$in:ids},role:'teacher',active:true}).select('name').lean<{_id:unknown;name:string}[]>()).map(row=>[String(row._id),row.name]));
  if(teachers.size!==ids.length)return {status:'invalid',fields:['teacher']};

  /* The classes that follow in this save still hold their old week, so they are not in the way yet; each of
     them is checked against this one when its turn comes. A room is a warning on screen, never a refusal. */
  const own=lessons.map((lesson,index):RoutineSlot=>({periodId:`new-${index}`,classId,weekday:lesson.weekday,start:lesson.start,end:lesson.end,
    teacher:lesson.teacher,className:group.name.bn,subject:lesson.subjectBn,teacherName:teachers.get(lesson.teacher)||''}));
  const later=new Set([...pending,classId]),others=(await centreWeek()).filter(slot=>!later.has(String(slot.classId))).map(slot=>({...slot,room:''}));
  const clashes=[...scanSlots(own),...own.flatMap(slot=>clashesFor(slot,others))];
  if(clashes.length)return {status:'clash',clashes};

  const label={bn:group.name.bn,en:group.name.en||''},who=await actorName(actor);
  const session=await mongoose.startSession();
  try{
    await session.withTransaction(async()=>{
      for(const shift of shifts){
        const mine=lessons.filter(lesson=>lesson.shifts.includes(shift)),types=dayTypesOf(plan,shift,new Set(mine.map(lesson=>lesson.weekday)));
        for(let weekday=0;weekday<7;weekday++){
          const doc=await MasterRoutine.findOneAndUpdate({classGroup:classId,shift,weekday},
            {$set:{classLabel:label,active:true,dayType:types[weekday]},$setOnInsert:{classGroup:classId,shift,weekday,createdBy:actor,periods:[]}},
            {upsert:true,new:true,setDefaultsOnInsert:true,runValidators:true,session}) as unknown as MasterDoc;
          const now=new Date(),today=mine.filter(lesson=>lesson.weekday===weekday).sort((a,b)=>a.start.localeCompare(b.start)||a.group.localeCompare(b.group));
          const old=doc.periods.filter(period=>!(period.deletedAt instanceof Date));
          if(!old.length&&!today.length)continue;
          for(const period of old){period.deletedAt=now;period.deletedBy=new mongoose.Types.ObjectId(actor);period.purgeAt=purgeAtFor(now)}
          doc.periods.push(...today.map((lesson,index)=>({start:lesson.start,end:lesson.end,subject:{bn:lesson.subjectBn,en:lesson.subjectEn},
            teacher:lesson.teacher||null,room:lesson.room,jointWith:null,order:index+1,note:'',group:lesson.group,source:'own',masterPeriod:null})));
          recordHistory(doc,{actor,actorName:who,code:'weekMade',params:{count:today.length}});
          await doc.save({session});
        }
      }
      // Who teaches what here, for the lists that ask for it. One sitting of all shifts is one period of work.
      await saveJobs({classId,label,lessons,teachers,actor,session});
    });
  }finally{await session.endSession()}
  await audit(actor,'routine.week.make',classId);
  refreshRoutine();
  return {status:'ok',periods:lessons.length};
}

export interface RoutineSheet{classId:string;className:string;shift:string;group:string;room:string;columns:number;
  /** Seven days, 0 = Sunday. */
  days:{type:string;periods:{start:string;end:string;subjectBn:string;subjectEn:string;teacherName:string}[]}[]}
/** Every written week as one sheet of paper: a shift, or one department of a shift. */
export async function routineSheets(language:Language):Promise<RoutineSheet[]>{
  const sheets:RoutineSheet[]=[],words=await classShiftWords();
  for(const group of await routineClasses(language))for(const shift of await shiftsForClass(group,words)){
    const week=await masterWeek(group.id,shift,language),periods=week.flatMap(day=>day.dayType==='off'?[]:day.periods);
    if(!periods.length)continue;
    const parts=STUDENT_GROUPS.filter(part=>periods.some(period=>period.group===part)),rooms=(list:typeof periods)=>[...new Set(list.map(period=>period.room).filter(Boolean))];
    for(const part of parts.length?parts:[''] as const){
      const days=week.map(day=>({type:day.dayType,periods:day.dayType==='off'?[]:day.periods.filter(period=>!period.group||period.group===part)}));
      const mine=days.flatMap(day=>day.periods),own=rooms(mine);
      sheets.push({classId:group.id,className:group.name,shift,group:part,room:own.length===1?own[0]:'',columns:Math.max(...days.map(day=>day.periods.length)),days});
    }
  }
  return sheets;
}
