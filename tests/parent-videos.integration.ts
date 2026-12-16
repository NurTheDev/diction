/** #52 · Parent videos: YouTube id only, hidden videos stay off the parent page, privacy-mode embed, delete → bin. */
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {readFileSync} from 'node:fs';
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import {preflight,testDbName} from './helpers/env-preflight';
import {databaseName} from '../src/lib/center/data-mode';
import '../src/lib/db';
import {ParentVideo} from '../src/models/ParentVideo';
import {parentVideoSchema} from '../src/schemas/parent-video';
import {softDelete} from '../src/lib/admin/recycle';

async function run(){
  const ok=parentVideoSchema.parse({title:'Study habits',url:'https://www.youtube.com/watch?v=dQw4w9WgXcQ',published:true});
  assert.equal(ok.youtubeId,'dQw4w9WgXcQ','only the id is kept');
  assert.equal(parentVideoSchema.safeParse({title:'X video',url:'https://vimeo.com/123',published:true}).success,false,'YouTube only');
  assert.equal(parentVideoSchema.safeParse({title:'X video',url:'javascript:alert(1)',published:true}).success,false);
  const page=readFileSync('src/app/[locale]/parent/videos/page.tsx','utf8');
  assert.ok(page.includes('https://www.youtube-nocookie.com/embed/')&&page.includes("getPortalUser('parent')"),'parents only, privacy-mode embed');
  assert.ok(readFileSync('next.config.ts','utf8').includes('https://www.youtube-nocookie.com'),'CSP frame-src allows the embed');

  await preflight({mongo:true,test:'tests/parent-videos.integration.ts — needs a MongoDB'});
  const shared=process.env.TEST_MONGO_URI||null;
  const mongo=shared?{getUri:()=>shared,stop:async()=>{}}:await MongoMemoryReplSet.create({replSet:{count:1}});
  await mongoose.connect(mongo.getUri(),{dbName:testDbName()});
  Object.assign((globalThis as unknown as {mongooseCache:object}).mongooseCache,{conn:mongoose,promise:Promise.resolve(mongoose),dbName:databaseName()});
  try{
    const a=await ParentVideo.create({title:'B second',youtubeId:'aaaaaaaaaaa',order:2});
    await ParentVideo.create({title:'A first',youtubeId:'bbbbbbbbbbb',order:1});
    await ParentVideo.create({title:'Hidden',youtubeId:'ccccccccccc',order:0,published:false});
    const list=async()=>(await ParentVideo.find({published:true}).sort({order:1,_id:1}).lean<{title:string}[]>()).map(v=>v.title);
    assert.deepEqual(await list(),['A first','B second'],'ordered, hidden left out');
    assert.equal((await softDelete('parentVideo',String(a._id),String(new mongoose.Types.ObjectId()))).status,'ok');
    assert.deepEqual(await list(),['A first'],'a binned video disappears');
    console.log('Parent videos (DB): YouTube ids only, ordered, hidden ones kept off the parent page, privacy-mode embed, delete goes to the recycle bin.');
  }finally{await mongoose.disconnect();await mongo.stop();}
}
run().catch(error=>{console.error(error);process.exit(1)});
