/**
 * 1 January against a disposable database: the whole move, twice, with money, routine and an open exam.
 * Synthetic records in the years 2149-2151. Run: npm run test:new-year:db
 */
import assert from 'node:assert/strict';
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import mongoose from 'mongoose';
import {preflight} from './helpers/env-preflight';
import {User} from '../src/models/User';
import {CenterActivityLog,CenterClassGroup,CenterExam,CenterPayment,CenterSettings,CenterStudent} from '../src/models/CenterRecords';
import {CenterSessionMove} from '../src/models/CenterSessionMove';
import {MasterRoutine,TeachingAssignment} from '../src/models/Routine';
import {runNewYear,settleNewYearFees} from '../src/lib/classes/new-year';
import {classNeeds,saveMissingFees} from '../src/lib/classes/class-needs';
import {classChoices} from '../src/lib/classes/class-choices';
import {rosterFilter} from '../src/lib/exams/exam-roster';
import {runShifts} from '../src/lib/classes/class-shifts';

const Y=2150,december=new Date(`${Y-1}-12-20T06:00:00Z`),january=new Date(`${Y-1}-12-31T19:00:00Z`); // 01:00 on 1 January in Dhaka
type Klass={_id:mongoose.Types.ObjectId;name:{bn:string;en:string};level:string;academicYear:number;active:boolean;monthlyFee:number;room:string;shifts:string[];teachers:unknown[]};
type Pupil={classGroup:unknown;examShift:string;status:string;feeHistory:{effectiveFrom:{year:number;month:number};amount:number}[];classHistory:{classGroup:unknown;effectiveFrom:{year:number;month:number}}[]};

async function run(){
  await preflight({mongo:true,test:'tests/new-year-db.integration.ts'});
  const mongo=await MongoMemoryReplSet.create({replSet:{count:1}});
  await mongoose.connect(mongo.getUri(),{dbName:'new_year_test'});
  try{
    const actor=await User.create({name:'NY owner',passwordHash:'x',role:'superadmin',email:'ny@example.test'});
    const teacher=await User.create({name:'NY teacher',passwordHash:'x',role:'teacher',email:'nyt@example.test'});
    const old=(level:string,bn:string,extra:object={})=>CenterClassGroup.create({name:{bn,en:level},level,academicYear:Y-1,active:true,shift:'সকাল',shifts:['morning'],...extra});
    const six=await old('Class 6','ষষ্ঠ শ্রেণি',{monthlyFee:900});
    const seven=await old('Class 7','সপ্তম শ্রেণি',{monthlyFee:1000,room:'৩০২',teachers:[teacher._id]});
    const eight=await old('Class 8','অষ্টম শ্রেণি',{monthlyFee:1100});
    const ten=await old('Class 10','দশম শ্রেণি',{monthlyFee:1500});
    const finished=await old(`SSC ${Y-1}`,`এসএসসি ${String(Y-1).replace(/\d/g,d=>'০১২৩৪৫৬৭৮৯'[Number(d)])}`,{name:{bn:`এসএসসি ${String(Y-1).replace(/\d/g,d=>'০১২৩৪৫৬৭৮৯'[Number(d)])}`,en:`SSC ${Y-1}`},monthlyFee:1500});
    const spoken=await old('','স্পোকেন',{level:'',name:{bn:'স্পোকেন',en:'Spoken'},monthlyFee:500});
    let n=0;
    const pupil=(classGroup:unknown,amount:number,extra:object={})=>CenterStudent.create({studentId:`NY-${++n}`,name:{bn:`NY ${n}`},classGroup,startMonth:{year:Y-1,month:1},
      guardianPhone:'01700000000',feeHistory:[{effectiveFrom:{year:Y-1,month:1},amount}],status:'active',...extra});
    const normal=await pupil(seven._id,1000),special=await pupil(seven._id,600),held=await pupil(seven._id,1000,{status:'on_hold',holds:[{start:{year:Y-1,month:12},reason:'x',recordedBy:actor._id}]});
    const paid=await pupil(seven._id,1000),gone=await pupil(seven._id,1000,{status:'removed',removal:{leaveDate:`${Y-1}-06`,reason:'x',removedAt:new Date(),purgeAt:new Date(Date.now()+9e9)}});
    const joiner=await pupil(seven._id,1000,{startMonth:{year:Y,month:1},feeHistory:[{effectiveFrom:{year:Y,month:1},amount:1000}]});
    const tenth=await pupil(ten._id,1500),candidate=await pupil(finished._id,1500),extra=await pupil(spoken._id,500);
    await CenterPayment.create({student:paid._id,classGroupAtPayment:seven._id,type:'monthly',academicYear:Y,month:1,amount:1000,receiptNo:'NY-1',receiptKey:'ny-1',groupId:'ny',paidOn:`${Y-1}-12-28`,receivedBy:actor._id,status:'valid'});
    await MasterRoutine.create({classGroup:seven._id,classLabel:{bn:'সপ্তম শ্রেণি',en:'Class 7'},shift:'সকাল',weekday:1,periods:[]});
    await TeachingAssignment.create({teacher:teacher._id,classGroup:seven._id,classLabel:{bn:'সপ্তম শ্রেণি'},subject:{bn:'গণিত'},periodsPerWeek:3});
    const exam=await CenterExam.create({name:{bn:'NY ডিসেম্বর'},type:'monthly',date:`${Y-1}-12-22`,classGroups:[seven._id],subjects:[{name:{bn:'গণিত'},fullMarks:100,passMarks:33}],status:'draft',createdBy:actor._id});

    // ---- December: next year's classes are ready, nobody moves, the site asks for the fees
    assert.deepEqual(await runNewYear(december,String(actor._id)).then(row=>row.moved),0,'nobody moves before 1 January');
    const at=async(level:string)=>(await CenterClassGroup.findOne({academicYear:Y,level}).lean<Klass|null>())!;
    assert.equal((await CenterClassGroup.findById(finished._id).lean<Klass>())!.name.en,'SSC Model Test','a batch the site named "SSC 2149" is called by its fixed name');
    const asked=await classNeeds(december);
    assert.deepEqual([asked.fees.year,asked.fees.rows.map(row=>[row.name.en,row.students,row.last])],[Y,[['Class 8',5,1100],['SSC Model Test',1,1500]]]);
    assert.deepEqual((await classChoices('',{},{now:december})).filter(row=>row.academicYear===Y),[],'a class of next year without students is in no dropdown');
    assert.equal(await saveMissingFees([{id:String((await at(`SSC ${Y}`))._id),fee:1700},{id:String(seven._id),fee:1}],String(actor._id),december),1,'a class that has a fee is not touched');
    assert.equal((await CenterClassGroup.findById(seven._id).lean<Klass>())!.monthlyFee,1000);

    // ---- 1 January
    const report=await runNewYear(january);
    assert.deepEqual([report.moved,report.priced],[6,0]);
    const newSeven=await at('Class 7'),newEight=await at('Class 8'),ssc=await at(`SSC ${Y}`);
    const read=async(row:{_id:unknown})=>(await CenterStudent.findById(row._id).lean<Pupil|null>())!;
    const where=async(row:{_id:unknown})=>String((await read(row)).classGroup);
    for(const row of [normal,special,held,paid])assert.equal(await where(row),String(newEight._id),'Class 7 is now Class 8');
    assert.equal((await read(held)).status,'on_hold','a paused student moves and stays paused');
    assert.equal(await where(joiner),String(newSeven._id),'who starts in January stays in Class 7');
    assert.equal(await where(gone),String(seven._id),'a student who left is not moved');
    assert.equal(await where(tenth),String(ssc._id));
    assert.deepEqual((await read(tenth)).feeHistory.map(row=>[row.effectiveFrom.year,row.effectiveFrom.month,row.amount]),[[Y-1,1,1500],[Y,1,1700]],'the new class\'s fee from January');
    assert.equal(await where(candidate),String(finished._id),'nobody is removed from a finished batch');
    assert.equal(await where(extra),String(spoken._id),'a class the center made itself is left alone');
    assert.equal((await read(normal)).feeHistory.length,1,'no fee yet in Class 8: the old fee goes on');
    assert.deepEqual((await read(normal)).classHistory.map(row=>[String(row.classGroup),row.effectiveFrom.month]),[[String(seven._id),1],[String(newEight._id),1]]);
    assert.equal((await read(normal)).examShift,'morning','the only shift of the old class is remembered');
    assert.deepEqual([newSeven.room,newSeven.teachers.map(String)],['৩০২',[String(teacher._id)]],'Class 7 keeps its room and teachers');
    assert.equal(await MasterRoutine.countDocuments({classGroup:newSeven._id}),1);assert.equal(await MasterRoutine.countDocuments({classGroup:seven._id}),0);
    assert.equal(await TeachingAssignment.countDocuments({classGroup:newSeven._id}),1);
    const state=async(id:unknown)=>(await CenterClassGroup.findById(id).lean<Klass>())!.active;
    assert.deepEqual([await state(seven._id),await state(six._id),await state(eight._id),await state(finished._id),await state(spoken._id)],[false,false,false,true,true],'the emptied and the empty classes of last year close');

    // ---- the December exam still has its students
    const saved=(await CenterExam.findById(exam._id).lean<{movedStudents:{student:unknown;classGroup:unknown}[];classGroups:unknown[];examShift?:string}>())!;
    const roster=await CenterStudent.find({...rosterFilter(saved as never,saved.classGroups),status:{$ne:'removed'}}).lean();
    assert.equal(roster.length,5,'its marks can still be entered');

    // ---- again: nothing twice
    assert.deepEqual(await runNewYear(january),{added:0,moved:0,priced:0});
    assert.equal(await CenterSessionMove.countDocuments({}),3);
    assert.deepEqual([(await classNeeds(january)).fees.rows.map(row=>row.name.en).sort(),(await classNeeds(january)).finished.length],[['Class 7','Class 8'],1]);

    // ---- the fee arrives later
    const feb=new Date(`${Y}-02-10T06:00:00Z`);
    await CenterClassGroup.updateOne({_id:newEight._id},{$set:{monthlyFee:1200}});
    assert.equal(await settleNewYearFees(january),3);
    assert.deepEqual((await read(normal)).feeHistory.map(row=>row.amount),[1000,1200]);
    assert.deepEqual((await read(special)).feeHistory.map(row=>row.amount),[600],'a special price is kept');
    assert.deepEqual((await read(paid)).feeHistory.map(row=>[row.effectiveFrom.month,row.amount]),[[1,1000],[2,1200]],'January was paid: the new fee starts in February');
    assert.equal(await settleNewYearFees(feb),0,'only once');
    assert.equal(await CenterActivityLog.countDocuments({action:'class.fee.newyear'}),1);

    // ---- a new student chooses a shift the class did not run
    const session=await mongoose.startSession();await session.withTransaction(()=>runShifts(newEight._id,['evening'],session));await session.endSession();
    assert.deepEqual((await at('Class 8')).shifts,['morning','evening']);

    // ---- an undone class is not moved again
    const move=await CenterSessionMove.findOne({source:ten._id});
    await CenterStudent.updateOne({_id:tenth._id},{$set:{classGroup:ten._id}});await CenterClassGroup.updateOne({_id:ten._id},{$set:{active:true}});
    move.status='undone';await move.save();
    assert.equal((await runNewYear(january)).moved,0,'undo is respected');
    assert.equal(await state(ten._id),true);assert.equal((await classNeeds(january)).behind.count,1,'and the office is told that students are left behind');
    assert.equal(await CenterStudent.countDocuments({}),n,'nobody disappeared');
    assert.ok((await CenterSettings.findOne({key:'main'}).lean<{classYearsCarried:number[]}>())!.classYearsCarried.includes(Y));
    console.log('new-year-db: ok');
  }finally{await mongoose.disconnect();await mongo.stop()}
}
run().then(()=>process.exit(0),error=>{console.error(error);process.exit(1)});
