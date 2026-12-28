/** The whole centre's routine on a real database: departments, joint Saturdays, hours a teacher cannot come, the new year. */
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import {CenterClassGroup,CenterStudent} from '../src/models/CenterRecords';
import {MasterRoutine} from '../src/models/Routine';
import {User} from '../src/models/User';
import {SAVED_SHIFT_WORDS} from '../src/lib/classes/class-shared';
import {centreBoard,makeCentre,routineSheets,saveCentreClass} from '../src/lib/routine/centre-week';
import {centreWeek,masterWeek,scheduleDates,teacherSchedule} from '../src/lib/routine/read';
import {scanSlots} from '../src/lib/routine/conflicts';
import {weekdayOf} from '../src/lib/routine/time';
import {dhakaCalendar} from '../src/lib/center/month-status';

const [MORNING,DAY]=SAVED_SHIFT_WORDS;
async function run():Promise<void>{
  const mongo=await MongoMemoryReplSet.create({replSet:{count:1}});
  try{
    await mongoose.connect(mongo.getUri());
    const year=dhakaCalendar(new Date()).year,actor=String(new mongoose.Types.ObjectId());
    const teacher=async(name:string)=>String((await User.create({name,passwordHash:'x',role:'teacher',email:`${name}@example.test`}))._id);
    const people=await Promise.all(['t0','t1','t2','t3','t4','t5'].map(teacher));
    const [eight,nine]=await CenterClassGroup.create([
      {name:{bn:'অষ্টম শ্রেণি',en:'Class 8'},level:'8',academicYear:year,shifts:['morning','day'],shift:MORNING,active:true,room:'1201'},
      {name:{bn:'নবম শ্রেণি',en:'Class 9'},level:'9',academicYear:year,shifts:['morning'],shift:MORNING,active:true}]);
    await CenterStudent.collection.insertMany([{studentId:'T-1',classGroup:nine._id,status:'active',group:'science',examShift:'morning'},{studentId:'T-2',classGroup:nine._id,status:'active',group:'commerce',examShift:'morning'}] as never[]);

    /* ── what the screen opens with ── */
    const board=await centreBoard('en'),of=(id:unknown)=>board.classes.find(item=>item.id===String(id))!;
    assert.deepEqual(of(eight._id).plan.tracks.map(track=>[track.shift,track.start,track.exam,track.room]),[[MORNING,'09:20',1,'1201'],[DAY,'12:00',2,'1201']]);
    assert.deepEqual(of(nine._id).plan.tracks.filter(track=>track.on).map(track=>track.group),['science','commerce'],'nobody is in Arts, so it stays off');

    /* ── make and save the two classes ── */
    const plans=board.classes.map(item=>({id:item.id,plan:{...item.plan,subjects:item.plan.subjects.map((row,index)=>({...row,teachers:Object.fromEntries([MORNING,DAY,'joint'].map(shift=>[shift,people[index%6]]))}))}}));
    const make=plans.map(row=>row.id),away=[{teacher:people[0],weekday:6,start:'00:00',end:'23:59'}];
    const week=await makeCentre({plans,away,make,seed:0});
    assert.equal(await MasterRoutine.countDocuments(),0,'a proposal writes no routine');
    assert.ok(week.lessons.every(lesson=>lesson.teacher!==people[0]||lesson.weekday!==6));
    for(const [at,id] of make.entries()){
      const answer=await saveCentreClass({classId:id,pending:make.slice(at+1),lessons:week.lessons.filter(row=>row.classId===id).map(({classId:_,...row})=>row),actor});
      assert.equal(answer.status,'ok');
    }
    assert.deepEqual(scanSlots((await centreWeek()).map(slot=>({...slot,room:''}))),[],'every shift has the Saturday class and it is still one sitting');
    const morning=await masterWeek(String(eight._id),MORNING,'bn'),day=await masterWeek(String(eight._id),DAY,'bn');
    assert.deepEqual(morning[6].periods.map(row=>[row.start,row.subjectBn,row.teacherId]),day[6].periods.map(row=>[row.start,row.subjectBn,row.teacherId]));
    assert.deepEqual([morning[1].dayType,morning[2].dayType,morning[6].dayType],['exam','off','class']);
    const groups=new Set((await masterWeek(String(nine._id),MORNING,'bn')).flatMap(row=>row.periods.map(period=>period.group)));
    assert.deepEqual([...groups].sort(),['commerce','science']);

    /* ── a teacher sees a joint class once, with every shift ── */
    const together=week.lessons.find(lesson=>lesson.shifts.length===2&&lesson.teacher)!;
    const schedule=(await teacherSchedule(together.teacher,'bn'))!,date=scheduleDates().find(one=>weekdayOf(one)===together.weekday)!;
    const rows=schedule.week.find(entry=>entry.date===date)!.rows.filter(row=>row.start===together.start);
    assert.equal(rows.length,1);assert.deepEqual([...rows[0].shifts].sort(),[MORNING,DAY].sort());

    /* ── paper: one sheet for each shift, and for each department ── */
    const sheets=await routineSheets('bn');
    assert.deepEqual(sheets.map(sheet=>sheet.group).sort(),['','','commerce','science']);
    assert.ok(sheets.every(sheet=>sheet.columns===3));

    /* ── remembered for the next time, also the hours ── */
    const again=await centreBoard('bn');
    assert.deepEqual(again.away,away.map(row=>({teacher:row.teacher,weekday:6,start:'00:00',end:'23:59'})));
    assert.ok(again.classes.every(item=>item.written>0&&item.plan.subjects.every(row=>Object.values(row.teachers).every(Boolean))));
    await makeCentre({plans,away:[],make,seed:1});
    assert.equal(await User.countDocuments({'offTimes.0':{$exists:true}}),0,'an hour that was removed is gone');
    await User.updateOne({_id:people[1]},{active:false});
    assert.ok((await centreBoard('bn')).classes.every(item=>item.plan.subjects.every(row=>!Object.values(row.teachers).includes(people[1]))),'a closed account teaches nobody');
    console.log('Centre routine on a database: plans, departments, joint days, teacher hours, clash-free saves and paper sheets.');
  }finally{await mongoose.disconnect();await mongo.stop()}
}
run().catch(error=>{console.error(error);process.exit(1)});
