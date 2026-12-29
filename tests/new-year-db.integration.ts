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
import {classTwins,newYearArrivals,runNewYear,settleNewYearFees} from '../src/lib/classes/new-year';
import {newYearAsk,saveNewYearAnswers} from '../src/lib/classes/new-year-choices';
import {classNeeds,saveMissingFees} from '../src/lib/classes/class-needs';
import {classChoices} from '../src/lib/classes/class-choices';
import {rosterFilter} from '../src/lib/exams/exam-roster';
import {runShifts} from '../src/lib/classes/class-shifts';
import {familyWhatsappGroups,whatsappBoard} from '../src/lib/classes/class-whatsapp';
import {openClassAt} from '../src/lib/classes/class-setup-db';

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
    await CenterClassGroup.updateOne({_id:seven._id},{$set:{routinePlan:{on:true,perDay:4}}});
    await TeachingAssignment.create({teacher:teacher._id,classGroup:seven._id,classLabel:{bn:'সপ্তম শ্রেণি'},subject:{bn:'গণিত'},periodsPerWeek:3});
    const exam=await CenterExam.create({name:{bn:'NY ডিসেম্বর'},type:'monthly',date:`${Y-1}-12-22`,classGroups:[seven._id],subjects:[{name:{bn:'গণিত'},fullMarks:100,passMarks:33}],status:'draft',createdBy:actor._id});

    // ---- one class saved twice becomes one class; sections the center made itself stay
    const four=await old('Class 4','চতুর্থ শ্রেণি',{monthlyFee:800,order:4});
    const fourNoon=await old('Class 4','চতুর্থ শ্রেণি',{monthlyFee:800,order:5,shift:'দুপুর',shifts:['day'],teachers:[teacher._id],room:'১০১'});
    const nine=await old('','নবম শ্রেণি',{level:'',name:{bn:'নবম শ্রেণি',en:'Class 10'},monthlyFee:1300});
    const section=await old('Class 3','তৃতীয় ক',{name:{bn:'তৃতীয় ক',en:'Class 3 A'}}),sectionB=await old('Class 3','তৃতীয় খ',{name:{bn:'তৃতীয় খ',en:'Class 3 B'}});
    const five=await old('Class 5','পঞ্চম শ্রেণি',{monthlyFee:850,order:5}),fiveNoon=await old('Class 5','পঞ্চম শ্রেণি',{monthlyFee:950,order:6,shift:'দুপুর',shifts:['day']});
    const batchTen=await old(`SSC ${Y}`,`এসএসসি ${String(Y).replace(/\d/g,d=>'০১২৩৪৫৬৭৮৯'[Number(d)])}`,{name:{bn:`এসএসসি ${String(Y).replace(/\d/g,d=>'০১২৩৪৫৬৭৮৯'[Number(d)])}`,en:`SSC ${Y}`},monthlyFee:1500,shift:'দুপুর',shifts:['day']});
    const fourA=await pupil(four._id,800),fourA2=await pupil(four._id,800),fourB=await pupil(fourNoon._id,650,{examShift:''}),fourGone=await pupil(fourNoon._id,800,{status:'removed',removal:{leaveDate:`${Y-1}-06`,reason:'x',removedAt:new Date(),purgeAt:new Date(Date.now()+9e9)}});
    const fiveA=await pupil(five._id,850),fiveB=await pupil(fiveNoon._id,950);
    await MasterRoutine.create({classGroup:fourNoon._id,classLabel:{bn:'চতুর্থ শ্রেণি'},shift:'দুপুর',weekday:2,periods:[]});
    await CenterPayment.create({student:fourB._id,classGroupAtPayment:fourNoon._id,type:'monthly',academicYear:Y-1,month:12,amount:650,receiptNo:'NY-4',receiptKey:'ny-4',groupId:'ny4',paidOn:`${Y-1}-12-03`,receivedBy:actor._id,status:'valid'});
    // Class 1-3 were once added by themselves; the center teaches Class 4-12 (owner, 2026-12-28).
    const one=await old('Class 1','প্রথম শ্রেণি'),two=await old('Class 2','দ্বিতীয় শ্রেণি',{monthlyFee:500}),oneNext=await old('Class 1','প্রথম শ্রেণি',{academicYear:Y}),threeNext=await old('Class 3','তৃতীয় শ্রেণি',{academicYear:Y});
    const small=await pupil(two._id,500);
    const test4=await CenterExam.create({name:{bn:'NY চতুর্থ'},type:'monthly',date:`${Y-1}-12-23`,classGroups:[fourNoon._id],subjects:[{name:{bn:'গণিত'},fullMarks:100,passMarks:33}],status:'draft',createdBy:actor._id});
    // The same shift, weekday and time in both halves, and a name that says the shift (owner, 2026-12-28: every class is there once, with shifts in it).
    const maths={subject:{bn:'গণিত'},teacher:teacher._id,order:1},english={subject:{bn:'ইংরেজি'},order:2};
    await CenterClassGroup.updateOne({_id:five._id},{$set:{shifts:['morning','day']}});
    await MasterRoutine.create({classGroup:five._id,classLabel:{bn:'পঞ্চম শ্রেণি'},shift:'দুপুর',weekday:3,periods:[{...maths,start:'14:00',end:'14:50'}]});
    await MasterRoutine.create({classGroup:fiveNoon._id,classLabel:{bn:'পঞ্চম শ্রেণি'},shift:'দুপুর',weekday:3,periods:[{...english,start:'14:30',end:'15:20'},{...english,start:'16:00',end:'16:50'}]});
    const twelve=await old('Class 12','দ্বাদশ শ্রেণি',{shift:'',shifts:[],monthlyFee:0}),twelveNoon=await old('Class 12','দ্বাদশ শ্রেণি',{shift:'দুপুর',shifts:['day'],monthlyFee:2000});
    const twelfths=[await pupil(twelve._id,2000),await pupil(twelve._id,2000),await pupil(twelveNoon._id,2000)];
    const sixNight=await old('Class 6','ষষ্ঠ শ্রেণি (রাত)',{name:{bn:'ষষ্ঠ শ্রেণি (রাত)',en:'Class 6 (Night)'},shift:'',shifts:[],monthlyFee:900});
    const sixPupil=await pupil(sixNight._id,900),sixDay=[await pupil(six._id,900),await pupil(six._id,900)];
    const pairs=(await classTwins(december)).map(row=>[row.main.name.en,row.twin.name.en]).sort();
    assert.deepEqual(pairs,[['Class 10',`SSC ${Y}`],['Class 12','Class 12'],['Class 4','Class 4'],['Class 5','Class 5'],['Class 6','Class 6 (Night)']],'two of one class are found');
    const first=await runNewYear(december,String(actor._id));
    assert.equal(first.joined,5);assert.equal(first.moved,0);
    const pick=async(row:{_id:unknown})=>(await CenterStudent.findById(row._id).lean<Pupil|null>())!;
    assert.deepEqual([String((await pick(fourB)).classGroup),(await pick(fourB)).examShift,(await pick(fourB)).feeHistory.map(row=>row.amount)],[String(four._id),'day',[650]],'the student is in the class that stays, in the same shift, at the same fee');
    assert.deepEqual([(await pick(fourA)).examShift,(await pick(fourA2)).feeHistory.length],['morning',1],'who was in the only shift is written into it');
    assert.equal(String((await pick(fourGone)).classGroup),String(fourNoon._id));
    const klass=async(row:{_id:unknown})=>(await CenterClassGroup.findById(row._id).lean<Klass>())!;
    assert.deepEqual([(await klass(four)).shifts,(await klass(four)).teachers.map(String),(await klass(four)).room,(await klass(fourNoon)).active],[['morning','day'],[String(teacher._id)],'১০১',false]);
    assert.equal(await MasterRoutine.countDocuments({classGroup:four._id}),1);
    assert.equal(String((await CenterPayment.findOne({receiptNo:'NY-4'}).lean<{classGroupAtPayment:unknown}>())!.classGroupAtPayment),String(fourNoon._id),'a payment is never rewritten');
    const saved4=(await CenterExam.findById(test4._id).lean<{classGroups:unknown[]}>())!;
    assert.equal(await CenterStudent.countDocuments({...rosterFilter(saved4 as never,saved4.classGroups),status:{$ne:'removed'}}),1,'its exam still has its student');
    assert.deepEqual([(await klass(nine)).name,(await klass(nine)).level],[{bn:'নবম শ্রেণি',en:'Class 9'},'Class 9'],'the Bangla name is what everybody reads');
    assert.deepEqual([(await klass(ten)).active,(await klass(batchTen)).active],[true,false],'Class 10 and next year\'s SSC batch are one class');
    assert.deepEqual([(await klass(section)).name.en,(await klass(sectionB)).active],['Class 3 A',true]);
    assert.deepEqual([(await klass(five)).active,(await klass(fiveNoon)).active,(await klass(five)).monthlyFee],[true,false,850],'two fees: one class, and its own fee stays');
    assert.deepEqual([(await pick(fiveA)).feeHistory.map(row=>row.amount),(await pick(fiveB)).feeHistory.map(row=>row.amount),String((await pick(fiveB)).classGroup)],[[850],[950],String(five._id)],'nobody pays another fee than before');
    assert.deepEqual([(await klass(twelve)).shifts,(await klass(twelve)).monthlyFee,(await klass(twelveNoon)).active,String((await pick(twelfths[2])).classGroup)],[['day'],2000,false,String(twelve._id)],'the class that stays had no shift yet');
    const wednesday=(await MasterRoutine.findOne({classGroup:five._id,weekday:3}).lean<{periods:{start:string;deletedAt?:Date|null}[]}>())!;
    assert.deepEqual(wednesday.periods.map(row=>[row.start,!!row.deletedAt]),[['14:00',false],['14:30',true],['16:00',false]],'what fits is added; the same hour goes to the bin of that day');
    assert.equal((await MasterRoutine.find({classGroup:fiveNoon._id}).lean<{periods:{deletedAt?:Date|null}[]}[]>()).flatMap(row=>row.periods).filter(row=>!row.deletedAt).length,0,'the closed half teaches nobody');
    assert.deepEqual([(await klass(six)).shifts,(await pick(sixPupil)).examShift,(await pick(sixDay[0])).examShift,(await klass(sixNight)).active],[['morning','night'],'night','morning',false],'"Class 6 (Night)" is Class 6 in the night shift');
    const listed=(await classChoices('',{},{now:december})).filter(row=>row.academicYear===Y-1).map(row=>row.name.en);
    assert.deepEqual(listed,['Class 2','Class 3 A','Class 3 B','Class 4','Class 5','Class 6','Class 7','Class 8','Class 9','Class 10','Class 11','Class 12','SSC Model Test','Spoken'],'one line for each class, in class order');
    assert.equal((await classChoices('',{},{now:december,past:true})).filter(row=>row.level==='Class 4').length,1,'a list with closed classes does not show the closed half either');
    assert.deepEqual(await Promise.all([one,two,oneNext,threeNext].map(async row=>(await klass(row)).active)),[false,true,false,true],'an empty Class 1-3 closes; one with students stays, and so does where they go next');
    assert.ok(!(await classChoices('',{},{now:december,past:true})).some(row=>row.name.en==='Class 1'),'a closed class nobody ever sat in is not a past class');
    const again=await runNewYear(december,String(actor._id));
    assert.deepEqual(again,{added:0,joined:0,moved:0,priced:0},'nothing twice');
    assert.deepEqual(await classTwins(december),[]);
    // Out of the way of the numbers below.
    await CenterStudent.deleteMany({_id:{$in:[fourA,fourA2,fourB,fourGone,fiveA,fiveB,small,sixPupil,...sixDay,...twelfths].map(row=>row._id)}});n-=13;
    await CenterClassGroup.updateMany({_id:{$in:[two,threeNext,four,fourNoon,nine,section,sectionB,five,fiveNoon,batchTen,sixNight,twelve,twelveNoon].map(row=>row._id)}},{$set:{active:false}});
    await CenterClassGroup.updateOne({_id:six._id},{$set:{shift:'সকাল',shifts:['morning']}});
    await CenterSessionMove.deleteMany({});

    // ---- December: next year's classes are ready, nobody moves, the site asks for the fees
    assert.deepEqual(await runNewYear(december,String(actor._id)).then(row=>row.moved),0,'nobody moves before 1 January');
    const at=async(level:string)=>(await CenterClassGroup.findOne({academicYear:Y,level}).lean<Klass|null>())!;
    assert.equal((await CenterClassGroup.findById(finished._id).lean<Klass>())!.name.en,'SSC Model Test','a batch the site named "SSC 2149" is called by its fixed name');
    const asked=await classNeeds(december);
    assert.deepEqual([asked.fees.year,asked.fees.rows.map(row=>[row.name.en,row.students,row.last])],[Y,[['Class 8',5,1100],['SSC Model Test',1,1500]]]);
    assert.deepEqual((await classChoices('',{},{now:december})).filter(row=>row.academicYear===Y),[],'a class of next year without students is in no dropdown');
    // Somebody admitted early into next year's class: still one line for the class, until January.
    const early=await pupil((await at('Class 8'))._id,1100,{startMonth:{year:Y,month:1},feeHistory:[{effectiveFrom:{year:Y,month:1},amount:1100}]});
    const eights=async(options:object)=>(await classChoices('',{},{now:december,...options})).filter(row=>row.level==='Class 8').map(row=>[row.name.en,row.academicYear]);
    assert.deepEqual(await eights({}),[['Class 8',Y-1]],'next year waits');
    assert.deepEqual(await eights({past:true}),[['Class 8',Y-1]]);
    assert.deepEqual(await eights({keep:String((await at('Class 8'))._id)}),[['Class 8',Y-1],[`Class 8 (${Y})`,Y]],'a link to that very class still opens it');
    await CenterStudent.deleteOne({_id:early._id});n-=1;
    assert.equal(await saveMissingFees([{id:String((await at(`SSC ${Y}`))._id),fee:1700},{id:String(seven._id),fee:1}],String(actor._id),december),1,'a class that has a fee is not touched');
    assert.equal((await CenterClassGroup.findById(seven._id).lean<Klass>())!.monthlyFee,1000);

    // The WhatsApp groups of next year can be made in December: they must be the groups the move will really give.
    const words={morning:'Morning',day:'Day',evening:'Evening',night:'Night',science:'Science',commerce:'Commerce',arts:'Arts'},board=async(now:Date)=>(await whatsappBoard(Y,'en',words,now)).groups.filter(row=>row.students).map(row=>[row.name,row.classId,row.shift,row.students,row.prefix]);
    const eightNow=(await whatsappBoard(Y,'en',words,december)).groups.find(row=>row.label==='Class 8 (Morning)')!;
    assert.deepEqual(eightNow.moving,[{from:'Class 7',count:4}],'the list says where next year\'s students are now');
    const arrivals=await newYearArrivals(december);
    assert.deepEqual([arrivals.get(String((await at('Class 8'))._id)),arrivals.get(String((await at(`SSC ${Y}`))._id)),(await newYearArrivals(january)).size],[3,1,0],'the class cards say who is coming: active students only, and only in December');
    const planned=await board(december),groupLink='https://chat.whatsapp.com/AbCdEfGhIjKlMnOpQrStUv';
    assert.deepEqual(planned.map(row=>[row[0],row[3]]),[['Class 7 (Morning)',1],['Class 8 (Morning)',4],['SSC Model Test (Morning)',1],['Spoken (Morning)',1]],'the finished batch needs no new group; a class the center made itself goes on');
    await CenterClassGroup.updateOne({_id:(await at('Class 8'))._id},{$set:{whatsappShifts:[{shift:'morning',link:groupLink}]}});
    assert.deepEqual(await familyWhatsappGroups([String(normal._id)],'en',words),[],'not theirs before January');
    // Next year's Class 8 was closed: its students are asked about, not listed under a second "Class 7"; opening brings the same class back.
    const eightId=(await at('Class 8'))._id;
    await CenterClassGroup.updateOne({_id:eightId},{$set:{active:false}});
    const without=await whatsappBoard(Y,'en',words,december);
    assert.deepEqual([without.closed,without.groups.filter(row=>row.className==='Class 7').length],[[{place:'c8',name:'Class 8',count:4}],1]);
    await openClassAt('c8',Y,String(actor._id));await openClassAt('c8',Y,String(actor._id));
    assert.deepEqual(await board(december),planned,'the class is open again, once');

    // ---- 1 January
    const report=await runNewYear(january);
    assert.deepEqual(await board(january),planned,'the same students in the same groups');
    assert.deepEqual((await familyWhatsappGroups([String(normal._id),String(joiner._id)],'en',words)).map(row=>[row.name,row.link]),[['Class 8 (Morning)',groupLink]],'the family sees the group of the new class by itself');
    // From class 9 up each department can have its own group, in every shift; the office can name one itself.
    const model=await at(`SSC ${Y}`),science='https://chat.whatsapp.com/SciEnCeGhIjKlMnOpQrStU';
    await CenterClassGroup.updateOne({_id:model._id},{$set:{whatsappByGroup:true,whatsappShifts:[{shift:'morning',group:'science',name:'Batch Alpha',link:science}]}});
    const split=async()=>{const all=await whatsappBoard(Y,'en',words,january);return {rows:all.groups.filter(row=>row.classId===String(model._id)).map(row=>[row.name,row.label,row.students,row.link]),
      left:all.unplaced.filter(row=>row.classId===String(model._id)).map(row=>[row.missing,row.count])}};
    assert.deepEqual((await split()).left,[['group',1]],'a student without a department is named, not lost');
    assert.deepEqual(await familyWhatsappGroups([String(tenth._id)],'en',words),[]);
    await CenterStudent.updateOne({_id:tenth._id},{$set:{group:'science'}});
    assert.deepEqual(await split(),{rows:[['Batch Alpha','SSC Model Test, Science (Morning)',1,science],['SSC Model Test, Commerce (Morning)','SSC Model Test, Commerce (Morning)',0,''],['SSC Model Test, Arts (Morning)','SSC Model Test, Arts (Morning)',0,'']],left:[]});
    assert.deepEqual(await familyWhatsappGroups([String(tenth._id)],'en',words),[{name:'Batch Alpha',link:science}]);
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
    assert.deepEqual((await CenterClassGroup.findById(newSeven._id).select('routinePlan').lean<{routinePlan?:unknown}>())!.routinePlan,{on:true,perDay:4},'how the week is made goes along');
    assert.equal(await MasterRoutine.countDocuments({classGroup:newSeven._id}),1);assert.equal(await MasterRoutine.countDocuments({classGroup:seven._id}),0);
    assert.equal(await TeachingAssignment.countDocuments({classGroup:newSeven._id}),1);
    const state=async(id:unknown)=>(await CenterClassGroup.findById(id).lean<Klass>())!.active;
    assert.deepEqual([await state(seven._id),await state(six._id),await state(eight._id),await state(finished._id),await state(spoken._id)],[false,false,false,true,true],'the emptied and the empty classes of last year close');

    // ---- the December exam still has its students
    const saved=(await CenterExam.findById(exam._id).lean<{movedStudents:{student:unknown;classGroup:unknown}[];classGroups:unknown[];examShift?:string}>())!;
    const roster=await CenterStudent.find({...rosterFilter(saved as never,saved.classGroups),status:{$ne:'removed'}}).lean();
    assert.equal(roster.length,5,'its marks can still be entered');

    // ---- again: nothing twice
    assert.deepEqual(await runNewYear(january),{added:0,joined:0,moved:0,priced:0});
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

    // ---- the next December: "Class 8" may be this year's or next year's. Nobody moves before the office says which.
    const dec=new Date(`${Y}-12-20T06:00:00Z`),jan=new Date(`${Y}-12-31T19:00:00Z`),who=String(actor._id),late={startMonth:{year:Y,month:12},feeHistory:[{effectiveFrom:{year:Y,month:12},amount:1200}]};
    await runNewYear(dec,who);
    const stay=await pupil(newEight._id,1200,late),up=await pupil(newEight._id,1200,late),silent=await pupil(newEight._id,1200,late),exam27=await pupil(ssc._id,1700,late);
    const ask=(await newYearAsk('en',dec))!,eightAsk=ask.classes.find(row=>row.id===String(newEight._id))!;
    assert.deepEqual([ask.year,ask.open,ask.openBelow,eightAsk.name,eightAsk.up,eightAsk.asked.length,eightAsk.others.every(row=>row.stays===false)],[Y+1,4,3,'Class 8','Class 9',3,true]);
    assert.equal((await classNeeds(dec)).deciding,4,'the dashboard asks');
    assert.ok((await whatsappBoard(Y+1,'en',words,dec)).unplaced.some(row=>row.missing==='year'&&row.count===3),'no WhatsApp group is guessed');
    assert.equal(await saveNewYearAnswers([{id:String(stay._id),stays:true},{id:String(up._id),stays:false},{id:String(exam27._id),stays:true},{id:String(normal._id),stays:true}],who,dec),4);
    assert.equal(await saveNewYearAnswers([{id:String(stay._id),stays:true}],who,dec),0,'the same answer is not written twice');
    const upTo=async(level:string)=>String((await CenterClassGroup.findOne({academicYear:Y+1,level}).lean<Klass|null>())!._id),coming=(await newYearArrivals(dec)).get(await upTo('Class 8'));
    await CenterClassGroup.updateOne({academicYear:Y+1,level:'Class 9'},{$set:{monthlyFee:1300}});
    await runNewYear(jan,who);
    assert.deepEqual([await where(stay),await where(up),await where(silent),await where(exam27),await where(normal)],[await upTo('Class 8'),await upTo('Class 9'),String(newEight._id),await upTo(`SSC ${Y+1}`),await upTo('Class 8')]);
    assert.equal(coming,3,'the card counted them: the two who stay and the one coming up from Class 7');
    assert.deepEqual([(await read(stay)).feeHistory.map(row=>row.amount),(await read(up)).feeHistory.map(row=>row.amount),(await read(silent)).feeHistory.map(row=>row.amount)],[[1200],[1200,1300],[1200]],'only who goes up gets the new fee');
    const needs=await classNeeds(jan);assert.deepEqual([needs.deciding,(await newYearAsk('en',jan))!.classes.find(row=>row.id===String(newEight._id))!.asked.map(row=>row.stays)],[1,[null]]);
    await saveNewYearAnswers([{id:String(silent._id),stays:true}],who,jan);await runNewYear(jan,who);
    assert.deepEqual([await where(silent),await state(newEight._id)],[await upTo('Class 8'),false],'a late answer moves at once, and last year\'s class closes');
    assert.equal(await newYearAsk('en',new Date(`${Y}-06-10T06:00:00Z`)),null,'not in the middle of the year');
    console.log('new-year-db: ok');
  }finally{await mongoose.disconnect();await mongo.stop()}
}
run().then(()=>process.exit(0),error=>{console.error(error);process.exit(1)});
