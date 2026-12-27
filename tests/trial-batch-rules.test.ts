import assert from 'node:assert/strict';
import {validWeeklySchedule,trialBatchDates,validBatchTrialDates} from '../src/lib/leads/trial-batch-rules';
import {readFileSync} from 'node:fs';
import {gradeOfGroup} from '../src/lib/classes/class-catalog';
import {trialYearEnd} from '../src/lib/leads/trial-program-rules';
assert.equal(validWeeklySchedule([0,3],'16:00','17:30'),true);
for(const [days,start,end] of [[[], '16:00','17:30'],[[0,0],'16:00','17:30'],[[7],'16:00','17:30'],[[0],'18:00','17:30'],[[0],'16:00','16:00'],[[0],'24:00','25:00']] as const)
  assert.equal(validWeeklySchedule(days,start,end),false);
// The linked class is the truth: a closed class cannot be linked.
assert.equal(gradeOfGroup({id:'a',name:{bn:'নবম শ্রেণি',en:'Class 9'},year:2026}),9);
assert.equal(gradeOfGroup({id:'b',name:{bn:'SSC 2028',en:'SSC 2028'},year:2026}),9);
assert.equal(gradeOfGroup({id:'b',name:{bn:'SSC 2028',en:'SSC 2028'},year:2027}),10);
assert.equal(gradeOfGroup({id:'c',name:{bn:'স্পোকেন ইংলিশ',en:'Spoken'},year:2026}),null,'a custom class asks staff for a grade');
const academic=readFileSync('src/actions/academic.ts','utf8');
assert.ok(academic.includes('CenterClassGroup.exists({_id:id,active:true})')&&academic.includes('!await linkedClass(v.data.classGroup)'),
  'editing a batch refuses a closed class');
const today='2026-12-06';
assert.deepEqual(trialBatchDates([0,3],today,today,3),['2026-12-06','2026-12-09','2026-12-13']);
assert.equal(validBatchTrialDates(['2026-12-09','2026-12-13'],[0,3],today),true);
const latest=trialYearEnd(today);
assert.equal(trialYearEnd('2028-02-29'),'2029-02-28');
assert.equal(validBatchTrialDates([latest],[new Date(`${latest}T00:00:00Z`).getUTCDay()],today),true);
for(const dates of [[],['2026-12-07'],['2026-12-05'],['2026-02-30'],['2026-12-09','2026-12-09'],['2026-12-13','2026-12-09'],['2027-12-09'],Array.from({length:31},(_,i)=>new Date(Date.parse('2026-12-06T00:00:00Z')+i*86400000).toISOString().slice(0,10))])
  assert.equal(validBatchTrialDates(dates,[0,3],today),false,`invalid batch dates: ${dates}`);
assert.deepEqual(trialBatchDates([0],'2027-12-10',today),[]);
assert.equal(validBatchTrialDates(['2027-12-07'],[2],today),false,'366 days is beyond the one-year anniversary in a non-leap year');
console.log('Regular batch trial: exact weekdays, linked class, 1–30 ordered dates and one-year horizon.');
