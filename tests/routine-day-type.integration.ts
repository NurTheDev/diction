/**
 * R9 · a weekday of a class's week can be its weekly day off or its weekly exam day — against a
 * disposable database.
 *
 * The brief: each class and shift picks its own, any of it can be changed again at any time, and nothing
 * the owner already wrote is lost by changing it. So this proves, with the real engine and the real
 * readers rather than a mock:
 *
 *   · the type is written on an EMPTY weekday too (the day is created as a label), and read back;
 *   · changing it leaves the periods exactly where they were, and changing it back restores the day;
 *   · a weekly day off holds nobody — its kept periods stop counting as a teacher or a room (the clash
 *     check) and stop appearing on a teacher's schedule — while every other weekday is unaffected;
 *   · a date that follows the week reads as a holiday with nothing running, a weekly exam day keeps its
 *     periods and its badge, and a date's OWN sheet still has the last word over the week;
 *   · the printed notice and the group message say the right thing for each;
 *   · a day written before the field existed reads as a teaching day, and bad input is refused.
 *
 * Synthetic records only, in an in-memory database of their own.
 *
 * Run: npm run test:r9:daytype
 */
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import mongoose from 'mongoose';
import assert from 'node:assert/strict';
import {preflight} from './helpers/env-preflight';
import {CenterClassGroup} from '../src/models/CenterRecords';
import {MasterRoutine} from '../src/models/Routine';
import {User} from '../src/models/User';
import {CenterExamRoutine} from '../src/models/CenterExamRoutine';
import {keyOf} from '../src/lib/exam-routine/rules';
import {examShiftForRoutine,linkedExamsForMonth} from '../src/lib/routine/linked-exams';
import {saveDailySheet,saveMasterPeriod,setMasterDayType} from '../src/lib/routine/engine';
import {duplicateMasterDay} from '../src/lib/routine/bulk';
import {dhakaCalendar} from '../src/lib/center/month-status';
import {centreSlots,centreWeek,dailySheet,masterWeek,printNotice,routineClass,shiftsForClass,teacherSchedule} from '../src/lib/routine/read';
import {classShiftWords} from '../src/lib/classes/shift-words';
import {masterDayTypeSchema} from '../src/schemas/routine';
import {weekGetsShift} from '../src/lib/classes/class-shifts';
import {closeWeekday,reopenDays} from '../src/lib/routine/week-tools';
import {centreBoard,makeCentre,saveCentreClass} from '../src/lib/routine/centre-week';
import type {ClassPlan} from '../src/lib/routine/centre-plan';
import {TeachingAssignment} from '../src/models/Routine';
import {classDispatchText} from '../src/lib/routine/dispatch';

const FRIDAY=5,SATURDAY=6;
/** The classes belong to the year this runs in: lists leave out last year's. */
const YEAR=dhakaCalendar(new Date()).year;
const FRIDAY_DATE='2026-11-20',SATURDAY_DATE='2027-01-02';
const SHIFT='সকাল';

const period=(teacher:string)=>({id:'',masterPeriod:'',start:'09:00',end:'09:50',subjectBn:'গণিত',subjectEn:'Maths',
  teacher,room:'R1',jointWith:'',order:0,note:''});

async function run(){
  await preflight({mongo:true,test:'tests/routine-day-type.integration.ts — needs a MongoDB'});
  const mongo=await MongoMemoryReplSet.create({replSet:{count:1}});
  await mongoose.connect(mongo.getUri(),{dbName:'routine_day_type_test'});
  try{
    const actor=String((await User.create({name:'DT actor',passwordHash:'x',role:'admin',email:`dt-${Date.now()}@example.test`}))._id);
    await MasterRoutine.init();
    const group=await CenterClassGroup.create({name:{bn:'অষ্টম শ্রেণি',en:'Class Eight'},academicYear:YEAR,
      shift:SHIFT,shifts:['morning'],active:true,monthlyFee:1000});
    const classId=String(group._id);
    const type=(weekday:number,dayType:'class'|'off'|'exam')=>setMasterDayType({classId,shift:SHIFT,weekday,dayType,actor});
    const day=async(weekday:number)=>(await masterWeek(classId,SHIFT,'bn')).find(entry=>entry.weekday===weekday)!;
    const history=async(weekday:number)=>
      ((await MasterRoutine.findOne({classGroup:classId,shift:SHIFT,weekday}).lean<{history?:unknown[]}|null>())?.history||[]).length;

    /* A Friday with one period, taught by the actor. */
    assert.equal((await saveMasterPeriod({classId,shift:SHIFT,weekday:FRIDAY,draft:period(actor),force:true,actor})).status,'ok');
    assert.equal((await day(FRIDAY)).dayType,'class','a day written without a type is a teaching day');
    assert.equal((await centreSlots(FRIDAY)).length,1);
    assert.equal((await dailySheet(classId,SHIFT,FRIDAY_DATE,'bn'))!.status,'normal');

    /* ── weekly day off ─────────────────────────────────────────────────────────────────────────── */
    assert.equal((await type(FRIDAY,'off')).status,'ok');
    const off=await day(FRIDAY);
    assert.equal(off.dayType,'off');
    assert.equal(off.periods.length,1,'marking a day off keeps what was written on it');
    assert.equal((await centreSlots(FRIDAY)).length,0,'a weekly day off holds no teacher and no room');
    assert.equal((await centreWeek()).length,0,'and the whole-week list leaves it out too');
    const offSheet=(await dailySheet(classId,SHIFT,FRIDAY_DATE,'bn'))!;
    assert.deepEqual([offSheet.status,offSheet.dayType,offSheet.periods.length,offSheet.stored],['holiday','off',0,false],
      'a date that follows the week is a holiday with nothing running');
    const offNotice=(await printNotice(FRIDAY_DATE,'bn'))!.classes.find(entry=>entry.classId===classId)!;
    assert.deepEqual([offNotice.status,offNotice.dayType,offNotice.periods.length],['holiday','off',0]);
    const schedule=(await teacherSchedule(actor,'bn',new Date('2026-11-20T06:00:00Z')))!;
    assert.equal(schedule.today.weekday,FRIDAY);
    assert.equal(schedule.today.rows.length,0,'a teacher is not given a period on their class\'s day off');

    /* Nothing new can be written onto a day off — not one period, and not a whole day duplicated onto it. */
    assert.equal((await saveMasterPeriod({classId,shift:SHIFT,weekday:FRIDAY,draft:period(actor),force:true,actor})).status,
      'invalid','a weekly day off refuses a new period');
    assert.equal((await saveMasterPeriod({classId,shift:SHIFT,weekday:0,draft:period(actor),force:true,actor})).status,'ok');
    assert.equal((await duplicateMasterDay({classId,shift:SHIFT,from:0,to:FRIDAY,force:true,actor})).status,
      'invalid','a weekly day off refuses a whole day duplicated onto it');
    /* A date that simply follows the week off carries no classes unless it is adjusted into a make-up day. */
    assert.equal((await saveDailySheet({classId,shift:SHIFT,date:FRIDAY_DATE,status:'normal',holidayReason:'',
      notes:'',examSubjectBn:'',examSubjectEn:'',examMode:'both',periods:[period(actor)],actor})).status,'invalid',
      'a weekly day off refuses classes posted past the screen');

    /* A date's own sheet still has the last word: a make-up class on a day off is possible. */
    assert.equal((await saveDailySheet({classId,shift:SHIFT,date:FRIDAY_DATE,status:'adjusted',holidayReason:'',
      notes:'make-up',examSubjectBn:'',examSubjectEn:'',examMode:'both',periods:[period(actor)],actor})).status,'ok');
    const madeUp=(await dailySheet(classId,SHIFT,FRIDAY_DATE,'bn'))!;
    assert.deepEqual([madeUp.stored,madeUp.status,madeUp.periods.length],[true,'adjusted',1],
      'a stored sheet speaks for its date whatever the week says');

    /* ── back to a teaching day: nothing was lost ───────────────────────────────────────────────── */
    assert.equal((await type(FRIDAY,'class')).status,'ok');
    assert.equal((await day(FRIDAY)).periods.length,1);
    assert.equal((await centreSlots(FRIDAY)).length,1,'the periods count again the moment the day is taught again');

    /* ── weekly exam day, on a weekday nobody had written ───────────────────────────────────────── */
    assert.equal((await day(SATURDAY)).id,null,'Saturday has no document yet');
    assert.equal((await type(SATURDAY,'exam')).status,'ok','the weekly board can mark an empty day for exams');
    const exam=await day(SATURDAY);
    assert.deepEqual([exam.dayType,exam.periods.length,exam.id!==null],['exam',0,true],'an empty weekday can carry a type');
    assert.equal((await dailySheet(classId,SHIFT,'2027-01-02','bn'))!.dayType,'exam','the same weekday remains an exam day on a future date');
    assert.equal((await printNotice('2027-01-02','bn'))!.classes.find(entry=>entry.classId===classId)!.dayType,'exam');
    const examSheet=(await dailySheet(classId,SHIFT,SATURDAY_DATE,'bn'))!;
    assert.deepEqual([examSheet.dayType,examSheet.status],['exam','normal'],'an exam day is still a day that runs');
    const examNotice=(await printNotice(SATURDAY_DATE,'bn'))!.classes.find(entry=>entry.classId===classId)!;
    assert.equal(examNotice.dayType,'exam');

    /* The monthly publisher uses canonical keys, while the weekly board stores the class's Bangla
       shift label. Only the exact dated class/shift match is brought into a weekly exam day. */
    const labels=[SHIFT,'দুপুর','সন্ধ্যা'];
    assert.equal(examShiftForRoutine(group,SHIFT,labels),'morning');
    assert.equal(examShiftForRoutine({shift:'প্রভাতী',shifts:[]},'প্রভাতী',labels),'প্রভাতী',
      'a legacy free-form shift must not be guessed into a canonical shift');
    const publish=async(date:string,shift='morning',subject='Science')=>CenterExamRoutine.create({
      requestId:crypto.randomUUID(),classGroup:group._id,shift,month:date.slice(0,7),date,subject,
      subjectKey:keyOf(subject),syllabus:'Chapter 4',fullMarks:80,passMarks:30,
      exam:new mongoose.Types.ObjectId(),createdBy:actor,updatedBy:actor,
    });
    const first=await publish(SATURDAY_DATE);
    const second=await publish(SATURDAY_DATE,'morning','Mathematics');
    await publish('2027-01-09','morning','Next Saturday');
    await publish(SATURDAY_DATE,'evening','Other shift');
    await publish('2027-01-03','morning','Sunday exam');
    const otherGroup=await CenterClassGroup.create({name:{bn:'নবম',en:'Nine'},academicYear:YEAR,
      shift:SHIFT,shifts:['morning'],active:true,monthlyFee:1000});
    await CenterExamRoutine.create({requestId:crypto.randomUUID(),classGroup:otherGroup._id,shift:'morning',
      month:'2027-01',date:SATURDAY_DATE,subject:'Other class',subjectKey:'other class',
      syllabus:'Not ours',fullMarks:60,passMarks:20,exam:new mongoose.Types.ObjectId(),createdBy:actor,updatedBy:actor});
    assert.deepEqual((await linkedExamsForMonth(classId,'morning','2027-01')).map(row=>row.subject),
      ['Mathematics','Science','Sunday exam','Next Saturday'].sort((a,b)=>{
        const dates:{[key:string]:string}={Mathematics:SATURDAY_DATE,Science:SATURDAY_DATE,
          'Sunday exam':'2027-01-03','Next Saturday':'2027-01-09'};
        return dates[a].localeCompare(dates[b])||a.localeCompare(b);
      }),'the monthly board keeps the dates rather than treating every Saturday as one exam');
    const linked=(await dailySheet(classId,SHIFT,SATURDAY_DATE,'bn'))!;
    assert.deepEqual(linked.linkedExams.map(row=>row.subject),['Mathematics','Science']);
    assert.deepEqual((await printNotice(SATURDAY_DATE,'en'))!.classes.find(row=>row.classId===classId)!.linkedExams.map(row=>row.subject),
      ['Mathematics','Science'],'the printable notice shares the live, class-scoped date');
    assert.deepEqual((await dailySheet(classId,SHIFT,'2027-01-09','bn'))!.linkedExams.map(row=>row.subject),['Next Saturday']);
    assert.deepEqual((await dailySheet(classId,SHIFT,'2027-01-03','bn'))!.linkedExams,[],
      'a dated monthly entry alone does not convert an ordinary teaching day into an exam day');
    assert.deepEqual((await dailySheet(classId,'evening',SATURDAY_DATE,'bn'))!.linkedExams,[],
      'another shift cannot borrow the weekly designation of this shift');
    await first.updateOne({$set:{syllabus:'Revised chapter',fullMarks:90}});
    assert.equal((await dailySheet(classId,SHIFT,SATURDAY_DATE,'bn'))!.linkedExams.find(row=>row.subject==='Science')!.syllabus,'Revised chapter',
      'monthly edits appear immediately without a duplicate daily record');
    assert.equal((await dailySheet(classId,SHIFT,SATURDAY_DATE,'bn'))!.stored,false);

    /* ── the words that leave the building ──────────────────────────────────────────────────────── */
    const say=(key:string,params?:Record<string,string|number>)=>params?.reason?`${key}:${params.reason}`:key;
    const base={date:SATURDAY_DATE,className:'C',shift:SHIFT,periods:[],language:'en' as const,digits:'en' as const};
    assert.ok(classDispatchText({...base,exam:true},say).includes('dispatch.examDay'),'the group message names an exam day');
    assert.ok(classDispatchText({...base,holiday:'Weekly day off'},say).includes('dispatch.holiday:Weekly day off')
      &&!classDispatchText({...base,holiday:'Weekly day off'},say).includes('dispatch.noPeriods'),
      'a day off says so instead of "no periods"');
    assert.ok(classDispatchText(base,say).includes('dispatch.noPeriods'),'an ordinary empty day is unchanged');
    assert.ok(classDispatchText({...base,exam:true,linkedExams:(await dailySheet(classId,SHIFT,SATURDAY_DATE,'bn'))!.linkedExams},(key,params)=>
      `${key}:${params?.subject||''}:${params?.syllabus||''}`).includes('linked.dispatchLine:Science:Revised chapter'),
      'the group announcement includes the published syllabus');

    /* ── the exam's own choices, written on the date ───────────────────────────────────────────── */
    assert.equal((await saveDailySheet({classId,shift:SHIFT,date:SATURDAY_DATE,status:'normal',holidayReason:'',
      notes:'',examSubjectBn:'বিজ্ঞান',examSubjectEn:'Science',examMode:'exam',periods:[],actor})).status,'ok');
    const examOnlySheet=(await dailySheet(classId,SHIFT,SATURDAY_DATE,'bn'))!;
    assert.deepEqual([examOnlySheet.examSubjectBn,examOnlySheet.examSubjectEn,examOnlySheet.examMode,
      examOnlySheet.periods.length],['বিজ্ঞান','Science','exam',0],
      'an exam-only date stores which exam runs, and no classes');
    assert.equal((await saveDailySheet({classId,shift:SHIFT,date:SATURDAY_DATE,status:'normal',holidayReason:'',
      notes:'',examSubjectBn:'বিজ্ঞান',examSubjectEn:'Science',examMode:'both',periods:[period(actor)],actor})).status,'ok');
    const examBothSheet=(await dailySheet(classId,SHIFT,SATURDAY_DATE,'bn'))!;
    assert.deepEqual([examBothSheet.examMode,examBothSheet.periods.length],['both',1],
      'the same date can run the exam and its classes together');
    assert.equal(examBothSheet.linkedExams.length,2,'manual exam/period choices do not overwrite published entries');
    assert.equal((await saveDailySheet({classId,shift:SHIFT,date:SATURDAY_DATE,status:'holiday',holidayReason:'Closed',
      notes:'',examSubjectBn:'',examSubjectEn:'',examMode:'both',periods:[],actor})).status,'ok');
    assert.deepEqual((await dailySheet(classId,SHIFT,SATURDAY_DATE,'bn'))!.linkedExams,[],
      'a cancelled day does not announce an exam');
    assert.deepEqual((await printNotice(SATURDAY_DATE,'bn'))!.classes.find(row=>row.classId===classId)!.linkedExams,[],
      'the notice respects the holiday too');
    assert.equal((await linkedExamsForMonth(classId,'morning','2027-01')).length,4,
      'closing a day never deletes its monthly published schedule');
    await second.deleteOne();
    assert.equal((await dailySheet(classId,SHIFT,'2027-01-09','bn'))!.linkedExams.length,1,
      'removing one published date does not remove another');

    /* ── re-saving the same type writes nothing, and a day from before the field reads as taught ── */
    const before=await history(SATURDAY);
    assert.equal((await type(SATURDAY,'exam')).status,'ok');
    assert.equal(await history(SATURDAY),before,'reselecting the same type does not rewrite history');
    assert.equal((await type(SATURDAY,'class')).status,'ok');
    assert.equal((await dailySheet(classId,SHIFT,'2027-01-02','bn'))!.dayType,'class','the type can be changed again');
    assert.equal((await type(SATURDAY,'exam')).status,'ok','the exam day can be restored');
    await MasterRoutine.collection.updateOne({classGroup:group._id,shift:SHIFT,weekday:FRIDAY},{$unset:{dayType:1}});
    assert.equal((await day(FRIDAY)).dayType,'class','a day written before the field existed is a teaching day');
    assert.equal((await centreSlots(FRIDAY)).length,1,'and it still counts in the clash check');

    /* ── refusals ───────────────────────────────────────────────────────────────────────────────── */
    assert.equal((await setMasterDayType({classId,shift:SHIFT,weekday:FRIDAY,dayType:'bogus' as never,actor})).status,'invalid');
    assert.equal((await type(9,'off')).status,'invalid');
    assert.equal((await setMasterDayType({classId:'nope',shift:SHIFT,weekday:FRIDAY,dayType:'off',actor})).status,'invalid');
    assert.equal((await setMasterDayType({classId,shift:'  ',weekday:FRIDAY,dayType:'off',actor})).status,'invalid');
    assert.equal((await day(FRIDAY)).dayType,'class','a refused write changes nothing');

    /* ── a class nobody gave a shift still has a week (owner, 2026-12-28: "weekly off does nothing") ── */
    const plain=await CenterClassGroup.create({name:{bn:'চতুর্থ শ্রেণি',en:'Class Four'},academicYear:YEAR,shifts:[],active:true,monthlyFee:900});
    const plainId=String(plain._id),plainShift=(await shiftsForClass((await routineClass(plainId,'bn'))!,await classShiftWords()))[0]||'';
    const posted=masterDayTypeSchema.safeParse({classId:plainId,shift:plainShift,weekday:'5',dayType:'off'});
    assert.ok(posted.success,'the board of a class without a shift posts something the server accepts');
    assert.equal((await setMasterDayType({...posted.data,actor})).status,'ok');
    assert.equal((await masterWeek(plainId,plainShift,'bn'))[FRIDAY].dayType,'off');

    /* ── the routine maker, on that same class ─────────────────────────────────────────────────── */
    const busyTeacher=String((await User.create({name:'Busy',passwordHash:'x',role:'teacher',email:`busy-${Date.now()}@example.test`}))._id);
    assert.equal((await saveMasterPeriod({classId,shift:SHIFT,weekday:1,draft:period(busyTeacher),force:true,actor})).status,'ok');
    const plan:ClassPlan={on:true,split:false,perDay:2,minutes:50,tracks:[{shift:plainShift,group:'',on:true,start:'09:00',room:'1201',exam:-1,off:[FRIDAY]}],joint:[],
      subjects:[{group:'',bn:'গণিত',en:'Maths',perWeek:6,sat:0,fri:0,teachers:{[plainShift]:busyTeacher}},{group:'',bn:'বাংলা',en:'Bangla',perWeek:6,sat:0,fri:0,teachers:{}}]};
    const ask={plans:[{id:plainId,plan}],away:[],make:[plainId],seed:0};
    const made=await makeCentre(ask),lessons=made.lessons.map(({classId:_,...lesson})=>lesson);
    assert.equal(lessons.length,12,'six open days of two periods, and never the day off');
    assert.ok(lessons.every(row=>row.weekday!==FRIDAY));
    assert.equal(lessons.find(row=>row.weekday===1&&row.start==='09:00')!.subjectBn,'বাংলা','the teacher is with another class then');
    const save=(rows=lessons)=>saveCentreClass({classId:plainId,pending:[],lessons:rows,actor});
    assert.equal((await save(lessons.map(row=>({...row,teacher:busyTeacher})))).status,'clash','a double booking is refused on save too');
    assert.equal((await save(lessons.map(row=>({...row,shifts:['রাত']})))).status,'invalid','nothing is written for a shift the plan does not have');
    assert.equal((await save(lessons.map(row=>({...row,teacher:actor})))).status,'invalid','only a teacher account can teach');
    assert.deepEqual(await save(),{status:'ok',periods:12});
    assert.equal((await masterWeek(plainId,plainShift,'bn')).flatMap(entry=>entry.periods).length,12);
    assert.equal((await TeachingAssignment.findOne({classGroup:plainId,teacher:busyTeacher}).lean<{periodsPerWeek:number}|null>())?.periodsPerWeek,6);
    assert.equal((await save()).status,'ok');
    const remade=await masterWeek(plainId,plainShift,'bn');
    assert.deepEqual([remade[0].periods.length,remade[0].binned],[2,2],'the replaced periods are in the bin of their day');
    assert.equal(remade[0].periods[0].room,'1201','the class keeps its own room');
    assert.equal(remade[FRIDAY].dayType,'off');
    assert.equal(await TeachingAssignment.countDocuments({classGroup:plainId}),1,'saving again does not repeat who teaches what');
    assert.equal((await centreBoard('bn')).classes.find(item=>item.id===plainId)!.plan.tracks[0].room,'1201','and the plan is remembered');

    /* ── a class that closed for good holds nobody: not its teacher, not the notice ─────────────────── */
    assert.ok((await centreSlots(1)).some(slot=>slot.classId===plainId)&&(await teacherSchedule(busyTeacher,'en'))!.week.some(entry=>entry.rows.some(row=>row.classId===plainId)));
    await CenterClassGroup.updateOne({_id:plainId},{$set:{active:false}});
    assert.ok(!(await centreSlots(1)).some(slot=>slot.classId===plainId)&&!(await centreWeek()).some(slot=>slot.classId===plainId));
    assert.ok(!(await teacherSchedule(busyTeacher,'en'))!.week.some(entry=>entry.rows.some(row=>row.classId===plainId)));
    assert.ok(!(await printNotice('2027-01-04','en'))!.classes.some(row=>row.classId===plainId));
    await CenterClassGroup.updateOne({_id:plainId},{$set:{active:true}});

    /* ── one day off for every class ───────────────────────────────────────────────────────────── */
    await reopenDays({ids:[String((await MasterRoutine.findOne({classGroup:plainId,weekday:FRIDAY}).select('_id'))!._id)],actor});
    const all=await closeWeekday({weekday:FRIDAY,actor});
    assert.equal((await masterWeek(plainId,plainShift,'bn'))[FRIDAY].dayType,'off');
    assert.ok(all.kept.includes(classId)&&(await day(FRIDAY)).dayType==='class','a class with periods that day is left alone and named');
    await reopenDays({ids:all.closed,actor});
    assert.equal((await masterWeek(plainId,plainShift,'bn'))[FRIDAY].dayType,'class','undo opens exactly those days again');

    /* ── the class gets a shift: its week goes along ───────────────────────────────────────────── */
    await MasterRoutine.create({classGroup:plainId,shift:SHIFT,weekday:0,createdBy:actor});
    const session=await mongoose.startSession();
    await session.withTransaction(()=>weekGetsShift(plainId,SHIFT,session));await session.endSession();
    const moved=await masterWeek(plainId,SHIFT,'bn');
    assert.deepEqual([moved[1].periods.length,moved[0].periods.length],[2,0],'a weekday the shift already has is not doubled');
    assert.equal((await masterWeek(plainId,plainShift,'bn'))[0].periods.length,2,'and the whole-class one stays readable');

    console.log('Routine day type: written on empty and full days, reversible, periods kept, off days hold nobody, '
      +'a date\'s own sheet still wins, notice and message say the right thing, old days read as taught, bad input refused.');
  }finally{
    await mongoose.disconnect();
    await mongo.stop();
  }
}

run().catch(error=>{console.error(error);process.exit(1)});
