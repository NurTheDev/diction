import assert from 'node:assert/strict';
import {signPublishApproval,verifyPublishApproval,type PublishApproval} from '../src/lib/exams/publish-sms-approval';

const secret='test-only-private-key';
const now=1_780_000_000_000;
const exam='123456789012345678901234',actor='223456789012345678901234';
const group='323456789012345678901234',other='423456789012345678901234';
const classes=[group,other];
const approval=`${now+120_000}.${'a'.repeat(64)}`;
const payload:PublishApproval={exam,actor,expires:now+120_000,classGroups:classes,classes:[
  {classGroup:group,requestId:'12345678-1234-1234-1234-123456789012',approval},
  {classGroup:other,requestId:'22345678-1234-1234-1234-123456789012',approval},
]};
const token=signPublishApproval(payload,secret);
assert.deepEqual(verifyPublishApproval(token,secret,exam,actor,classes,now),payload);
assert.equal(verifyPublishApproval(token,secret,exam,actor,classes,now+120_001),null,'expired quote');
assert.equal(verifyPublishApproval(token,secret,other,actor,classes,now),null,'other exam');
assert.equal(verifyPublishApproval(token,secret,exam,other,classes,now),null,'other operator');
assert.equal(verifyPublishApproval(token,secret,exam,actor,[other,group],now),null,'reordered classes');
assert.equal(verifyPublishApproval(token,secret,exam,actor,[group],now),null,'partial exam coverage');
const subset={...payload,classes:[payload.classes[0]]};
assert.deepEqual(verifyPublishApproval(signPublishApproval(subset,secret),secret,exam,actor,classes,now),subset,
  'a class with no sendable recipient can be omitted, but the envelope still binds all exam classes');
assert.equal(verifyPublishApproval(token,'wrong-key',exam,actor,classes,now),null);
assert.equal(verifyPublishApproval(`${token.slice(0,-1)}${token.endsWith('a')?'b':'a'}`,secret,exam,actor,classes,now),null,'tampered signature');
assert.equal(verifyPublishApproval('',secret,exam,actor,classes,now),null,'absent approval');
assert.throws(()=>signPublishApproval({...payload,classes:[payload.classes[0],payload.classes[0]]},secret),/INVALID_APPROVAL/);
console.log('Publish SMS envelope: actor, exam, exact classes, expiry, tamper and replay guarded.');
