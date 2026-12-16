/** #34 · Alumni wall: consent is required to publish, the public read shows consented published rows only, delete → bin. */
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {readFileSync} from 'node:fs';
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import {preflight,testDbName} from './helpers/env-preflight';
import {databaseName} from '../src/lib/center/data-mode';
import '../src/lib/db';
import {Alumni} from '../src/models/Alumni';
import {alumniSchema} from '../src/schemas/alumni';
import {softDelete} from '../src/lib/admin/recycle';

async function run(){
  const base={name:'Nadia',batchYear:'2019',nowAt:'BUET',quote:'',photoUrl:'',order:'0'};
  assert.equal(alumniSchema.safeParse({...base,consent:false,published:true}).success,false,'no consent → cannot publish');
  assert.equal(alumniSchema.safeParse({...base,consent:false,published:false}).success,true,'a hidden draft without consent is fine');
  assert.equal(alumniSchema.safeParse({...base,consent:true,published:true,photoUrl:'https://evil.example/x.png'}).success,false,'photos come from our media only');
  const page=readFileSync('src/app/[locale]/alumni/page.tsx','utf8');
  assert.ok(page.includes('published: true, consent: true'),'the public wall filters on both');
  assert.ok(readFileSync('src/actions/alumni.ts','utf8').includes('requireAdmin()'),'admins only');

  await preflight({mongo:true,test:'tests/alumni.integration.ts — needs a MongoDB'});
  const shared=process.env.TEST_MONGO_URI||null;
  const mongo=shared?{getUri:()=>shared,stop:async()=>{}}:await MongoMemoryReplSet.create({replSet:{count:1}});
  await mongoose.connect(mongo.getUri(),{dbName:testDbName()});
  Object.assign((globalThis as unknown as {mongooseCache:object}).mongooseCache,{conn:mongoose,promise:Promise.resolve(mongoose),dbName:databaseName()});
  try{
    const shown=await Alumni.create({name:'A',batchYear:2019,consent:true,published:true});
    await Alumni.create({name:'B',batchYear:2020,consent:true,published:false});
    await Alumni.create({name:'C',batchYear:2021,consent:false,published:true});
    const wall=async()=>(await Alumni.find({published:true,consent:true}).lean<{name:string}[]>()).map(r=>r.name);
    assert.deepEqual(await wall(),['A'],'only published entries with consent');
    assert.equal((await softDelete('alumni',String(shown._id),String(new mongoose.Types.ObjectId()))).status,'ok');
    assert.deepEqual(await wall(),[],'a binned entry leaves the wall');
    assert.ok(await Alumni.collection.findOne({_id:shown._id}),'and is kept for restore');
    console.log('Alumni (DB): publishing needs consent, the wall shows consented published entries only, delete goes to the recycle bin.');
  }finally{await mongoose.disconnect();await mongo.stop();}
}
run().catch(error=>{console.error(error);process.exit(1)});
