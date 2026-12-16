/**
 * Roadmap #1 · free web push against a real MongoDB, with the push service stubbed (no network):
 * an absence reaches only the parents whose number is the child's, in each browser's language;
 * a browser the push service calls gone is switched off; nothing is sent while VAPID keys are unset.
 */
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import webpush from 'web-push';
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import {preflight,testDbName} from './helpers/env-preflight';
import {CenterClassGroup,CenterStudent} from '../src/models/CenterRecords';
import {PushSubscription} from '../src/models/PushSubscription';
import {User} from '../src/models/User';
import {databaseName} from '../src/lib/center/data-mode';
import {notifyAbsences} from '../src/lib/attendance/notify';
import {pushToUsers} from '../src/lib/push/send';

const sent:{endpoint:string;payload:{title:string;body:string;url:string}}[]=[];
(webpush as unknown as {sendNotification:unknown}).sendNotification=async(sub:{endpoint:string},payload:string)=>{
  if(sub.endpoint.endsWith('/gone'))throw Object.assign(new Error('gone'),{statusCode:410});
  sent.push({endpoint:sub.endpoint,payload:JSON.parse(payload)});return {statusCode:201};
};
(webpush as unknown as {setVapidDetails:unknown}).setVapidDetails=()=>{};

async function run(){
  await preflight({mongo:true,test:'tests/push.integration.ts — needs a MongoDB (or TEST_MONGO_URI from npm run test-mode)'});
  const shared=process.env.TEST_MONGO_URI||null;
  const mongo=shared?{getUri:()=>shared,stop:async()=>{}}:await MongoMemoryReplSet.create({replSet:{count:1}});
  await mongoose.connect(mongo.getUri(),{dbName:testDbName()});
  Object.assign((globalThis as unknown as {mongooseCache:object}).mongooseCache,{conn:mongoose,promise:Promise.resolve(mongoose),dbName:databaseName()});
  if(shared){for(const c of await mongoose.connection.db!.listCollections().toArray()){await mongoose.connection.db!.collection(c.name).deleteMany({}).catch(()=>{})}}
  const keys={p256dh:'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',auth:'tBHItJI5svbpez7KI4CCXg'};
  try{
    await PushSubscription.init();
    const group=await CenterClassGroup.create({name:{bn:'পুশ নবম',en:'Push Nine'},academicYear:2026,active:true});
    const base={guardianName:'অভিভাবক',admissionDate:'2026-01-01',startMonth:{year:2026,month:1},feeHistory:[{effectiveFrom:{year:2026,month:1},amount:1000}],classGroup:group._id};
    const child=await CenterStudent.create({...base,studentId:'P-1',name:{bn:'পুশ ছাত্র',en:'Push Kid'},roll:'1',guardianPhone:'01711000201',altPhone:'01811000202'});
    const mum=await User.create({name:'Mum',email:'push-mum@example.test',phone:'01711000201',passwordHash:'x',role:'parent',active:true});
    const dad=await User.create({name:'Dad',email:'push-dad@example.test',phone:'+8801811000202',passwordHash:'x',role:'parent',active:true});
    const stranger=await User.create({name:'Other parent',email:'push-other@example.test',phone:'01911000299',passwordHash:'x',role:'parent',active:true});
    await PushSubscription.create([
      {user:mum._id,endpoint:'https://push.example.test/mum',keys,locale:'bn'},
      {user:dad._id,endpoint:'https://push.example.test/dad',keys,locale:'en'},
      {user:dad._id,endpoint:'https://push.example.test/gone',keys,locale:'en'},
      {user:dad._id,endpoint:'https://push.example.test/old',keys,locale:'en',active:false},
      {user:stranger._id,endpoint:'https://push.example.test/other',keys},
    ]);

    // 1. Off without keys: nothing sent, nothing thrown.
    for(const k of ['NEXT_PUBLIC_VAPID_PUBLIC_KEY','VAPID_PRIVATE_KEY','VAPID_SUBJECT'])delete process.env[k];
    await notifyAbsences([String(child._id)],String(group._id));
    assert.equal(sent.length,0,'no keys, no push');
    assert.deepEqual(await pushToUsers([String(mum._id)],()=>({title:'x',body:'y',url:'/'})),{sent:0,failed:0});

    // 2. With keys: both parents' live browsers, each in its own language; nobody else.
    Object.assign(process.env,{NEXT_PUBLIC_VAPID_PUBLIC_KEY:'test-public',VAPID_PRIVATE_KEY:'test-private',VAPID_SUBJECT:'mailto:office@example.test'});
    await notifyAbsences([String(child._id)],String(group._id));
    assert.deepEqual(sent.map(s=>s.endpoint).sort(),['https://push.example.test/dad','https://push.example.test/mum'],'the two parents only: not a stranger, not a switched-off browser');
    const bn=sent.find(s=>s.endpoint.endsWith('/mum'))!.payload, en=sent.find(s=>s.endpoint.endsWith('/dad'))!.payload;
    assert.equal(bn.title,'পুশ ছাত্র আজ অনুপস্থিত');assert.match(bn.body,/পুশ নবম/);assert.equal(bn.url,'/bn/parent');
    assert.equal(en.title,'Push Kid is absent today');assert.match(en.body,/Push Nine/);assert.equal(en.url,'/en/parent');

    // 3. A browser the push service calls gone is switched off, not deleted; a delivered one is stamped.
    const gone=await PushSubscription.findOne({endpoint:'https://push.example.test/gone'}).lean();
    assert.equal(gone!.active,false,'gone browser switched off');
    assert.ok((await PushSubscription.findOne({endpoint:'https://push.example.test/mum'}).lean())!.lastSentAt,'delivered browser stamped');
    assert.equal(await PushSubscription.countDocuments(),5,'no subscription row deleted');

    // 4. A tap can only open a page on this site.
    sent.length=0;
    await pushToUsers([String(mum._id)],()=>({title:'x',body:'y',url:'https://evil.example/'}));
    assert.equal(sent[0].payload.url,'/','an outside address becomes the home page');
    console.log('Push (DB): off without VAPID keys; an absence reaches only the child\'s parents (guardian and alternate numbers, any stored phone shape), in each browser\'s language, never a stranger or a switched-off browser; gone browsers are switched off, never deleted; taps stay on this site.');
  }finally{
    await mongoose.disconnect();await mongo.stop();
  }
}
run().catch(error=>{console.error(error);process.exit(1)});
