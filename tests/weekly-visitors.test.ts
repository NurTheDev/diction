import assert from 'node:assert/strict';
import {lastCompletedVisitorWeek,visitorWeek,summarizeVisitorWeek} from '../src/lib/leads/weekly-report';
assert.deepEqual(lastCompletedVisitorWeek(new Date('2026-12-04T17:59:00Z')),{start:'2026-11-21',end:'2026-11-27'},'Friday night Dhaka still has an incomplete week');
assert.deepEqual(lastCompletedVisitorWeek(new Date('2026-12-04T18:00:00Z')),{start:'2026-11-28',end:'2026-12-04'},'Saturday midnight Dhaka opens the completed Sat–Fri week');
assert.deepEqual(lastCompletedVisitorWeek(new Date('2026-12-06T00:00:00Z')),{start:'2026-11-28',end:'2026-12-04'});
const now=new Date('2026-12-06T00:00:00Z');
assert.deepEqual(visitorWeek('2026-11-28',now),{start:'2026-11-28',end:'2026-12-04'});
for(const invalid of ['2026-12-05','2026-11-29','2026-02-31','today','2026-12-12'])assert.equal(visitorWeek(invalid,now),null);
const report=summarizeVisitorWeek([{source:'referral'},{source:'referral'},{source:'facebook'},{source:'walk_in'}],
 [{source:'walk_in'},{source:'walk_in'},{source:'referral'},{source:'other'}]);
assert.deepEqual([report.newVisitors,report.admitted,report.best],[4,4,'walk_in'],'rank by confirmed admission count, not new cohort size');
assert.deepEqual(report.rows[0],{source:'walk_in',newVisitors:1,admitted:2});
assert.equal(summarizeVisitorWeek([],[]).best,null);
console.log('Weekly visitors: closed Dhaka Saturday–Friday window across month boundary, valid previous weeks, raw confirmed admission source ranking independent of arrival cohort.');
