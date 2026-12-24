import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildBriefing,buildFamilyBriefing,buildTeacherBriefing,morningSummaryText,MORNING_SMS_MAX} from '../src/lib/admin/briefing';

const quiet={intake:{pendingAdmissions:0,unreadMessages:0}};

// Nothing to do: nothing to say.
assert.deepEqual(buildBriefing(quiet),[]);
// A card that failed to read (undefined) adds nothing rather than a false "0".
assert.deepEqual(buildBriefing({...quiet,leads:undefined,tasks:undefined,sms:undefined}),[]);

// Ranking: broken promises before blockers before today's queue, whatever order the input arrives in.
const items=buildBriefing({
  intake:{pendingAdmissions:2,unreadMessages:4},
  owingStudents:30,
  examsAwaitingMarks:1,
  tasks:{overdue:1,blocked:2,reported:3},
  absences:{count:2,href:'/admin/today'},
  sms:{problems:0,lowBalance:true},
  leads:{overdue:5,dueToday:6},
  backupStale:true,
});
assert.deepEqual(items.map(i=>i.key),['leadsOverdue','tasksOverdue','absences','smsLow','tasksBlocked','backup','leadsToday','admissions','tasksReported','marks','messages','dues']);
assert.equal(items[0].count,5);
assert.equal(items[0].tone,'urgent');
assert.equal(items[0].href,'/admin/leads?followUp=overdue');

// Every key has a sentence in both languages.
for(const locale of ['bn','en']){
  const t=JSON.parse(readFileSync(`src/messages/${locale}.json`,'utf8')).adminRedesign.briefing;
  for(const item of items)assert.equal(typeof t[item.key],'string',`${locale} briefing.${item.key}`);
  assert.equal(typeof t.smsProblems,'string');
  assert.equal(typeof t.incomplete,'string',`${locale} says so when a count could not be read`);
}
// The lines nobody else shows: a parent's request is as urgent as a broken promise; zero says nothing.
const more=buildBriefing({...quiet,leads:{overdue:1,dueToday:1},absences:{count:1,href:'/a'},callbacks:2,atRisk:3,calls:1,rolls:{count:2,href:'/admin/students/attendance?class=x&day=y'},jobs:1});
assert.deepEqual(more.map(i=>i.key),['leadsOverdue','callbacks','absences','atRisk','calls','rolls','jobs','leadsToday']);
assert.equal(more.find(i=>i.key==='rolls')!.href,'/admin/students/attendance?class=x&day=y');
assert.deepEqual(buildBriefing({...quiet,callbacks:0,atRisk:0,calls:0,rolls:{count:0,href:'/x'},jobs:0}),[]);
for(const locale of ['bn','en']){const t=JSON.parse(readFileSync(`src/messages/${locale}.json`,'utf8')).adminRedesign.briefing;for(const item of more)assert.equal(typeof t[item.key],'string',`${locale} briefing.${item.key}`)}
const moreSms=morningSummaryText(more,'2026-12-17');assert.ok(moreSms.length<=MORNING_SMS_MAX&&moreSms.includes('2 parents want a call'),moreSms);
console.log('briefing: ok');

// Teacher home: marks first; a teacher who may not write marks (undefined) gets no marks line.
assert.deepEqual(buildTeacherBriefing({tasks:0,classesToday:0}),[]);
const teacher=buildTeacherBriefing({marks:2,tasks:1,classesToday:3,examsSoon:1});
assert.deepEqual(teacher.map(i=>i.key),['marks','tasksOverdue','classesToday','examsSoon']);
assert.equal(teacher[0].href,'/teacher/exams');
assert.deepEqual(buildTeacherBriefing({marks:undefined,tasks:0,classesToday:2}).map(i=>i.key),['classesToday']);

// Student and parent homes: each points at its own portal's pages.
assert.deepEqual(buildFamilyBriefing({base:'/dashboard'}),[]);
const family=buildFamilyBriefing({base:'/parent',dueMonths:2,examsSoon:1});
assert.deepEqual(family.map(i=>[i.key,i.href,i.count]),[['fees','/parent/fees',2],['examsSoon','/parent/exam-routine',1]]);
assert.equal(buildFamilyBriefing({base:'/dashboard',dueMonths:1})[0].href,'/dashboard/fees');

for(const locale of ['bn','en']){
  const t=JSON.parse(readFileSync(`src/messages/${locale}.json`,'utf8')).portalBriefing;
  for(const item of [...teacher,...family])assert.equal(typeof t[item.key],'string',`${locale} portalBriefing.${item.key}`);
  for(const key of ['title','allClear','more','open','urgent','warn','info','duesTitle','duesOwed','duesClear','duesHint'])assert.equal(typeof t[key],'string',`${locale} portalBriefing.${key}`);
}
console.log('portal briefing: ok');

// Morning SMS: same ranking as the dashboard, plain text, never over one 160-character unit.

assert.equal(morningSummaryText([],'2026-12-17'),'Diction 2026-12-17: all clear, nothing waiting.');
const sms=morningSummaryText(items,'2026-12-17');
assert.ok(sms.length<=MORNING_SMS_MAX,sms);
assert.ok(sms.startsWith('Diction 2026-12-17: 5 overdue calls, 1 overdue tasks, 2 absentees to call'),sms);
assert.match(sms,/\+\d+ more\.$/);
assert.ok(/^[\x20-\x7E]+$/.test(sms),'GSM-safe ASCII only');
console.log('morning summary: ok');
