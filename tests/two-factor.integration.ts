/** Roadmap #39 · the second sign-in step against a real MongoDB: a code once, racing sign-ins, one-time backup codes. */
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import {preflight,testDbName} from './helpers/env-preflight';
import {User} from '../src/models/User';
import {checkSecondStep} from '../src/lib/two-factor';
import {hashBackupCode,newTotpSecret,sealSecret,totpAt,totpStep} from '../src/lib/totp';

async function run(){
  await preflight({mongo:true,test:'tests/two-factor.integration.ts — needs a MongoDB (or TEST_MONGO_URI from npm run test-mode)'});
  const shared=process.env.TEST_MONGO_URI||null;
  const mongo=shared?{getUri:()=>shared,stop:async()=>{}}:await MongoMemoryReplSet.create({replSet:{count:1}});
  await mongoose.connect(mongo.getUri(),{dbName:testDbName()});
  if(shared){for(const c of await mongoose.connection.db!.listCollections().toArray()){await mongoose.connection.db!.collection(c.name).deleteMany({}).catch(()=>{})}}
  try{
    process.env.NEXTAUTH_SECRET='two-factor-test-secret';
    const secret=newTotpSecret();
    const user=await User.create({name:'Office',email:'office-2fa@example.test',passwordHash:'x',role:'admin',active:true,
      twoFactor:{enabled:true,secret:sealSecret(secret,process.env.NEXTAUTH_SECRET),lastStep:-1,backupHashes:[hashBackupCode('aaaa-1111'),hashBackupCode('bbbb-2222')]}});
    const id=String(user._id);
    const load=async()=>(await User.findById(id).select('+twoFactor.secret +twoFactor.backupHashes').lean())!.twoFactor!;
    const now=new Date(),step=totpStep(now);

    // 1. A right code passes once; the same code again is refused; a wrong one is refused.
    assert.equal(await checkSecondStep(id,await load(),totpAt(secret,step),now),true);
    assert.equal(await checkSecondStep(id,await load(),totpAt(secret,step),now),false,'no reuse');
    assert.equal(await checkSecondStep(id,await load(),'000000',now),false);
    // 2. Two sign-ins racing with the next code: exactly one wins.
    const later=new Date(now.getTime()+30000);const next=totpAt(secret,step+1);const snapshot=await load();
    const raced=await Promise.all([checkSecondStep(id,snapshot,next,later),checkSecondStep(id,snapshot,next,later)]);
    assert.deepEqual(raced.sort(),[false,true],'one code, one sign-in');
    // 3. A backup code works once, in any case or with no dash.
    assert.equal(await checkSecondStep(id,await load(),'AAAA1111',now),true);
    assert.equal(await checkSecondStep(id,await load(),'aaaa-1111',now),false,'used up');
    assert.equal((await load()).backupHashes!.length,1,'one backup code left');
    // 4. Sealed with another server secret, the authenticator code no longer opens it (backup codes still do).
    process.env.NEXTAUTH_SECRET='rotated';
    assert.equal(await checkSecondStep(id,await load(),totpAt(secret,step+2),new Date(now.getTime()+60000)),false);
    assert.equal(await checkSecondStep(id,await load(),'bbbb-2222',now),true,'a backup code still lets the owner in');
    // 5. Switched off: nothing passes.
    await User.updateOne({_id:id},{$set:{'twoFactor.enabled':false}});
    process.env.NEXTAUTH_SECRET='two-factor-test-secret';
    assert.equal(await checkSecondStep(id,await load(),totpAt(secret,step+3),new Date(now.getTime()+90000)),false);
    console.log('Two-step (DB): a code passes once, racing sign-ins cannot share one, backup codes are one-time and case-free, a rotated server secret leaves backup codes working, and nothing passes once it is off.');
  }finally{
    await mongoose.disconnect();await mongo.stop();
  }
}
run().catch(error=>{console.error(error);process.exit(1)});
