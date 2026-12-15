import assert from 'node:assert/strict';
import {calculateStudentDues} from '../src/lib/center/dues';
import {applicableContact,dueContactState,validContactInput,validFollowUpDay} from '../src/lib/center/due-follow-up-rules';
import {phoneContactLinks} from '../src/lib/center/phone';
import {groupDueFollowUps,partitionDueCallingFamilies,type DueFollowUpBoardPerson} from '../src/lib/center/due-follow-ups';

const today='2026-05-11',now=new Date('2026-05-11T03:00:00Z');
const due=calculateStudentDues({status:'active',startMonth:{year:2026,month:3},
  feeHistory:[{effectiveFrom:{year:2026,month:3},amount:500}],holds:[],
  payments:{'2026-03':200,'2026-04':500,'2026-05':500},waivers:new Set()},now,10);
assert.equal(due.total,300,'partial payment leaves only the live difference');
assert.deepEqual(due.months.map(x=>x.month),[3]);
const contact={months:['2026-03'],nextDay:today};
assert.equal(dueContactState(due.months,contact,today),'today');
assert.equal(dueContactState(due.months,{...contact,nextDay:'2026-05-10'},today),'overdue');
assert.equal(dueContactState(due.months,{...contact,nextDay:'2026-05-12'},today),'scheduled');
assert.equal(applicableContact(due.months,{months:['2026-04']}),false,'a newly incurred debt must not inherit an older cleared reminder');
assert.equal(dueContactState(due.months,{months:['2026-04'],nextDay:'2026-05-10'},today),'new');
assert.equal(applicableContact([],contact),false,'payment or waiver removes a live reminder without deleting its history');
const held=calculateStudentDues({status:'on_hold',startMonth:{year:2026,month:3},
  feeHistory:[{effectiveFrom:{year:2026,month:3},amount:500}],holds:[{start:{year:2026,month:5}}],
  payments:{},waivers:new Set()},now,10);
assert.deepEqual(held.months.map(x=>x.month),[3,4],'held students retain only pre-hold dues for staff');
assert.equal(applicableContact(held.months,contact),true);
const cleared=calculateStudentDues({status:'active',startMonth:{year:2026,month:3},
  feeHistory:[{effectiveFrom:{year:2026,month:3},amount:500}],holds:[],
  payments:{'2026-03':500,'2026-04':500},waivers:new Set(['2026-05'])},now,10);
assert.equal(cleared.total,0);assert.equal(applicableContact(cleared.months,contact),false);
assert.equal(validFollowUpDay('2026-05-12',today),true);
for(const invalid of [today,'2026-05-10','2026-02-30','2027-12-01','not-a-day'])assert.equal(validFollowUpDay(invalid,today),false,invalid);
assert.equal(validContactInput('disputed','2026-05-12','',today),false,'a dispute needs a reason');
assert.equal(validContactInput('disputed','2026-05-12','wrong amount',today),true);
assert.equal(validContactInput('paid','2026-05-12','',today),false,'a contact note cannot claim a payment');
assert.deepEqual(phoneContactLinks('০১৭ ১২৩৪৫৬৭৮'),{tel:'tel:01712345678',whatsapp:'https://wa.me/8801712345678'},
  'manual links normalize Bangla digits, and WhatsApp uses the international number without sending text');
assert.equal(phoneContactLinks(''),null);
assert.equal(phoneContactLinks('01712345678?text=fee'),null,'invalid stored text cannot become a contact link');
const person=(id:string,guardianPhone:string,state:DueFollowUpBoardPerson['state']):DueFollowUpBoardPerson=>({
  id,name:id,studentId:id,guardianPhone,total:500,nextDay:state==='scheduled'?'2026-05-12':'',
  outcome:null,state,contact:null,
});
const families=groupDueFollowUps([person('a','01712345678','new'),person('b','+8801712345678','scheduled'),
  person('c','০১৭১২৩৪৫৬৭৮','today'),person('d','','new'),person('e','','new'),
  person('f','invalid','new'),person('g','invalid','new'),person('h','01811223344','scheduled')]);
assert.equal(families.length,5,'same valid number is one card; blank and invalid numbers never merge strangers');
const partition=partitionDueCallingFamilies(families);
assert.deepEqual(partition.callable.map(family=>family.members.map(member=>member.id)),[['c','a','b']],
  'only validated guardian numbers enter the calling queue');
assert.deepEqual(partition.needsPhone.map(family=>family.members[0].id).sort(),['d','e','f','g'],
  'each missing or unusable number stays a separate correction task');
assert.deepEqual(families[0].members.map(member=>member.id),['c','a','b'],'due students precede the scheduled sibling for context');
assert.equal(families[0].total,1500,'individual live dues add up without changing their ledgers');
assert.equal(families[0].dueCount,2,'the scheduled sibling does not inflate today\'s queue');
assert.ok(!families.some(family=>family.members.some(member=>member.id==='h')),
  'a number with only scheduled contacts stays off today\'s queue');
console.log('Due follow-ups: balances, holds, waivers, schedules, validation, safe manual links and shared-number grouping passed.');
