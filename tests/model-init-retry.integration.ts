import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {MongoMemoryServer} from 'mongodb-memory-server';
import '../src/lib/db';
import {User} from '../src/models/User';

/* Mongoose caches the first Model.init() result. A stale failure must not block every later index gate,
   and a real index failure (true duplicates) must still be reported. */
async function main(){
  const mongo=await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(),{dbName:'init_retry',bufferCommands:false});
  try{
    const stale=Promise.reject(new Error('network blip at start-up'));stale.catch(()=>{});
    (User as unknown as {$init:unknown}).$init=stale;
    await User.init();
    const names=(await User.collection.indexes()).map(i=>i.name);
    assert.ok(names.includes('email_1')&&names.includes('loginId_1'),'indexes were really built on the retry');

    const schema=new mongoose.Schema({code:String});schema.index({code:1},{unique:true});
    await mongoose.connection.db!.collection('dupes').insertMany([{code:'a'},{code:'a'}]);
    const Dupe=mongoose.model('Dupe',schema,'dupes');
    await assert.rejects(Dupe.init(),'true duplicates still fail the index gate');
    await assert.rejects(Dupe.init(),'and keep failing on the next call');
    console.log('Model.init retry: a cached stale failure is retried and succeeds; real duplicate-key index failures are still reported.');
  }finally{await mongoose.disconnect();await mongo.stop();}
}
main().catch(error=>{console.error(error);process.exit(1)});
