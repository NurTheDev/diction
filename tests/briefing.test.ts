import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildBriefing,buildFamilyBriefing,morningSummaryText,MORNING_SMS_MAX} from '../src/lib/admin/briefing';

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
const more=buildBriefing({...quiet,leads:{overdue:1,dueToday:1},absences:{count:1,href:'/a'},callbacks:2,atRisk:3,rolls:{count:2,href:'/admin/students/attendance?class=x&day=y'},jobs:1});
assert.deepEqual(more.map(i=>i.key),['leadsOverdue','callbacks','absences','atRisk','rolls','jobs','leadsToday']);
assert.equal(more.find(i=>i.key==='rolls')!.href,'/admin/students/attendance?class=x&day=y');
assert.deepEqual(buildBriefing({...quiet,callbacks:0,atRisk:0,rolls:{count:0,href:'/x'},jobs:0}),[]);
for(const locale of ['bn','en']){const t=JSON.parse(readFileSync(`src/messages/${locale}.json`,'utf8')).adminRedesign.briefing;for(const item of more)assert.equal(typeof t[item.key],'string',`${locale} briefing.${item.key}`)}
const moreSms=morningSummaryText(more,'2026-12-17');assert.ok(moreSms.length<=MORNING_SMS_MAX&&moreSms.includes('2 parents want a call'),moreSms);
// Yesterday's uncounted drawers are a warning, this month's missing salaries and rent a reminder; neither shows at zero.
const money=buildBriefing({...quiet,drawers:{count:2,href:'/admin/reports/daily?date=2026-12-31'},teacherPay:{count:4,href:'/admin/teacher-pay?tab=accounts'},expenses:3});
assert.deepEqual(money.map(i=>[i.key,i.tone,i.count,i.href]),[['drawers','warn',2,'/admin/reports/daily?date=2026-12-31'],['teacherPay','warn',4,'/admin/teacher-pay?tab=accounts'],['expenses','info',3,'/admin/reports/profit']]);
assert.deepEqual(buildBriefing({...quiet,drawers:{count:0,href:'/x'},teacherPay:{count:0,href:'/x'},expenses:0}),[]);
for(const locale of ['bn','en']){const t=JSON.parse(readFileSync(`src/messages/${locale}.json`,'utf8')).adminRedesign.briefing;for(const item of money)assert.equal(typeof t[item.key],'string',`${locale} briefing.${item.key}`)}
// Old public notices ask to be removed, and link to the list that shows only them. Ready-made content is said last, and only while some is left.
const site=buildBriefing({...quiet,oldNotices:3,starter:31,owingStudents:2});
assert.deepEqual(site.map(i=>[i.key,i.count,i.href]),[['oldNotices',3,'/admin/content?kind=notice&status=old'],['dues',2,'/admin/students/dues'],['starter',31,'/admin/content?kind=blog']]);
assert.deepEqual(buildBriefing({...quiet,oldNotices:0,starter:0}),[]);
for(const locale of ['bn','en']){const t=JSON.parse(readFileSync(`src/messages/${locale}.json`,'utf8')).adminRedesign.briefing;for(const item of site)assert.equal(typeof t[item.key],'string',`${locale} briefing.${item.key}`)}
console.log('briefing: ok');

// Student and parent homes: each points at its own portal's pages.
assert.deepEqual(buildFamilyBriefing({base:'/dashboard'}),[]);
const family=buildFamilyBriefing({base:'/parent',dueMonths:2,homework:4,examsSoon:1});
assert.deepEqual(family.map(i=>[i.key,i.href,i.count]),[['fees','/parent/fees',2],['homework','/parent/homework',4],['examsSoon','/parent/exam-routine',1]]);
assert.deepEqual(buildFamilyBriefing({base:'/dashboard',payByDay:10}).map(i=>[i.key,i.tone,i.count]),[['feeSoon','info',10]],'a fee that can still be paid in time is not a warning');
assert.equal(buildFamilyBriefing({base:'/dashboard',dueMonths:1})[0].href,'/dashboard/fees');

for(const locale of ['bn','en']){
  const t=JSON.parse(readFileSync(`src/messages/${locale}.json`,'utf8')).portalBriefing;
  for(const item of family)assert.equal(typeof t[item.key],'string',`${locale} portalBriefing.${item.key}`);
  for(const key of ['title','allClear','more','open','urgent','warn','info','duesTitle','duesLate','duesPayBy','feeSoon','duesClear','duesHint'])assert.equal(typeof t[key],'string',`${locale} portalBriefing.${key}`);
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
