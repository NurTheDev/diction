// @ts-nocheck -- MongoDB integration: fixtures and deliberately varied Mongoose document shapes.
/** A trial student in the regular attendance screen: who may mark, what is written, and what must never be. */
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {MongoMemoryReplSet} from 'mongodb-memory-server';

async function run(){
  const mongo=await MongoMemoryReplSet.create({replSet:{count:1}});
  Object.assign(process.env,{MONGODB_URI:mongo.getUri(),NEXTAUTH_SECRET:'test-only-secret-not-for-production-0000',NEXTAUTH_URL:'http://localhost:3000'});
  await mongoose.connect(mongo.getUri(),{dbName:'trial_roll_test'});
  try{
    const {markTrial,trialsForClass}=await import('../src/lib/leads/trial-roll');
    const {Lead}=await import('../src/models/Lead'),{LeadTrial}=await import('../src/models/LeadTrial');
    const id=()=>String(new mongoose.Types.ObjectId()),klass=id(),other=id();
    const now=new Date('2026-12-09T06:00:00Z'),today='2026-12-09';
    const teacher={userId:id(),role:'teacher',classes:[klass],publish:false},stranger={...teacher,userId:id(),classes:[other]};
    const office={userId:id(),role:'staff',classes:null,publish:false};
    const lead=await Lead.create({leadId:'V-ROLL-1',date:'2026-12-06',studentName:'Trial learner',phones:[{original:'01712345678',normalized:'01712345678'}]});
    const trial=await LeadTrial.create({lead:lead._id,classGroup:klass,createdBy:id(),
      days:[{date:'2026-12-07',present:true,staffFeedback:{liked:true,respondent:'staff',at:now}},{date:today},{date:'2026-12-10'}]});
    await Lead.updateOne({_id:lead._id},{$set:{trialProgram:trial._id}});
    const tap=(scope,present=true,more={})=>markTrial(scope,{section:scope?.role==='teacher'?'teacher':'admin',trialId:String(trial._id),classId:klass,day:today,present,...more},now);
    const days=async()=>(await LeadTrial.findById(trial._id).lean()).days;

    const [row]=await trialsForClass(klass,today);
    assert.deepEqual({name:row.name,dayNumber:row.dayNumber,total:row.total,mark:row.mark},{name:'Trial learner',dayNumber:2,total:3,mark:null});
    assert.ok(!JSON.stringify(row).includes('017'),'a teacher never receives a phone number here');
    assert.deepEqual([await trialsForClass(other,today),await trialsForClass(klass,'2026-12-06'),await trialsForClass(klass,'2026-12-18')],[[],[],[]],
      'only this class, from the first day until a week after the last one');
    assert.equal((await trialsForClass(klass,'2026-12-17')).length,1);

    assert.equal((await tap(stranger)).code,'UNAUTHORIZED','a teacher of another class is refused');
    assert.equal((await tap(null)).code,'UNAUTHORIZED');
    assert.equal((await tap(teacher,true,{section:'admin'})).code,'UNAUTHORIZED','the teacher door is the only one a teacher may use');
    assert.equal((await tap(office,true,{classId:other})).code,'CLASS','a trial is marked in its own class');
    assert.equal((await tap(office,true,{day:'2026-12-10'})).code,'DAY','a future day is not marked');
    assert.equal((await days())[1].present,null,'no refusal wrote anything');

    assert.equal((await tap(teacher)).ok,true,'a teacher of the class marks');
    assert.equal((await tap(office,false)).ok,true,'the office corrects it');
    assert.deepEqual((await days()).map(d=>d.present),[true,false,null]);
    assert.equal((await days())[0].staffFeedback.liked,true,'feedback is never touched');

    // Came on a day nobody planned: added once, also when two taps race.
    await LeadTrial.updateOne({_id:trial._id},{$pull:{days:{date:today}}});
    await Promise.all([tap(teacher),tap(office),tap(teacher)]);
    assert.deepEqual((await days()).map(d=>d.date),['2026-12-07',today,'2026-12-10'],'one extra day, kept in date order');

    for(const status of ['declined','enrolled']){
      await LeadTrial.updateOne({_id:trial._id},{$set:{status}});
      assert.equal((await tap(teacher,false)).code,'CLASS',`a ${status} trial cannot be marked`);
      assert.deepEqual(await trialsForClass(klass,today),[]);
    }
    await LeadTrial.updateOne({_id:trial._id},{$set:{status:'ready'}});
    assert.equal((await tap(teacher)).ok,true,'an old "ready" trial is still running');
    await Lead.updateOne({_id:lead._id},{$set:{deletedAt:now}}).setOptions({recycleAny:true});
    assert.equal((await tap(teacher)).code,'CLASS','a visitor in the bin is not marked');
    assert.deepEqual(await trialsForClass(klass,today),[]);

    // Nothing else in the whole database moved: no attendance, fee, SMS, push or call record.
    const written=[];
    for(const {name} of await mongoose.connection.db.listCollections().toArray())if(await mongoose.connection.db.collection(name).countDocuments())written.push(name);
    assert.deepEqual(written.sort(),[Lead.collection.name,LeadTrial.collection.name,'adminaudits'].sort(),'only the trial and its audit line are written');
    console.log('Trial roll: right teacher only, one mark for each day, closed trials shut, nothing else written.');
  }finally{await mongoose.disconnect();await mongo.stop()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
