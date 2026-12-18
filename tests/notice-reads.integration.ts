/** Roadmap #20 · notice read receipts against a real MongoDB: first sight only, and the office's "seen by N of M". */
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import {preflight,testDbName} from './helpers/env-preflight';
import {Batch,Student} from '../src/models/Academic';
import {NoticeRead} from '../src/models/NoticeRead';
import {PortalNotice} from '../src/models/PortalNotice';
import {User} from '../src/models/User';
import {markNoticesSeen,noticeReachFor} from '../src/lib/portal/notice-reads';

async function run(){
  await preflight({mongo:true,test:'tests/notice-reads.integration.ts — needs a MongoDB (or TEST_MONGO_URI from npm run test-mode)'});
  const shared=process.env.TEST_MONGO_URI||null;
  const mongo=shared?{getUri:()=>shared,stop:async()=>{}}:await MongoMemoryReplSet.create({replSet:{count:1}});
  await mongoose.connect(mongo.getUri(),{dbName:testDbName()});
  if(shared){for(const c of await mongoose.connection.db!.listCollections().toArray()){await mongoose.connection.db!.collection(c.name).deleteMany({}).catch(()=>{})}}
  try{
    await NoticeRead.init();
    const mk=(n:string,role:string)=>User.create({name:n,email:`${n}@example.test`,passwordHash:'x',role,active:true});
    const [admin,s1,s2,p1,teacher]=await Promise.all([mk('notice-admin','admin'),mk('notice-s1','student'),mk('notice-s2','student'),mk('notice-p1','parent'),mk('notice-t1','teacher')]);
    const batch=await Batch.create({titleBn:'ব্যাচ',titleEn:'Batch',grade:'9',teacher:teacher._id});
    await Student.create([{user:s1._id,parent:p1._id,grade:'9',batches:[batch._id]},{user:s2._id,grade:'9',batches:[batch._id]}]);
    const notice=await PortalNotice.create({batch:batch._id,title:{bn:'নোটিশ',en:'Notice'},body:{bn:'বিস্তারিত',en:'Details'},published:true,createdBy:admin._id,idempotencyKey:'notice-read-1'});
    const id=String(notice._id);
    const first=new Date('2026-12-16T04:00:00Z');
    await markNoticesSeen(String(s1._id),[id],first);
    await markNoticesSeen(String(s1._id),[id],new Date('2026-12-17T04:00:00Z'));
    await markNoticesSeen(String(p1._id),[id]);
    const row=await NoticeRead.findOne({notice:id,user:s1._id}).lean();
    assert.equal(row!.seenAt.toISOString(),first.toISOString(),'first sight only: re-opening never moves it');
    assert.equal(await NoticeRead.countDocuments({notice:id}),2,'one row per person');
    assert.deepEqual((await noticeReachFor([{id,batch:String(batch._id)}])).get(id),{seen:2,audience:3},'2 of the 3 linked accounts (two students, one parent)');
    await markNoticesSeen('not-an-id',[id]);
    console.log('Notice reads (DB): first sight only, one row per person, and the office sees 2 of 3 linked accounts.');
  }finally{
    await mongoose.disconnect();await mongo.stop();
  }
}
run().catch(error=>{console.error(error);process.exit(1)});
