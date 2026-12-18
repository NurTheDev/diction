// @ts-nocheck -- disposable database and synthetic users only.
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { preflight, testDbName } from './helpers/env-preflight';
import { User } from '../src/models/User';
import { featureAccess } from '../src/lib/admin/individual-permissions';
import {teacherClassGroups} from '../src/lib/exams/exam-scope';
import {CenterClassGroup,CenterStudent} from '../src/models/CenterRecords';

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
    await User.updateOne({_id:teacher._id},{$set:{'featurePermissions.students':'write','featurePermissions.payments':'read','featurePermissions.sms':'write'}},{runValidators:true});
    const granted=(await User.findById(teacher._id).lean()).featurePermissions;
    assert.equal(featureAccess('teacher',granted,'students','write'),true);
    assert.equal(featureAccess('teacher',granted,'payments','write'),false);
    assert.equal(featureAccess('teacher',granted,'sms','write'),true);
    const [mine,other]=await CenterClassGroup.create([
      {name:{bn:'Mine'},academicYear:2026,teachers:[teacher._id]},
      {name:{bn:'Other'},academicYear:2026,teachers:[]},
    ]);
    const [assigned,outsider]=await CenterStudent.create([
      {name:{bn:'Assigned'},studentId:'IP-1',classGroup:mine._id,startMonth:{year:2026,month:1},feeHistory:[{effectiveFrom:{year:2026,month:1},amount:500}]},
      {name:{bn:'Outsider'},studentId:'IP-2',classGroup:other._id,startMonth:{year:2026,month:1},feeHistory:[{effectiveFrom:{year:2026,month:1},amount:500}]},
    ]);
    let groups=await teacherClassGroups(String(teacher._id));
    assert.deepEqual(groups,[String(mine._id)]);
    assert.equal(await CenterStudent.exists({_id:assigned._id,classGroup:{$in:groups}})!=null,true);
    assert.equal(await CenterStudent.exists({_id:outsider._id,classGroup:{$in:groups}}),null,'a forged student id is not within teacher scope');
    await CenterClassGroup.updateOne({_id:mine._id},{$set:{teachers:[]}});
    groups=await teacherClassGroups(String(teacher._id));
    assert.deepEqual(groups,[],'assignment removal takes effect on the next request');
    assert.equal(await CenterStudent.exists({_id:assigned._id,classGroup:{$in:groups}}),null);
    console.log('Live personal grants, revocations and teacher assigned-class boundaries persist without changing roles.');
  } finally {await mongoose.disconnect();await mongo.stop()}
}
run().catch(error=>{console.error(error);process.exitCode=1});
