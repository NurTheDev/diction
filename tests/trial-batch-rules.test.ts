import assert from 'node:assert/strict';
import {validWeeklySchedule,batchMatchesClass,trialBatchDates,validBatchTrialDates} from '../src/lib/leads/trial-batch-rules';
import {trialYearEnd} from '../src/lib/leads/trial-program-rules';
assert.equal(validWeeklySchedule([0,3],'16:00','17:30'),true);
for(const [days,start,end] of [[[], '16:00','17:30'],[[0,0],'16:00','17:30'],[[7],'16:00','17:30'],[[0],'18:00','17:30'],[[0],'16:00','16:00'],[[0],'24:00','25:00']] as const)
  assert.equal(validWeeklySchedule(days,start,end),false);
assert.equal(batchMatchesClass('9',{active:true,name:{bn:'নবম শ্রেণি',en:'Class 9'}}),true);
assert.equal(batchMatchesClass('8',{active:true,name:{bn:'নবম শ্রেণি',en:'Class 9'}}),false);
assert.equal(batchMatchesClass('9',{active:false,name:{bn:'নবম শ্রেণি',en:'Class 9'}}),false);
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
console.log('Regular batch trial: exact weekdays, class matching, 1–30 ordered dates and one-year horizon.');
