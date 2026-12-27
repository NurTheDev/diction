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
import {dhakaCalendar,type YearMonth} from '@/lib/center/month-status';
import {monthIndexOf,monthWordOf,type ClassStepRow,type FeeStepRow} from '@/lib/center/student-changes';
import {rememberExamRosters} from '@/lib/exams/exam-roster';
import {CenterActivityLog,CenterClassGroup,CenterPayment,CenterSettings,CenterStudent} from '@/models/CenterRecords';
import {CenterSessionMove} from '@/models/CenterSessionMove';
import {DailyRoutine,MasterRoutine,TeachingAssignment} from '@/models/Routine';
import {nextPlace,placeOf,type ClassPlace} from './class-catalog';
import {ensureClassYears,renameExamBatches,yearActor} from './class-setup-db';
import {SAVED_SHIFT_WORDS,shiftKeyOfWord} from './class-shared';
import {runShifts} from './class-shifts';
import {joinsThisYear,keptShift,newFeeStep,newYearStudent,normalFee} from './new-year-rules';

type Id=mongoose.Types.ObjectId;
type Group={_id:Id;name:{bn:string;en?:string};level?:string;academicYear:number;active?:boolean;shift?:string;shifts?:string[];
  room?:string;teachers?:Id[];monthlyFee?:number;feeFree?:boolean;updatedAt:Date};
type Pupil={_id:Id;classGroup:Id;examShift?:string;startMonth:YearMonth;revision?:number;feeHistory:FeeStepRow[];classHistory:ClassStepRow[]};
type Batch=mongoose.Document&{source:Id;target:Id;sourceFee:number|null;targetUpdatedAt:Date;createdAt:Date;
  rows:{student:Id;feeWaiting?:boolean;savedRevision:number;savedUpdatedAt:Date}[]};

const FIELDS='name level academicYear active shift shifts room teachers monthlyFee feeFree updatedAt';
const STUDENT='classGroup examShift startMonth revision feeHistory classHistory';
const RUNNING={$in:['active','on_hold']};
const place=(group:Group)=>placeOf({id:String(group._id),name:group.name,level:group.level,year:group.academicYear});
/** The shift keys a class runs, also when it only has the old single word. */
const shiftsOf=(group:Group):string[]=>{
  if(group.shifts?.length)return group.shifts;
  const word=shiftKeyOfWord(String(group.shift||''),SAVED_SHIFT_WORDS);
  return word?[word]:[];
};
const reasonFor=(year:number)=>bn.classAdmin.newYearReason.replace('{year}',formatDigits(String(year),'bn'));

/** The class of this year at that place; of two, the one with the same shift. Never a guess. */
function targetAt(at:ClassPlace|null,from:Group,current:readonly Group[]):Group|null{
  const there=at?current.filter(group=>place(group)===at):[];
  if(there.length<2)return there[0]||null;
  const own=shiftsOf(from),same=there.filter(group=>shiftsOf(group).some(shift=>own.includes(shift)));
  return same.length===1?same[0]:null;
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
 * Class 7 of this year is taught like Class 7 of last year: the same teachers, room and timetable. The
 * timetable MOVES instead of being copied, because a teacher's week and the clash check read every class,
 * also a closed one, and would see each period twice.
 */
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
      const set={
        ...(!next.teachers?.length&&old.teachers?.length?{teachers:old.teachers}:{}),
        ...(!next.room&&old.room?{room:old.room}:{}),
        ...(!shiftsOf(next).length&&shiftsOf(old).length?{shifts:shiftsOf(old),shift:old.shift||''}:{}),
      };
      const label={classGroup:next._id,classLabel:{bn:next.name.bn,en:next.name.en||''}};
      let periods=0;
      const weeks=await MasterRoutine.find({classGroup:old._id}).select('shift weekday').session(session).lean<{_id:Id;shift:string;weekday:number}[]>();
      for(const week of weeks){
        if(await MasterRoutine.exists({classGroup:next._id,shift:week.shift,weekday:week.weekday}).session(session))continue;
        await MasterRoutine.updateOne({_id:week._id},{$set:label},{session});periods++;
      }
      const days=await DailyRoutine.find({classGroup:old._id,date:{$gte:`${year}-01-01`}}).select('shift date').session(session).lean<{_id:Id;shift:string;date:string}[]>();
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
    await CenterSettings.updateOne({key:'main'},{$addToSet:{classYearsCarried:year}},{upsert:true,session});
  });
}

/** Move one class of last year. Returns how many students moved. */
async function moveClass(sourceId:Id,targetId:Id,same:boolean,ids:Id[],month:YearMonth,actor:unknown,now:Date):Promise<number>{
  let moved=0;
  await transaction(async session=>{
    moved=0;
    await acquireCenterLocks([`class:${sourceId}`,`class:${targetId}`,...ids.map(id=>studentLock(String(id)))],session);
    const [source,target]=await Promise.all([sourceId,targetId].map(id=>CenterClassGroup.findById(id).select(FIELDS).session(session).lean<Group|null>()));
    if(!source||!target?.active)return;
    const students=await CenterStudent.find({_id:{$in:ids},classGroup:sourceId,status:RUNNING}).select(STUDENT).session(session).lean<Pupil[]>();
    if(!students.length)return;
    const reason=reasonFor(month.year),paid=await lastPaid(students.map(row=>row._id),month,session),ran=shiftsOf(source);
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

/** Last year's Class 1-12 and Model Test batches without a student close, so a list shows each class once. */
async function closeEmpty(year:number,actor:unknown):Promise<void>{
  const old=(await CenterClassGroup.find({academicYear:year,active:true}).select(FIELDS).lean<Group[]>()).filter(group=>place(group));
  for(const group of old)await transaction(async session=>{
    await acquireCenterLocks([`class:${group._id}`],session);
    if(await CenterStudent.exists({classGroup:group._id,status:{$ne:'removed'}}).session(session))return;
    const closed=await CenterClassGroup.updateOne({_id:group._id,active:true},{$set:{active:false}},{session,timestamps:false});
    if(closed.modifiedCount)await CenterActivityLog.create([{actor,action:'class.update',target:group._id,after:{active:false,reason:reasonFor(year+1)}}],{session});
  });
}

export type NewYearReport={added:number;moved:number;priced:number};
export async function runNewYear(now:Date=new Date(),actorId?:string):Promise<NewYearReport>{
  const added=await ensureClassYears(now,actorId),today=dhakaCalendar(now),{year}=today,month={year,month:today.month};
  const report:NewYearReport={added,moved:0,priced:0};
  const actor=await yearActor(actorId);
  if(!actor)return report;
  await renameExamBatches([year,year+1],actor);
  // Until March, so a night the job did not run is made good; after that a student in an old class was left there on purpose.
  if(today.month<=3){
    await carryOver(year,actor);
    const groups=await CenterClassGroup.find({academicYear:{$in:[year-1,year]}}).select(FIELDS).sort({order:1,_id:1}).lean<Group[]>();
    const sources=groups.filter(group=>group.academicYear===year-1&&place(group)),current=groups.filter(group=>group.academicYear===year&&group.active!==false);
    const everyone=await CenterStudent.find({classGroup:{$in:sources.map(group=>group._id)},status:RUNNING}).select('classGroup startMonth classHistory').sort({_id:1}).lean<Pupil[]>();
    const undone=new Set((await CenterSessionMove.distinct('source',{auto:true,status:'undone',source:{$in:sources.map(group=>group._id)}})).map(String));
    const failed:unknown[]=[];
    for(const source of sources){
      if(undone.has(String(source._id)))continue;
      const roll=everyone.filter(student=>String(student.classGroup)===String(source._id));
      for(const same of [true,false]){
        const target=targetAt(same?place(source):nextPlace(place(source)),source,current);
        const ids=roll.filter(student=>joinsThisYear(student,year)===same).map(student=>student._id);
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
