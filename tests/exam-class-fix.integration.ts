/** The one-time class correction for visitors saved as "SSC 2027" by the old reader. */
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {MongoMemoryReplSet} from 'mongodb-memory-server';

(async()=>{
  const shared=process.env.TEST_MONGO_URI||null;
  const mongo=shared?{getUri:()=>shared,stop:async()=>{}}:await MongoMemoryReplSet.create({replSet:{count:1}});
  Object.assign(process.env,{MONGODB_URI:mongo.getUri('exam_class_fix'),NEXTAUTH_SECRET:'test-only-secret-not-for-production-0000',NEXTAUTH_URL:'http://localhost:3000'});
  try{
    const {connectDB}=await import('../src/lib/db');await connectDB();
    const {Lead}=await import('../src/models/Lead');
    const {applyExamClassFix,correctedExamClass,previewExamClassFix}=await import('../src/lib/leads/exam-class-fix');
    const came=new Date('2026-12-10T06:00:00Z'),actor=String(new mongoose.Types.ObjectId());
    let n=0;
    const save=async(classLabel:string,classGroup:number|null,exam:string|null,examYear:number|null,createdAt=came,extra={})=>{
      n++;const doc={leadId:`V-2026-${String(n).padStart(4,'0')}`,date:'2026-12-10',studentName:`Demo ${n}`,classLabel,classGroup,exam,examYear,createdAt,updatedAt:createdAt,...extra};
      return (await Lead.collection.insertOne(doc as never)).insertedId;
    };
    const ssc27=await save('SSC 2027',9,'ssc',2027),ssc28=await save('SSC 2028',8,'ssc',2028,came,{deletedAt:came}),hsc27=await save('HSC 2027',11,'hsc',2027);
    const earlier=await save('SSC 2027',8,'ssc',2027,new Date('2025-06-01T06:00:00Z'));
    const newYearInDhaka=await save('SSC 2028',9,'ssc',2028,new Date('2026-12-31T19:00:00Z'));
    const keep=[
      await save('SSC 2026',10,'ssc',2026),            // its own exam year was already right
      await save('SSC 2025',11,'ssc',2025),            // a past batch is not part of the correction
      await save('SSC 2027',10,'ssc',2027),            // already right, or saved by the new reader
      await save('SSC 2027',8,'ssc',2027),             // changed by hand
      await save('9',9,null,null),                     // a normal class
      await save('SSC Model Test',10,'ssc',null),
    ];
    const klass=async(id:unknown)=>(await Lead.collection.findOne({_id:id as never}))!.classGroup;
    const before=await Promise.all(keep.map(klass));

    assert.deepEqual(await previewExamClassFix(),[
      {label:'HSC 2027',from:11,to:12,count:1},{label:'SSC 2027',from:8,to:9,count:1},{label:'SSC 2027',from:9,to:10,count:1},
      {label:'SSC 2028',from:8,to:9,count:1},{label:'SSC 2028',from:9,to:10,count:1}]);
    assert.equal(await klass(ssc27),9,'the preview writes nothing');

    const full=await Lead.collection.findOne({_id:ssc27});
    assert.equal(await applyExamClassFix(actor),5);
    assert.deepEqual(await Promise.all([ssc27,ssc28,hsc27,earlier,newYearInDhaka].map(klass)),[10,9,12,9,10]);
    assert.deepEqual(await Lead.collection.findOne({_id:ssc27}),{...full,classGroup:10},'only classGroup changed');
    assert.deepEqual(await Promise.all(keep.map(klass)),before,'every other visitor is untouched');

    assert.deepEqual(await previewExamClassFix(),[]);
    assert.equal(await applyExamClassFix(actor),0,'a second press changes nothing');
    assert.equal(correctedExamClass({classGroup:9,exam:'ssc',examYear:2027,createdAt:null}),null,'no visit year, no guess');
    console.log('exam class fix ok');
  }finally{await mongoose.disconnect();await mongo.stop()}
})().catch(error=>{console.error(error);process.exit(1)});
