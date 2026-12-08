// @ts-nocheck -- disposable database and synthetic users only.
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { preflight, testDbName } from './helpers/env-preflight';
import { User } from '../src/models/User';
import { featureAccess } from '../src/lib/admin/individual-permissions';

async function run(){
  await preflight({mongo:true,test:'tests/individual-permissions.integration.ts'});
  const mongo=await MongoMemoryServer.create();
  try {
    await mongoose.connect(mongo.getUri(),{dbName:testDbName()});
    const teacher=await User.create({name:'Synthetic teacher',role:'teacher',passwordHash:'fixture'});
    const staff=await User.create({name:'Synthetic staff',role:'staff',passwordHash:'fixture'});
    assert.equal(featureAccess('teacher',teacher.featurePermissions,'exams','write'),true);
    assert.equal(featureAccess('staff',staff.featurePermissions,'content','write'),false);
    await User.updateOne({_id:teacher._id,role:'teacher'},{$set:{'featurePermissions.exams':'read'}},{runValidators:true});
    await User.updateOne({_id:staff._id,role:'staff'},{$set:{'featurePermissions.content':'write'}},{runValidators:true});
    const savedTeacher=await User.findById(teacher._id).select('featurePermissions role').lean();
    const savedStaff=await User.findById(staff._id).select('featurePermissions role').lean();
    assert.equal(featureAccess('teacher',savedTeacher.featurePermissions,'exams','read'),true);
    assert.equal(featureAccess('teacher',savedTeacher.featurePermissions,'exams','write'),false);
    assert.equal(featureAccess('staff',savedStaff.featurePermissions,'content','write'),true);
    assert.equal(savedTeacher.role,'teacher');
    assert.equal((await User.updateOne({_id:teacher._id,role:{$in:['staff','exam_manager']}},{$set:{'featurePermissions.exams':'write'}})).matchedCount,0);
    await User.updateOne({_id:teacher._id,role:'teacher'},{$set:{'featurePermissions.exams':'none'}},{runValidators:true});
    assert.equal(featureAccess('teacher',(await User.findById(teacher._id).lean()).featurePermissions,'exams','read'),false);
    console.log('Live per-person grants and revocations persist without changing roles.');
  } finally {await mongoose.disconnect();await mongo.stop()}
}
run().catch(error=>{console.error(error);process.exitCode=1});
