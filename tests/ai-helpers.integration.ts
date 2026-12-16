/** #47 · AI helpers: off by default, a daily cap in MongoDB, contacts stripped, drafts only. No network: the call is injected. */
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {readFileSync} from 'node:fs';
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import {preflight,testDbName} from './helpers/env-preflight';
import {databaseName} from '../src/lib/center/data-mode';
import '../src/lib/db';
import {aiHelpersEnabled,claimAiUse,dailyCap,draftMessages,draftText,stripContacts,DEFAULT_DAILY_CAP} from '../src/lib/ai-helpers';

const config={key:'k',model:'m',base:'https://example.test/v1'};

async function run(){
  assert.equal(aiHelpersEnabled({}),false,'off by default');
  assert.equal(aiHelpersEnabled({AI_HELPERS_ENABLED:'true'}),true);
  assert.equal(dailyCap({}),DEFAULT_DAILY_CAP);
  assert.equal(dailyCap({AI_HELPERS_DAILY_CAP:'5'}),5);
  assert.equal(dailyCap({AI_HELPERS_DAILY_CAP:'-1'}),DEFAULT_DAILY_CAP);
  assert.equal(stripContacts('Call 01711-000001 or +880 1811 000002, mail a.b@x.com'),'Call [number] or [number], mail [email]');
  assert.equal(stripContacts('Class 9 exam on 12 May'),'Class 9 exam on 12 May','short numbers stay');
  assert.ok(!JSON.stringify(draftMessages('sms','bn','ring 01711000001')).includes('01711000001'),'a phone never reaches the provider');
  const route=readFileSync('src/app/api/admin/ai-draft/route.ts','utf8');
  assert.ok(route.includes('getAdmin()')&&route.includes('sameOrigin(request)')&&route.includes('checkRateLimit('),'admins, same origin, rate-limited');
  assert.ok(!/create\(|updateOne|sendSms|queueSms/.test(route),'the route saves and sends nothing');

  let calls=0;
  const call=async()=>{calls++;return 'Draft text';};
  assert.deepEqual(await draftText('notice','en','x x x',{config,call,env:{}}),{status:'off'},'switch off → no call');
  assert.deepEqual(await draftText('notice','en','x x x',{config:null,call,env:{AI_HELPERS_ENABLED:'true'}}),{status:'off'},'AI not configured → off');
  assert.equal(calls,0);

  await preflight({mongo:true,test:'tests/ai-helpers.integration.ts — needs a MongoDB'});
  const shared=process.env.TEST_MONGO_URI||null;
  const mongo=shared?{getUri:()=>shared,stop:async()=>{}}:await MongoMemoryReplSet.create({replSet:{count:1}});
  await mongoose.connect(mongo.getUri(),{dbName:testDbName()});
  Object.assign((globalThis as unknown as {mongooseCache:object}).mongooseCache,{conn:mongoose,promise:Promise.resolve(mongoose),dbName:databaseName()});
  try{
    const env={AI_HELPERS_ENABLED:'true',AI_HELPERS_DAILY_CAP:'2'};
    assert.deepEqual(await draftText('sms','bn','exam moved',{config,call,env}),{status:'ok',text:'Draft text'});
    assert.equal((await draftText('sms','bn','exam moved',{config,call,env})).status,'ok');
    assert.deepEqual(await draftText('sms','bn','exam moved',{config,call,env}),{status:'cap'},'the third draft of the day is refused');
    assert.equal(calls,2,'a refused draft makes no call');
    const results=await Promise.all(Array.from({length:6},()=>claimAiUse(3,new Date('2026-12-20T06:00:00Z'))));
    assert.equal(results.filter(Boolean).length,3,'the cap holds under concurrent requests');
    assert.equal(await claimAiUse(3,new Date('2026-12-21T06:00:00Z')),true,'a new day starts a new count');
    assert.deepEqual(await draftText('sms','bn','x x x',{config,call:async()=>null,env:{AI_HELPERS_ENABLED:'true',AI_HELPERS_DAILY_CAP:'50'}}),{status:'provider'});
    console.log('AI helpers (DB): off by default, a daily cap held in MongoDB (also under concurrency), numbers and e-mails stripped, only drafts returned, no real API call in tests.');
  }finally{await mongoose.disconnect();await mongo.stop();}
}
run().catch(error=>{console.error(error);process.exit(1)});
