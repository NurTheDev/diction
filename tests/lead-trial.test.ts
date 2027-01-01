import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {MAX_TRIAL_DAYS,validTrialDates,positiveFeedback,trialReviewDue,isOpenTrial,nextClassDays} from '../src/lib/leads/trial-program-rules';
import {validBatchTrialDates,validWeeklySchedule} from '../src/lib/leads/trial-batch-rules';
import {classKeyOfGroup,matchClasses} from '../src/lib/classes/class-catalog';
import {LeadTrial} from '../src/models/LeadTrial';
import {Lead} from '../src/models/Lead';
import {handoffBlock} from '../src/lib/leads/lead-handoff';
import {readFileSync} from 'node:fs';

const dates=['2026-12-07','2026-12-09','2026-12-11'];
assert.equal(validTrialDates(dates,'2026-12-06'),true);
assert.equal(validTrialDates([dates[0]],'2026-12-06'),true,'a teacher may choose a one-day trial');
assert.equal(validTrialDates([...dates,'2026-12-12'],'2026-12-06'),true,'a four-day trial is valid, not only three or five');
assert.equal(validTrialDates([...dates,'2026-12-12','2026-12-14'],'2026-12-06'),true);
const longDates=Array.from({length:MAX_TRIAL_DAYS},(_,i)=>new Date(Date.UTC(2026,11,7+i)).toISOString().slice(0,10));
assert.equal(validTrialDates(longDates,'2026-12-06'),true);
for(const invalid of [[],[...longDates,'2027-01-06'],[dates[0],dates[0],dates[1]],dates.toReversed(),['2026-02-30',...dates.slice(1)],['2026-12-05',...dates.slice(1)]])
  assert.equal(validTrialDates(invalid,'2026-12-06'),false,`bad dates: ${invalid}`);
const pending=dates.map(date=>({date,present:null,staffFeedback:null,selfFeedback:null}));
assert.equal(positiveFeedback(pending),false);
const accepted=[{date:dates[0],present:true,staffFeedback:{liked:false},selfFeedback:null},{date:dates[1],present:false,staffFeedback:null,selfFeedback:null},{date:dates[2],present:true,staffFeedback:null,selfFeedback:{liked:true}}];
assert.equal(positiveFeedback(accepted),true,'the last attended day decides');
assert.equal(positiveFeedback([{...accepted[0],staffFeedback:{liked:true}},accepted[1],{...accepted[2],selfFeedback:{liked:false}}]),false,'an earlier good day cannot erase a negative final answer');
assert.equal(positiveFeedback([{...accepted[2],staffFeedback:{liked:true},selfFeedback:{liked:false}}]),false,'the family answer wins over staff when both replied');
assert.equal(positiveFeedback([accepted[0],accepted[1],{...accepted[2],present:false}]),false,
  'a positive answer on a day corrected to absent no longer counts');
assert.deepEqual(['active','ready','declined','enrolled'].map(isOpenTrial),[true,true,false,false],'an old "ready" trial is still a running trial; a closed one is not');
/* Dates filled in for staff. 2026-12-22 is a Tuesday. */
assert.deepEqual(nextClassDays({from:'2026-12-23',count:3,offDays:[5]}),['2026-12-23','2026-12-24','2026-12-26'],'Friday is skipped');
assert.deepEqual(nextClassDays({from:'2026-12-23',count:3,offDays:[5],holidays:['2026-12-24']}),['2026-12-23','2026-12-26','2026-12-27'],'a holiday is skipped');
assert.deepEqual(nextClassDays({from:'2026-12-22',count:3,weekdays:[0,3]}),['2026-12-23','2026-12-27','2026-12-30'],'a batch meets on its own weekdays');
assert.deepEqual(nextClassDays({from:'2026-12-30',count:3,offDays:[5]}),['2026-12-30','2026-12-31','2027-01-02'],'the dates cross New Year');
assert.deepEqual(nextClassDays({from:'2026-12-22',count:3,offDays:[0,1,2,3,4,5,6]}),[],'a routine with no class day ends, it does not search forever');
const trial=new LeadTrial({lead:new mongoose.Types.ObjectId(),classGroup:new mongoose.Types.ObjectId(),createdBy:new mongoose.Types.ObjectId(),days:dates.map(date=>({date,present:null}))});
assert.equal(trial.validateSync(),undefined,'three-day plan is valid in the stored model');
trial.days.push({date:'2026-12-13'});
assert.equal(trial.validateSync(),undefined,'a four-day plan is valid at the model boundary too');
trial.days=[];
assert.ok(trial.validateSync(),'a trial needs at least one day');
trial.days=longDates.concat('2027-01-06').map(date=>({date,present:null}));
assert.ok(trial.validateSync(),'the model also bounds unreasonably long plans');
assert.equal(trialReviewDue([{date:'2026-12-10'}],'2026-12-09'),false);
assert.equal(trialReviewDue([{date:'2026-12-10'}],'2026-12-10'),false,'do not prompt before the final day has ended');
assert.equal(trialReviewDue([{date:'2026-12-10'}],'2026-12-11'),true,'Overview reminder begins the morning after the final class date');
const groups=[{id:'a',name:{bn:'নবম শ্রেণি',en:'Class 9'},year:2026},{id:'b',name:{bn:'অষ্টম শ্রেণি',en:'Class 8'},year:2026}];
const now=new Date('2026-12-06T06:00:00Z');
assert.deepEqual(matchClasses('9',groups,now).map(group=>group.id),['a'],'the visitor’s class selects its only running class');
assert.deepEqual(matchClasses('9',[...groups,{id:'c',name:{bn:'নবম শ্রেণি',en:'Class 9'},year:2026}],now).map(group=>group.id),['a','c'],'several matching classes need a staff choice');
assert.deepEqual(matchClasses('',groups,now),[],'a missing visitor class is never guessed');
assert.equal(classKeyOfGroup({id:'x',name:{bn:'Class 9 (A)',en:'Class 10'},year:2026},now),null,'contradictory class names are never auto-matched');
assert.equal(classKeyOfGroup({id:'x',name:{bn:'Class 9',en:'Class 10'},year:2026},now),'c9','but a plain Bangla name is what everybody reads: it decides, and the site corrects the English one');
assert.equal(LeadTrial.schema.path('deletedAt'),undefined,'trial history cannot be binned separately from its visitor');
assert.ok(Lead.schema.path('trialProgram'),'visitor keeps a durable trial reference even after status changes');
for(const kind of ['admission','trial'] as const)assert.equal(handoffBlock({admission:null,trialBooking:null,trialProgram:'active-plan',phones:[{normalized:'01712345678',original:'01712345678'}]},kind)?.code,'TRIAL_PROGRAM',
  'the old hand-offs cannot bypass a live multi-day program; Admit is the way through');
const closedPlan={admission:null,trialBooking:null,trialProgram:'closed-plan',trialOpen:false,phones:[{normalized:'01712345678',original:'01712345678'}]};
assert.equal(handoffBlock(closedPlan,'admission'),null,'a declined trial never blocks an admission');
assert.equal(handoffBlock(closedPlan,'trial')?.code,'TRIAL_PROGRAM','a closed trial is opened again, not booked twice');
const trialAction=readFileSync('src/actions/lead-trial.ts','utf8');
assert.ok(trialAction.includes("'days.$.present':presence==='yes'")&&!trialAction.includes("patch['days.$.selfFeedback']=null"),
  'correcting attendance never erases guardian feedback');
const program=readFileSync('src/lib/leads/trial-program.ts','utf8');
assert.ok(trialAction.includes('await startTrial({')&&program.includes('CenterClassGroup.exists({_id:input.classGroup,active:true})')&&program.includes('Batch.find({classGroup:input.classGroup,active:true')&&program.includes('validBatchTrialDates(input.days,batch.trialWeekdays!,today)'),
  'staff-selected centre class and dates must match the active regular batch on the server');
// A batch keeps the grade it was saved with; "SSC 2028" is class 9 in 2026 and class 10 in 2027.
const acrossNewYear=['2026-12-30','2027-01-03'],ssc2028={active:true,grade:'9',trialWeekdays:[0,3],trialStart:'16:00',trialEnd:'17:30'};
assert.ok(validWeeklySchedule(ssc2028.trialWeekdays,ssc2028.trialStart,ssc2028.trialEnd)&&validBatchTrialDates(acrossNewYear,ssc2028.trialWeekdays,'2026-12-28')&&validBatchTrialDates([acrossNewYear[1]],ssc2028.trialWeekdays,'2027-01-01'),
  'a batch linked to SSC 2028 accepts December 2026 and January 2027 dates');
const trialPage=readFileSync('src/app/[locale]/admin/leads/[id]/trial/page.tsx','utf8');
assert.ok(!/grade\b/.test(trialAction+program)&&!trialPage.includes('batch.grade'),'the linked class decides; no grade is compared, so New Year cannot refuse the batch');
const trialForm=readFileSync('src/components/admin/leads/trial-start.tsx','utf8');
assert.ok(trialForm.includes('name="classGroup"')&&trialForm.includes('name="batch"')&&trialForm.includes('max={MAX_TRIAL_DAYS}')&&trialForm.includes('useState(DEFAULT_TRIAL_DAYS)')&&trialForm.includes("suggested.length===1?suggested[0]:''"),
  'the class is chosen for staff only when exactly one fits; three days are filled in and at most 30 allowed');
const funnel=readFileSync('src/lib/leads/funnel.ts','utf8');
assert.ok(funnel.includes("hasReference('trialProgram')"),'visitor-to-trial funnel keeps multi-day trials after admission');
const visitorMenu=readFileSync('src/components/admin/leads/visitors-row.tsx','utf8');
assert.ok(visitorMenu.includes('data-more-trial')&&visitorMenu.includes('href={`/admin/leads/${row.id}/trial`}'),
  'multi-day trial is reachable directly from each visitor row, not buried in the detail drawer');
const imperativeCalls=[...visitorMenu.matchAll(/\b(?:action|liftAction|statusAction|followAction)\((?:form|all\()/g)];
const transitionedCalls=[...visitorMenu.matchAll(/startTransition\(\(\) => (?:action|liftAction|statusAction|followAction)\((?:form|all\()/g)];
assert.equal(transitionedCalls.length,imperativeCalls.length,'visitor row status, follow-up and bulk actions dispatch within a React transition');
const enrollment=readFileSync('src/actions/center-students.ts','utf8');
assert.ok(enrollment.includes("sourceLead?await getFeaturePermission('students','write'):await requireAdmin()")&&enrollment.includes("['admin','superadmin','staff'].includes(admin.role)"),
  'general enrollment stays admin-only; staff needs an explicit Students write grant and an open visitor trial');
assert.ok(enrollment.includes("LeadTrial.updateOne({_id:trialId,lead:sourceLead,student:null,status:{$in:OPEN_TRIAL}}")&&enrollment.includes('Lead.updateOne(trialId?{_id:sourceLead,student:null,trialProgram:trialId}:free'),
  'student, login, visitor and trial are linked inside the existing enrollment transaction');
assert.ok(enrollment.includes('if(batch)await Student.create([{user:account._id,grade:batch.grade')&&enrollment.includes('batches:[batch._id]'),
  'admission adds a teaching student to exactly one batch in the same transaction');
const overview=readFileSync('src/app/[locale]/admin/page.tsx','utf8');
assert.equal(overview.split('<TrialReviewNotice digits=').length-1,2,'staff and admin Overviews both remind the team after the final class day');
console.log('Trial program: batch-linked visits, safe visitor-class matching, due reminders, daily feedback and transactional enrollment guards.');
