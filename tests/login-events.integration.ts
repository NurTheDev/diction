/** Roadmap #40 · sign-in records and the new-device alert, against a real MongoDB (push service stubbed). */
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import webpush from 'web-push';
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import {preflight,testDbName} from './helpers/env-preflight';
import {User} from '../src/models/User';
import {LoginEvent} from '../src/models/LoginEvent';
import {PushSubscription} from '../src/models/PushSubscription';
import {databaseName} from '../src/lib/center/data-mode';
import {recordSignIn} from '../src/lib/login-events';

const sent:{title:string;body:string;url:string}[]=[];
(webpush as unknown as {sendNotification:unknown}).sendNotification=async(_:unknown,payload:string)=>{sent.push(JSON.parse(payload));return {statusCode:201};};
(webpush as unknown as {setVapidDetails:unknown}).setVapidDetails=()=>{};

async function run(){
  await preflight({mongo:true,test:'tests/login-events.integration.ts — needs a MongoDB (or TEST_MONGO_URI from npm run test-mode)'});
  const shared=process.env.TEST_MONGO_URI||null;
  const mongo=shared?{getUri:()=>shared,stop:async()=>{}}:await MongoMemoryReplSet.create({replSet:{count:1}});
  await mongoose.connect(mongo.getUri(),{dbName:testDbName()});
  Object.assign((globalThis as unknown as {mongooseCache:object}).mongooseCache,{conn:mongoose,promise:Promise.resolve(mongoose),dbName:databaseName()});
  if(shared){for(const c of await mongoose.connection.db!.listCollections().toArray()){await mongoose.connection.db!.collection(c.name).deleteMany({}).catch(()=>{})}}
  try{
    Object.assign(process.env,{NEXT_PUBLIC_VAPID_PUBLIC_KEY:'k',VAPID_PRIVATE_KEY:'k',VAPID_SUBJECT:'mailto:office@example.test'});
    const user=await User.create({name:'Office',email:'office-login@example.test',passwordHash:'x',role:'admin',active:true});
    const id=String(user._id);
    await PushSubscription.create({user:user._id,endpoint:'https://push.example.test/office',keys:{p256dh:'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQ',auth:'tBHItJI5svbpez7KI4CCXg'},locale:'en'});
    const phone='11111111-2222-4333-8444-555555555555',laptop='66666666-7777-4888-9999-000000000000';
    const android='Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36';
    assert.deepEqual(await recordSignIn({userId:id,deviceId:phone,userAgent:android,ip:'103.120.44.9'}),{newDevice:false},'the very first sign-in is not "new"');
    assert.deepEqual(await recordSignIn({userId:id,deviceId:phone,userAgent:android,ip:'103.120.44.10'}),{newDevice:false},'the same phone again');
    assert.equal(sent.length,0);
    assert.deepEqual(await recordSignIn({userId:id,deviceId:laptop,userAgent:'Mozilla/5.0 (Windows NT 10.0) Firefox/133.0',ip:'27.147.1.2'}),{newDevice:true});
    assert.equal(sent.length,1,'one alert for the new device');
    assert.equal(sent[0].title,'New sign-in to your account');assert.match(sent[0].body,/Firefox · Windows/);assert.equal(sent[0].url,'/en/account/security');
    const rows=await LoginEvent.find({user:id}).sort({at:1}).lean();
    assert.equal(rows.length,3);assert.equal(rows[0].ipPrefix,'103.120.44.x');assert.equal(rows[0].agent,'Chrome · Android');
    assert.ok(rows.every(r=>!r.device.includes(phone.slice(0,8))),'the raw device id is never stored');
    console.log('Sign-ins (DB): first and repeat sign-ins are quiet; a new device sends one free alert naming the browser; rows keep a short label, a coarse address and a hashed device only.');
  }finally{
    await mongoose.disconnect();await mongo.stop();
  }
}
run().catch(error=>{console.error(error);process.exit(1)});
