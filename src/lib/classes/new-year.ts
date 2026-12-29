/**
 * 1 January, done by the site itself (owner, 2026-12-27).
 *
 * The daily job runs this every night and the classes page on every visit. From January to March it hands
 * last year's teachers, rooms and timetables to this year's classes once, moves every student one class up,
 * and gives them the new class's fee. Nothing happens twice, nobody is removed, and each move can be undone.
 */
import mongoose from 'mongoose';
import bn from '@/messages/bn.json';
import {formatDigits} from '@/lib/admin/format';
import {acquireCenterLocks,studentLock} from '@/lib/center/import-locks';
import {dhakaDay} from '@/lib/admin/today';
import {dhakaCalendar,type YearMonth} from '@/lib/center/month-status';
import {monthIndexOf,monthWordOf,type ClassStepRow,type FeeStepRow} from '@/lib/center/student-changes';
import {rememberExamRosters} from '@/lib/exams/exam-roster';
import {CenterActivityLog,CenterClassGroup,CenterPayment,CenterSettings,CenterStudent} from '@/models/CenterRecords';
import {Batch as OldBatch} from '@/models/Academic';
import {CenterExamRoutine} from '@/models/CenterExamRoutine';
import {CenterHomework} from '@/models/CenterHomework';
import {CenterSessionMove} from '@/models/CenterSessionMove';
import {LeadTrial} from '@/models/LeadTrial';
import {LearningMaterial} from '@/models/LearningMaterial';
import {PortalNotice} from '@/models/PortalNotice';
import {DailyRoutine,MasterRoutine,TeachingAssignment} from '@/models/Routine';
import {isPlainClass,nextPlace,placeOf,shiftInName,type ClassPlace} from './class-catalog';
import {ensureClassYears,setupLevel,setupName,yearActor} from './class-setup-db';
import {CLASS_SHIFT_KEYS,SAVED_SHIFT_WORDS,shiftKeyOfWord} from './class-shared';
import {purgeAtFor} from '@/models/recycle';
import {overlaps} from '@/lib/routine/time';
import {runShifts} from './class-shifts';
import {newYearStep,keptShift,newFeeStep,newYearStudent,normalFee,type NewYearAnswer} from './new-year-rules';

type Id=mongoose.Types.ObjectId;
export type Group={_id:Id;name:{bn:string;en?:string};level?:string;academicYear:number;active?:boolean;shift?:string;shifts?:string[];
  room?:string;teachers?:Id[];monthlyFee?:number;feeFree?:boolean;updatedAt:Date};
type Pupil={_id:Id;classGroup:Id;examShift?:string;startMonth:YearMonth;revision?:number;feeHistory:FeeStepRow[];classHistory:ClassStepRow[];newYear?:NewYearAnswer};
type Batch=mongoose.Document&{source:Id;target:Id;sourceFee:number|null;targetUpdatedAt:Date;createdAt:Date;
  rows:{student:Id;feeWaiting?:boolean;savedRevision:number;savedUpdatedAt:Date}[]};

export const FIELDS='name level academicYear active shift shifts room teachers monthlyFee feeFree updatedAt';
const STUDENT='classGroup examShift startMonth revision feeHistory classHistory newYear';
const RUNNING={$in:['active','on_hold']};
export const place=(group:Group)=>placeOf({id:String(group._id),name:group.name,level:group.level,year:group.academicYear});
/** The shift keys a class runs, also when it only has the old single word or says it in its name. */
export const shiftsOf=(group:Group):string[]=>{
  if(group.shifts?.length)return group.shifts;
  const word=shiftKeyOfWord(String(group.shift||''),SAVED_SHIFT_WORDS)||CLASS_SHIFT_KEYS[Math.max(shiftInName(group.name.bn),shiftInName(group.name.en))];
  return word?[word]:[];
};
const reasonFor=(year:number)=>bn.classAdmin.newYearReason.replace('{year}',formatDigits(String(year),'bn'));

/** The class of this year at that place; of two, the one with the same shift. Never a guess. */
export function targetAt(at:ClassPlace|null,from:Group,current:readonly Group[]):Group|null{
  const there=at?current.filter(group=>place(group)===at):[];
  if(there.length<2)return there[0]||null;
  const own=shiftsOf(from),same=there.filter(group=>shiftsOf(group).some(shift=>own.includes(shift)));
  return same.length===1?same[0]:null;
}

/** In December: how many students 1 January brings to each class of next year, by the rules of `runNewYear`. Nothing is written. */
export async function newYearArrivals(now:Date=new Date()):Promise<Map<string,number>>{
  const {year,month}=dhakaCalendar(now),coming=new Map<string,number>();
  if(month!==12)return coming;
  const groups=await CenterClassGroup.find({academicYear:{$in:[year,year+1]},active:true}).select(FIELDS).lean<Group[]>();
  const old=new Map(groups.filter(row=>row.academicYear===year).map(row=>[String(row._id),row])),next=groups.filter(row=>row.academicYear===year+1);
  // Paused students move too, but a class card counts only the active ones.
  const pupils=await CenterStudent.find({classGroup:{$in:[...old.keys()]},status:'active'}).select('classGroup startMonth classHistory newYear').lean<Pupil[]>();
  for(const pupil of pupils){
    const from=old.get(String(pupil.classGroup))!,level=place(from),step=newYearStep(pupil,year+1),to=step==='ask'?null:targetAt(step==='stays'?level:nextPlace(level),from,next);
    if(to)coming.set(String(to._id),(coming.get(String(to._id))||0)+1);
  }
  return coming;
}

async function transaction(work:(session:mongoose.ClientSession)=>Promise<void>):Promise<void>{
  const session=await mongoose.startSession();
  try{await session.withTransaction(()=>work(session))}finally{await session.endSession()}
}

/** The last month each student has paid for: a month with money on it is never priced again. */
async function lastPaid(ids:Id[],from:YearMonth,session:mongoose.ClientSession):Promise<Map<string,YearMonth>>{
  const rows=await CenterPayment.find({student:{$in:ids},status:'valid',type:'monthly',
    $or:[{academicYear:{$gt:from.year}},{academicYear:from.year,month:{$gte:from.month}}]})
    .select('student academicYear month').session(session).lean<{student:Id;academicYear:number;month:number}[]>();
  const last=new Map<string,YearMonth>();
  for(const row of rows){
    const month={year:row.academicYear,month:row.month},before=last.get(String(row.student));
    if(!before||monthIndexOf(before)<monthIndexOf(month))last.set(String(row.student),month);
  }
  return last;
}

/**
 * What one class hands to another: teachers, room, shifts and timetable. The timetable MOVES instead of being
 * copied, because a teacher's week and the clash check read every class, also a closed one, and would see
 * each period twice. A day the other class already has is left alone.
 */
async function handOver(old:Group,next:Group,from:string,actor:unknown,session:mongoose.ClientSession,extra:Partial<Group>={}):Promise<void>{
  const set={
    ...(!next.teachers?.length&&old.teachers?.length?{teachers:old.teachers}:{}),
    ...(!next.room&&old.room?{room:old.room}:{}),
    ...(!shiftsOf(next).length&&shiftsOf(old).length?{shifts:shiftsOf(old),shift:old.shift||''}:{}),
    ...extra,
  };
  // How the week is made goes along with the week; a class that already has its own plan keeps it.
  const plan=(await CenterClassGroup.findById(old._id).select('routinePlan').session(session).lean<{routinePlan?:unknown}|null>())?.routinePlan;
  if(plan)await CenterClassGroup.updateOne({_id:next._id,routinePlan:{$exists:false}},{$set:{routinePlan:plan}},{session});
  const label={classGroup:next._id,classLabel:{bn:next.name.bn,en:next.name.en||''}};
  let periods=0;
  const weeks=await MasterRoutine.find({classGroup:old._id}).select('shift weekday').session(session).lean<{_id:Id;shift:string;weekday:number}[]>();
  for(const week of weeks){
    if(await MasterRoutine.exists({classGroup:next._id,shift:week.shift,weekday:week.weekday}).session(session))continue;
    await MasterRoutine.updateOne({_id:week._id},{$set:label},{session});periods++;
  }
  const days=await DailyRoutine.find({classGroup:old._id,date:{$gte:from}}).select('shift date').session(session).lean<{_id:Id;shift:string;date:string}[]>();
  for(const day of days){
    if(await DailyRoutine.exists({classGroup:next._id,shift:day.shift,date:day.date}).session(session))continue;
    await DailyRoutine.updateOne({_id:day._id},{$set:label},{session});
  }
  const jobs=await TeachingAssignment.find({classGroup:old._id}).select('teacher subject.bn').session(session).lean<{_id:Id;teacher:Id;subject:{bn:string}}[]>();
  for(const job of jobs){
    if(await TeachingAssignment.exists({classGroup:next._id,teacher:job.teacher,'subject.bn':job.subject.bn}).session(session))continue;
    await TeachingAssignment.updateOne({_id:job._id},{$set:label},{session});
  }
  if(Object.keys(set).length)await CenterClassGroup.updateOne({_id:next._id},{$set:set},{session});
  Object.assign(next,set);
  if(Object.keys(set).length||periods||jobs.length)await CenterActivityLog.create([{actor,action:'class.update',target:next._id,
    after:{...set,carriedFrom:old._id,routineDays:periods,assignments:jobs.length}}],{session});
}

/** Class 7 of this year is taught like Class 7 of last year: the same teachers, room and timetable. */
async function carryOver(year:number,actor:unknown):Promise<void>{
  if(await CenterSettings.exists({key:'main',classYearsCarried:year}))return;
  await transaction(async session=>{
    await acquireCenterLocks([`class-year:${year}`],session);
    if(await CenterSettings.exists({key:'main',classYearsCarried:year}).session(session))return;
    const groups=await CenterClassGroup.find({academicYear:{$in:[year-1,year]},active:true}).select(FIELDS).sort({order:1,_id:1}).session(session).lean<Group[]>();
    const current=groups.filter(group=>group.academicYear===year);
    for(const old of groups.filter(group=>group.academicYear===year-1)){
      const next=targetAt(place(old),old,current);
      if(!next)continue;
      await handOver(old,next,`${year}-01-01`,actor,session);
    }
    await CenterSettings.updateOne({key:'main'},{$addToSet:{classYearsCarried:year}},{upsert:true,session});
  });
}

/** Move students of one class into another. `same` means it is the same class: nobody's fee changes. Returns how many moved. */
async function moveClass(sourceId:Id,targetId:Id,same:boolean,ids:Id[],month:YearMonth,actor:unknown,now:Date,reason=reasonFor(month.year)):Promise<number>{
  let moved=0;
  await transaction(async session=>{
    moved=0;
    await acquireCenterLocks([`class:${sourceId}`,`class:${targetId}`,...ids.map(id=>studentLock(String(id)))],session);
    const [source,target]=await Promise.all([sourceId,targetId].map(id=>CenterClassGroup.findById(id).select(FIELDS).session(session).lean<Group|null>()));
    if(!source||!target?.active)return;
    const students=await CenterStudent.find({_id:{$in:ids},classGroup:sourceId,status:RUNNING}).select(STUDENT).session(session).lean<Pupil[]>();
    if(!students.length)return;
    const paid=await lastPaid(students.map(row=>row._id),month,session),ran=shiftsOf(source);
    const from={id:String(source._id),name:source.name,fee:normalFee(source)},to={id:String(target._id),name:target.name,fee:normalFee(target)};
    const rows=students.map(student=>({student,shift:keptShift(student.examShift,ran),after:newYearStudent(student,from,to,
      {same,month,year:month.year,paid:paid.get(String(student._id))||null,reason,actor:String(actor),now})}));
    await runShifts(target._id,rows.map(row=>row.shift),session);
    const written=await CenterStudent.bulkWrite(rows.map(({student,shift,after})=>({updateOne:{
      filter:{_id:student._id,classGroup:sourceId,revision:student.revision??null},
      update:{$set:{classGroup:target._id,examShift:shift,feeHistory:after.feeHistory,classHistory:after.classHistory,
        revision:(student.revision??0)+1,updatedAt:now}},timestamps:false}})),{session});
    if(written.matchedCount!==rows.length)throw Error('STALE');
    await rememberExamRosters(source._id,students.map(student=>({student:student._id,examShift:student.examShift||''})),session);
    await CenterActivityLog.insertMany(rows.map(({student,after})=>({actor,action:'student.session.move',target:student._id,
      before:{classGroup:source._id},after:{classGroup:target._id,month:monthWordOf(month),reason,
        fee:after.feeHistory.length>student.feeHistory.length?after.feeHistory.at(-1)!.amount:undefined,feeWaiting:after.feeWaiting||undefined}})),{session});
    const left=await CenterStudent.countDocuments({classGroup:sourceId,status:RUNNING}).session(session);
    const archived=left===0&&source.active!==false;
    if(archived)await CenterClassGroup.updateOne({_id:sourceId},{$set:{active:false}},{session,timestamps:false});
    const [batch]=await CenterSessionMove.create([{source:sourceId,target:targetId,month:monthWordOf(month),reason,actor,auto:true,
      sourceFee:from.fee,archivedSource:archived,sourceUpdatedAt:source.updatedAt,targetUpdatedAt:target.updatedAt,
      rows:rows.map(({student,after})=>({student:student._id,beforeFeeHistory:student.feeHistory,beforeClassHistory:student.classHistory,
        beforeExamShift:student.examShift||'',feeWaiting:after.feeWaiting||undefined,savedRevision:(student.revision??0)+1,savedUpdatedAt:now}))}],{session});
    await CenterActivityLog.create([{actor,action:'class.session.move',target:sourceId,
      after:{batch:batch._id,target:targetId,month:monthWordOf(month),reason,students:rows.length,archived,auto:true}}],{session});
    moved=rows.length;
  });
  return moved;
}

/**
 * Students who came up while the new class had no fee get it once somebody sets it. From this month on, and
 * never for a paid month. Only a student who still pays the OLD class's fee is touched.
 */
export async function settleNewYearFees(now:Date=new Date(),classId?:string):Promise<number>{
  const today=dhakaCalendar(now),month={year:today.year,month:today.month};
  const waiting=await CenterSessionMove.find({auto:true,status:'applied','rows.feeWaiting':true,...(classId?{target:classId}:{})}).select('_id target').lean<{_id:Id;target:Id}[]>();
  let priced=0;
  for(const {_id,target} of waiting){
    const group=await CenterClassGroup.findById(target).select(FIELDS).lean<Group|null>();
    if(!group||normalFee(group)===null)continue;
    await transaction(async session=>{
      const batch=await CenterSessionMove.findById(_id).session(session) as Batch|null;
      if(!batch)return;
      const rows=batch.rows.filter(row=>row.feeWaiting);
      await acquireCenterLocks([`class:${target}`,...rows.map(row=>studentLock(String(row.student)))],session);
      const fresh=await CenterClassGroup.findById(target).select(FIELDS).session(session).lean<Group|null>(),fee=fresh?normalFee(fresh):null;
      if(!fresh||fee===null)return;
      const ids=rows.map(row=>row.student),paid=await lastPaid(ids,month,session),reason=reasonFor(Number(monthWordOf(month).slice(0,4)));
      const students=new Map((await CenterStudent.find({_id:{$in:ids},classGroup:target,status:RUNNING}).select(STUDENT).session(session).lean<Pupil[]>()).map(row=>[String(row._id),row]));
      const changed:string[]=[];
      for(const row of rows){
        row.feeWaiting=false;
        const student=students.get(String(row.student));
        const step=student&&newFeeStep(student.feeHistory,batch.sourceFee,fee,month,paid.get(String(row.student))||null,{reason,actor:String(batch.get('actor')),now});
        if(!student||!step)continue;
        const revision=(student.revision??0)+1;
        const written=await CenterStudent.updateOne({_id:student._id,revision:student.revision??null},
          {$push:{feeHistory:step},$set:{revision,updatedAt:now}},{session,timestamps:false});
        if(written.matchedCount!==1)throw Error('STALE');
        if(row.savedRevision===revision-1){row.savedRevision=revision;row.savedUpdatedAt=now}
        changed.push(String(student._id));
      }
      // Pricing the class is the expected next step, so it does not block the undo of the move.
      batch.targetUpdatedAt=fresh.updatedAt;
      batch.markModified('rows');
      await batch.save({session});
      if(changed.length)await CenterActivityLog.create([{actor:batch.get('actor'),action:'class.fee.newyear',target,
        after:{batch:batch._id,from:batch.sourceFee,fee,month:monthWordOf(month),students:changed}}],{session});
      priced+=changed.length;
    });
  }
  return priced;
}

/** Close a class nobody sits in any more. */
const closeIfEmpty=(id:Id,reason:string,actor:unknown):Promise<void>=>transaction(async session=>{
  await acquireCenterLocks([`class:${id}`],session);
  if(await CenterStudent.exists({classGroup:id,status:{$ne:'removed'}}).session(session))return;
  const closed=await CenterClassGroup.updateOne({_id:id,active:true},{$set:{active:false}},{session,timestamps:false});
  if(closed.modifiedCount)await CenterActivityLog.create([{actor,action:'class.update',target:id,after:{active:false,reason}}],{session});
});

/** Last year's classes and Model Test batches without a student close, so a list shows each class once. */
async function closeEmpty(year:number,actor:unknown):Promise<void>{
  const old=(await CenterClassGroup.find({academicYear:year,active:true}).select(FIELDS).lean<Group[]>()).filter(group=>place(group));
  for(const group of old)await closeIfEmpty(group._id,reasonFor(year+1),actor);
}

/**
 * Class 1-3 were added by themselves before the owner said the center teaches from Class 4. Closed once, never
 * deleted: a class with students stays, and so does the class those students go to next year.
 */
async function closeUntaught(year:number,actor:unknown):Promise<void>{
  if(await CenterSettings.exists({key:'main',untaughtClosed:true}))return;
  const low=(await CenterClassGroup.find({academicYear:{$in:[year,year+1]},active:true}).select(FIELDS).lean<Group[]>())
    .filter(group=>/^c[1-3]$/.test(place(group)||'')&&isPlainClass(group));
  const busy=new Set((await CenterStudent.distinct('classGroup',{classGroup:{$in:low.map(group=>group._id)},status:RUNNING})).map(String));
  const used=new Set(low.filter(group=>busy.has(String(group._id))).map(group=>`${group.academicYear}:${place(group)}`));
  for(const group of low){
    const grade=Number(place(group)!.slice(1));
    if(group.academicYear>year&&(used.has(`${year}:c${grade}`)||used.has(`${year}:c${grade-1}`)))continue;
    await closeIfEmpty(group._id,bn.classAdmin.untaughtReason,actor);
  }
  await CenterSettings.updateOne({key:'main'},{$set:{untaughtClosed:true}},{upsert:true});
}

/** One class saved twice: the class that stays (the one with more students) and the one that goes into it. */
export type ClassTwin={main:Group&{students:number};twin:Group&{students:number}};
export async function classTwins(now:Date=new Date()):Promise<ClassTwin[]>{
  const {year}=dhakaCalendar(now);
  const groups=(await CenterClassGroup.find({academicYear:{$in:[year,year+1]},active:true}).select(`${FIELDS} order`).sort({order:1,_id:1}).lean<Group[]>())
    .filter(group=>place(group)&&isPlainClass(group));
  const sets=new Map<string,Group[]>();
  for(const group of groups){const key=`${group.academicYear}:${place(group)}`;sets.set(key,[...sets.get(key)||[],group])}
  const doubles=[...sets.values()].filter(set=>set.length>1);
  if(!doubles.length)return [];
  const rolls=await CenterStudent.aggregate<{_id:Id;count:number}>([{$match:{classGroup:{$in:doubles.flat().map(group=>group._id)},status:RUNNING}},{$group:{_id:'$classGroup',count:{$sum:1}}}]);
  const students=new Map(rolls.map(row=>[String(row._id),row.count]));
  return doubles.flatMap(set=>{
    const [main,...rest]=set.map(group=>({...group,students:students.get(String(group._id))||0})).sort((a,b)=>b.students-a.students);
    return rest.map(twin=>({main,twin}));
  });
}

/**
 * Both halves had a timetable for the same day and shift. What fits beside the periods of the class that stays
 * is added; a period at the same time goes to that day's own bin, where it can be brought back for 30 days.
 */
async function mergeDays(Model:typeof MasterRoutine|typeof DailyRoutine,goes:Group,stays:Group,filter:object,session:mongoose.ClientSession):Promise<void>{
  type Period={toObject():object;start:string;end:string;deletedAt?:Date|null;purgeAt?:Date|null};
  type Day=mongoose.Document&{shift:string;weekday?:number;date?:string;periods:Period[]};
  const now=new Date();
  for(const from of await Model.find({classGroup:goes._id,...filter}).session(session) as unknown as Day[]){
    const into=await Model.findOne({classGroup:stays._id,shift:from.shift,...(from.date?{date:from.date}:{weekday:from.weekday})}).session(session) as unknown as Day|null;
    const live=from.periods.filter(period=>!period.deletedAt);
    if(!into||!live.length)continue;
    const own=into.periods.filter(period=>!period.deletedAt);
    into.periods.push(...live.map(period=>({...period.toObject(),_id:new mongoose.Types.ObjectId(),
      ...(own.some(other=>overlaps(period.start,period.end,other.start,other.end))?{deletedAt:now,purgeAt:purgeAtFor(now)}:{})}) as unknown as Period));
    for(const period of live){period.deletedAt=now;period.purgeAt=purgeAtFor(now)}
    await into.save({session});await from.save({session});
  }
}

/** Put the second record of a class into the first: every student keeps the fee they pay (also when the two halves had different fees; the class that stays keeps its own), then the empty record closes. */
export async function joinClassTwin({main,twin}:Pick<ClassTwin,'main'|'twin'>,actor:unknown,now:Date=new Date()):Promise<number>{
  const today=dhakaCalendar(now),day=dhakaDay(now),reason=bn.classAdmin.twins.reason;
  let ready=false;
  await transaction(async session=>{
    ready=false;
    await acquireCenterLocks([`class:${main._id}`,`class:${twin._id}`],session);
    const [stays,goes]=await Promise.all([main,twin].map(group=>CenterClassGroup.findOne({_id:group._id,active:true}).select(FIELDS).session(session).lean<Group|null>()));
    if(!stays||!goes)return;
    // One name, year and shift may be there once, and the class that stays is about to get this shift: the other lets go of the word first.
    if(!stays.shift&&goes.shift)await CenterClassGroup.updateOne({_id:goes._id},{$set:{shifts:shiftsOf(goes),shift:String(goes._id)}},{session,timestamps:false});
    const teachers=[...new Map([...stays.teachers||[],...goes.teachers||[]].map(id=>[String(id),id])).values()];
    await handOver(goes,stays,day,actor,session,{
      ...(teachers.length>(stays.teachers?.length||0)?{teachers}:{}),
      ...(normalFee(stays)===null&&normalFee(goes)!==null?{monthlyFee:goes.monthlyFee||0,feeFree:goes.feeFree===true}:{}),
    });
    await mergeDays(MasterRoutine,goes,stays,{},session);
    await mergeDays(DailyRoutine,goes,stays,{date:{$gte:day}},session);
    await runShifts(stays._id,shiftsOf(goes),session);
    if(!stays.shift||String(stays.shift)!==goes.shift)await CenterClassGroup.updateOne({_id:goes._id,shift:String(goes._id)},{$set:{shift:goes.shift}},{session,timestamps:false});
    const move=[{classGroup:goes._id},{$set:{classGroup:stays._id}},{session,timestamps:false}] as const;
    await PortalNotice.updateMany(...move);
    await LearningMaterial.updateMany(...move);
    await OldBatch.updateMany(...move);
    await CenterHomework.updateMany({...move[0],dueDate:{$gte:day}},move[1],move[2]);
    await LeadTrial.updateMany({...move[0],status:{$in:['active','ready']}},move[1],move[2]);
    for(const row of await CenterExamRoutine.find({classGroup:goes._id,date:{$gte:day}}).select('shift date subjectKey').session(session).lean<{_id:Id;shift:string;date:string;subjectKey:string}[]>()){
      if(await CenterExamRoutine.exists({classGroup:stays._id,shift:row.shift,date:row.date,subjectKey:row.subjectKey}).session(session))continue;
      await CenterExamRoutine.updateOne({_id:row._id},{$set:{classGroup:stays._id}},{session,timestamps:false});
    }
    ready=true;
  });
  if(!ready)return 0;
  const ids=(await CenterStudent.find({classGroup:twin._id,status:RUNNING}).select('_id').sort({_id:1}).lean<{_id:Id}[]>()).map(row=>row._id);
  let moved=0;
  for(let at=0;at<ids.length;at+=250)moved+=await moveClass(twin._id,main._id,true,ids.slice(at,at+250),{year:today.year,month:today.month},actor,now,reason);
  await closeIfEmpty(twin._id,reason,actor);
  return moved;
}

/**
 * Each fixed class is called by its fixed name: "SSC 2027" of 2026 is Class 10, and an English name that says
 * another class than the Bangla one is corrected. A section the center named itself keeps its name.
 */
async function tidyClassNames(years:number[],actor:unknown):Promise<void>{
  const groups=await CenterClassGroup.find({academicYear:{$in:years},active:true}).select(FIELDS).sort({order:1,_id:1}).lean<Group[]>();
  for(const group of groups){
    const at=place(group);
    if(!at||!isPlainClass(group))continue;
    const name=setupName(at);
    if(group.name.bn===name.bn&&group.name.en===name.en)continue;
    // Two of one class are joined first; until then their own words tell them apart.
    if(groups.some(other=>other!==group&&other.academicYear===group.academicYear&&place(other)===at))continue;
    // The level still says which batch it is, so nothing that reads it changes its answer.
    const level=placeOf({id:'',name:{bn:group.level||''},year:group.academicYear})===at?group.level:setupLevel(at.startsWith('c')?at:`${at}-${group.academicYear}`);
    const written=await CenterClassGroup.updateOne({_id:group._id,'name.bn':group.name.bn},{$set:{name,level}},{timestamps:false});
    if(written.modifiedCount)await CenterActivityLog.create({actor,action:'class.update',target:group._id,before:{name:group.name},after:{name}});
  }
}

/** Join what is saved twice and call every fixed class by its name. A join that fails is tried again the next day. */
export async function oneClassEach(now:Date,actor:unknown):Promise<number>{
  const {year}=dhakaCalendar(now);
  let joined=0;
  // "Class 4 (Day)": the shift goes into the class before its name loses it.
  for(const group of await CenterClassGroup.find({academicYear:{$in:[year,year+1]},active:true}).select(FIELDS).lean<Group[]>())
    if(!group.shifts?.length&&!group.shift&&place(group)&&isPlainClass(group)&&shiftsOf(group).length)
      await transaction(session=>runShifts(group._id,shiftsOf(group),session));
  for(const pair of await classTwins(now))
    try{await joinClassTwin(pair,actor,now);joined++}catch(error){console.error('[classes] not joined',String(pair.twin._id),error)}
  await tidyClassNames([year,year+1],actor);
  await closeUntaught(year,actor);
  return joined;
}
let tidied='';
/** Once a day per server, after the first admin page: nobody has to open the classes page to get rid of a double. */
export async function oneClassEachToday(actor:unknown):Promise<void>{
  const now=new Date(),day=dhakaDay(now);
  if(tidied===day)return;
  tidied=day;
  try{await oneClassEach(now,actor)}catch(error){tidied='';console.error('[classes] doubles',error)}
}

export type NewYearReport={added:number;joined:number;moved:number;priced:number};
export async function runNewYear(now:Date=new Date(),actorId?:string):Promise<NewYearReport>{
  const added=await ensureClassYears(now,actorId),today=dhakaCalendar(now),{year}=today,month={year,month:today.month};
  const report:NewYearReport={added,joined:0,moved:0,priced:0};
  const actor=await yearActor(actorId);
  if(!actor)return report;
  report.joined=await oneClassEach(now,actor);
  // Until March, so a night the job did not run is made good; after that a student in an old class was left there on purpose.
  if(today.month<=3){
    await carryOver(year,actor);
    const groups=await CenterClassGroup.find({academicYear:{$in:[year-1,year]}}).select(FIELDS).sort({order:1,_id:1}).lean<Group[]>();
    const sources=groups.filter(group=>group.academicYear===year-1&&place(group)),current=groups.filter(group=>group.academicYear===year&&group.active!==false);
    const everyone=await CenterStudent.find({classGroup:{$in:sources.map(group=>group._id)},status:RUNNING}).select('classGroup startMonth classHistory newYear').sort({_id:1}).lean<Pupil[]>();
    const undone=new Set((await CenterSessionMove.distinct('source',{auto:true,status:'undone',month:new RegExp(`^${year}-`),source:{$in:sources.map(group=>group._id)}})).map(String));
    const failed:unknown[]=[];
    for(const source of sources){
      if(undone.has(String(source._id)))continue;
      const roll=everyone.filter(student=>String(student.classGroup)===String(source._id));
      for(const same of [true,false]){
        const target=targetAt(same?place(source):nextPlace(place(source)),source,current);
        const ids=roll.filter(student=>newYearStep(student,year)===(same?'stays':'up')).map(student=>student._id);
        if(!target)continue;
        for(let at=0;at<ids.length;at+=250){
          try{report.moved+=await moveClass(source._id,target._id,same,ids.slice(at,at+250),month,actor,now)}
          catch(error){failed.push(error);console.error('[new year] class not moved',String(source._id),error)}
        }
      }
    }
    await closeEmpty(year-1,actor);
    if(failed.length)throw new AggregateError(failed,'NEW_YEAR_INCOMPLETE');
  }
  report.priced=await settleNewYearFees(now);
  return report;
}
