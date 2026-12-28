/** Shifts of one class, on a disposable database: add, move students, take away. Run: npm run test:s2:shifts */
import assert from 'node:assert/strict';
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import mongoose,{type ClientSession} from 'mongoose';
import {preflight} from './helpers/env-preflight';
import {CenterClassGroup,CenterExam,CenterStudent} from '../src/models/CenterRecords';
import {MasterRoutine} from '../src/models/Routine';
import {dropShift,putInShift,runShifts} from '../src/lib/classes/class-shifts';
import {rosterFilter} from '../src/lib/exams/exam-roster';
import {WHOLE_CLASS} from '../src/lib/classes/class-shared';

async function run(){
  await preflight({mongo:true,test:'tests/class-shifts-db.integration.ts'});
  const mongo=await MongoMemoryReplSet.create({replSet:{count:1}});
  await mongoose.connect(mongo.getUri(),{dbName:'class_shifts_test'});
  const inside=async<T>(work:(session:ClientSession)=>Promise<T>):Promise<T>=>{const session=await mongoose.startSession();let out!:T;
    try{await session.withTransaction(async()=>{out=await work(session)})}finally{await session.endSession()}return out};
  try{
    await Promise.all([CenterClassGroup,CenterStudent,MasterRoutine,CenterExam].map(model=>model.createCollection()));
    const by=new mongoose.Types.ObjectId();
    const group=await CenterClassGroup.create({name:{bn:'চতুর্থ শ্রেণি',en:'Class 4'},level:'Class 4',academicYear:2150,active:true,monthlyFee:800});
    const pupil=(n:number)=>CenterStudent.create({studentId:`SH-${n}`,name:{bn:`SH ${n}`},classGroup:group._id,startMonth:{year:2150,month:1},guardianPhone:'01700000000',feeHistory:[{effectiveFrom:{year:2150,month:1},amount:800}],status:'active'});
    const [a,b]=[await pupil(1),await pupil(2)];
    await MasterRoutine.create({classGroup:group._id,classLabel:{bn:'চতুর্থ শ্রেণি'},shift:WHOLE_CLASS,weekday:1,periods:[]});
    const shifts=async()=>(await CenterClassGroup.findById(group._id).lean<{shifts:string[]}>())!.shifts;
    const own=async()=>(await CenterStudent.find({classGroup:group._id}).sort('studentId').lean<{examShift?:string}[]>()).map(row=>row.examShift||'');

    // The first shift takes over the whole-class week; the second writes the students into the first.
    await inside(session=>runShifts(group._id,['morning'],session));
    assert.deepEqual([await shifts(),(await MasterRoutine.findOne({classGroup:group._id}).lean<{shift:string}>())!.shift===WHOLE_CLASS],[['morning'],false]);
    await inside(session=>runShifts(group._id,['night'],session));
    assert.deepEqual([await shifts(),await own()],[['morning','night'],['morning','morning']]);

    // Moving a student leaves an exam already held with the student in it.
    const exam=await CenterExam.create({name:{bn:'SH'},type:'monthly',date:'2150-02-12',classGroups:[group._id],examShift:'morning',subjects:[{name:{bn:'গণিত'},fullMarks:100,passMarks:33}],status:'draft',createdBy:by});
    assert.equal(await inside(session=>putInShift(group._id,'night',[String(b._id)],'2150-02-20',session)),1);
    assert.equal(await inside(session=>putInShift(group._id,'night',[String(b._id)],'2150-02-20',session)),0,'a second press changes nothing');
    assert.deepEqual(await own(),['morning','night']);
    const sitting=await CenterStudent.find(rosterFilter((await CenterExam.findById(exam._id).lean())! as never,[group._id])).distinct('_id');
    assert.ok(sitting.map(String).includes(String(b._id)),'the exam of the 12th still has the student who moved on the 20th');

    // A shift with students or a routine is refused; an empty one goes; the last one stays.
    assert.equal(await inside(session=>dropShift(group._id,'night',session)),'students');
    await inside(session=>putInShift(group._id,'morning',[String(b._id)],'2150-02-20',session));
    assert.equal(await inside(session=>dropShift(group._id,'night',session)),'ok');
    assert.equal(await inside(session=>dropShift(group._id,'morning',session)),'last');
    assert.deepEqual([await shifts(),await own()],[['morning'],['morning','morning']]);
    assert.equal(await inside(session=>dropShift(new mongoose.Types.ObjectId(),'morning',session)),'missing');
    assert.ok(a);
    console.log('Class shifts: first shift keeps the week, second splits the class, moved students keep their exam, nothing with people in it is taken away.');
  }finally{await mongoose.disconnect();await mongo.stop()}
}
run().catch(error=>{console.error(error);process.exit(1)});
