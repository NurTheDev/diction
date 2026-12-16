/** #25 · Public test → visitor: server-side score, name + phone required, one lead, a repeat number gets a note. */
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {readFileSync} from 'node:fs';
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import {preflight,testDbName} from './helpers/env-preflight';
import {Lead} from '../src/models/Lead';
import {databaseName} from '../src/lib/center/data-mode';
import '../src/lib/db';
import {practiceLead,scoreAnswers} from '../src/lib/leads/practice-lead';
import {practiceLeadSchema} from '../src/schemas/practice-test';

async function run(){
  assert.equal(scoreAnswers([0,1,2,3],[0,1,0,-1]),2,'score from the stored key');
  assert.equal(practiceLeadSchema.safeParse({answers:[0],name:'',phone:'01711000001'}).success,false,'a name is required');
  assert.equal(practiceLeadSchema.safeParse({answers:[0],name:'A',phone:''}).success,false,'a number is required');
  assert.equal(practiceLeadSchema.safeParse({answers:[0],name:'A',phone:'01711000001',score:10}).success,false,'a browser score is refused');
  const route=readFileSync('src/app/api/practice-tests/[slug]/lead/route.ts','utf8');
  assert.ok(route.includes('sameOrigin(request)')&&route.includes("checkRateLimit('practice-lead'")&&route.includes('boundedJson('),'origin-checked, rate-limited, bounded');
  assert.ok(route.includes('test.questions.map(q=>q.correct)'),'the score comes from the stored key');
  const page=readFileSync('src/app/[locale]/practice-tests/[slug]/page.tsx','utf8');
  assert.ok(!/correct/.test(page.replace(/\/\*[\s\S]*?\*\//g,'').split('<PracticeExam')[1]?.split('/>')[0]||''),'the answer key is not handed to the browser before submit');

  await preflight({mongo:true,test:'tests/practice-lead.integration.ts — needs a MongoDB'});
  const shared=process.env.TEST_MONGO_URI||null;
  const mongo=shared?{getUri:()=>shared,stop:async()=>{}}:await MongoMemoryReplSet.create({replSet:{count:1}});
  await mongoose.connect(mongo.getUri(),{dbName:testDbName()});
  Object.assign((globalThis as unknown as {mongooseCache:object}).mongooseCache,{conn:mongoose,promise:Promise.resolve(mongoose),dbName:databaseName()});
  try{
    const note=(s:number,t:number)=>`Online test: Maths — score ${s}/${t}`;
    const base={title:'Maths',grade:'Class 8',correct:[0,1,2]};
    const first=await practiceLead({...base,name:'Rafi',phone:'01711000001',answers:[0,1,0]},note);
    assert.deepEqual([first.status,first.score],['new',2]);
    const again=await practiceLead({...base,name:'Rafi',phone:'+8801711000001',answers:[0,1,2]},note);
    assert.equal(again.status,'again','a number on file gets a note, not a second visitor');
    assert.equal(await Lead.countDocuments({}),1,'exactly one visitor');
    const lead=await Lead.findOne({}).lean<{source:string;notes:{text:string}[]}>();
    assert.equal(lead!.source,'other');
    assert.deepEqual(lead!.notes.map(n=>n.text),['Online test: Maths — score 2/3','Online test: Maths — score 3/3'],'each attempt is a note with the server score');
    assert.equal((await practiceLead({...base,name:'X',phone:'123',answers:[0,0,0]},note)).status,'error','a bad number writes nothing');
    assert.equal(await Lead.countDocuments({}),1);
    console.log('Practice → visitor (DB): the server scores from its key, name and number are required, one visitor per number, a repeat attempt adds a note.');
  }finally{await mongoose.disconnect();await mongo.stop();}
}
run().catch(error=>{console.error(error);process.exit(1)});
