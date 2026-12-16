import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildBriefing} from '../src/lib/admin/briefing';

const quiet={intake:{pendingAdmissions:0,trialsToday:0,unreadMessages:0}};

// Nothing to do: nothing to say.
assert.deepEqual(buildBriefing(quiet),[]);
// A card that failed to read (undefined) adds nothing rather than a false "0".
assert.deepEqual(buildBriefing({...quiet,leads:undefined,tasks:undefined,sms:undefined}),[]);

// Ranking: broken promises before blockers before today's queue, whatever order the input arrives in.
const items=buildBriefing({
  intake:{pendingAdmissions:2,trialsToday:1,unreadMessages:4},
  owingStudents:30,
  examsAwaitingMarks:1,
  tasks:{overdue:1,blocked:2,reported:3},
  sms:{problems:0,lowBalance:true},
  leads:{overdue:5,dueToday:6},
  backupStale:true,
});
assert.deepEqual(items.map(i=>i.key),['leadsOverdue','tasksOverdue','smsLow','tasksBlocked','backup','leadsToday','trialsToday','admissions','tasksReported','marks','messages','dues']);
assert.equal(items[0].count,5);
assert.equal(items[0].tone,'urgent');
assert.equal(items[0].href,'/admin/leads?followUp=overdue');

// Every key has a sentence in both languages.
for(const locale of ['bn','en']){
  const t=JSON.parse(readFileSync(`src/messages/${locale}.json`,'utf8')).adminRedesign.briefing;
  for(const item of items)assert.equal(typeof t[item.key],'string',`${locale} briefing.${item.key}`);
  assert.equal(typeof t.smsProblems,'string');
}
console.log('briefing: ok');
