/** The warnings above the exam sheet, on a real database: exams keep a shift as "morning", the class routine as its Bangla word. */
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import {CenterClassGroup} from '../src/models/CenterRecords';
import {DailyRoutine,MasterRoutine} from '../src/models/Routine';
import {SAVED_SHIFT_WORDS,WHOLE_CLASS} from '../src/lib/classes/class-shared';
import {examClashesFor} from '../src/lib/exam-routine/clash-data';

async function run():Promise<void>{
  const mongo=await MongoMemoryReplSet.create({replSet:{count:1}});
  try{
    await mongoose.connect(mongo.getUri());
    const [MORNING,NOON]=SAVED_SHIFT_WORDS,own='Batch A';
    const [two,whole]=await CenterClassGroup.create([
      {name:{bn:'ষষ্ঠ শ্রেণি',en:'Class 6'},level:'6',academicYear:2027,shifts:['morning','day'],shift:MORNING,active:true},
      {name:{bn:'সপ্তম শ্রেণি',en:'Class 7'},level:'7',academicYear:2027,shifts:[],shift:'',active:true}]);
    const id=String(two._id),all=String(whole._id);
    // 2 February 2027 is a Tuesday (2), 3 February a Wednesday (3).
    await MasterRoutine.create([{classGroup:id,shift:MORNING,weekday:2,dayType:'off',periods:[]},{classGroup:id,shift:NOON,weekday:3,dayType:'off',periods:[]},
      {classGroup:id,shift:own,weekday:2,dayType:'off',periods:[]},{classGroup:all,shift:WHOLE_CLASS,weekday:2,dayType:'off',periods:[]}]);
    await DailyRoutine.create({classGroup:id,shift:MORNING,date:'2027-02-11',status:'holiday',holidayReason:'Sports day',periods:[]});
    const exams=['2027-02-02','2027-02-03','2027-02-11'].map(date=>({date,subject:'Math'}));
    const said=async(classId:string,shift:string)=>(await examClashesFor(classId,shift,'2027-02',exams)).map(clash=>`${clash.date.slice(8)} ${clash.kind}`);
    assert.deepEqual(await said(id,'morning'),['02 offDay','11 holiday'],'the morning has its own day off and its own holiday');
    assert.deepEqual(await said(id,'day'),['03 offDay'],'and the other shift does not get them');
    assert.deepEqual(await said(id,own),['02 offDay'],'a shift with a name of its own is found as before');
    assert.deepEqual(await said(all,WHOLE_CLASS),['02 offDay'],'and so is a class without shifts');
    console.log('Exam warnings on a database: each shift finds its own days off and holidays in the class routine.');
  }finally{await mongoose.disconnect();await mongo.stop()}
}
run().catch(error=>{console.error(error);process.exit(1)});
