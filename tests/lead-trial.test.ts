import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {validTrialDates,positiveFeedback,readyForEnrollment} from '../src/lib/leads/trial-program-rules';
import {LeadTrial} from '../src/models/LeadTrial';
import {Lead} from '../src/models/Lead';
import {handoffBlock} from '../src/lib/leads/lead-handoff';
import {readFileSync} from 'node:fs';

const dates=['2026-12-07','2026-12-09','2026-12-11'];
assert.equal(validTrialDates(dates,'2026-12-06'),true);
assert.equal(validTrialDates([...dates,'2026-12-12','2026-12-14'],'2026-12-06'),true);
for(const invalid of [[],dates.slice(0,2),[dates[0],dates[0],dates[1]],dates.toReversed(),['2026-02-30',...dates.slice(1)],['2026-12-05',...dates.slice(1)]])
  assert.equal(validTrialDates(invalid,'2026-12-06'),false,`bad dates: ${invalid}`);
const pending=dates.map(date=>({date,present:null,staffFeedback:null,selfFeedback:null}));
assert.equal(readyForEnrollment(pending,'2026-12-12'),false,'unmarked days do not admit');
assert.equal(positiveFeedback(pending),false);
const accepted=[{date:dates[0],present:true,staffFeedback:{liked:false},selfFeedback:null},{date:dates[1],present:false,staffFeedback:null,selfFeedback:null},{date:dates[2],present:true,staffFeedback:null,selfFeedback:{liked:true}}];
assert.equal(readyForEnrollment(accepted,'2026-12-12'),true,'all three days, with positive final feedback, permit staff to decide');
assert.equal(readyForEnrollment([{...accepted[0],staffFeedback:{liked:true}},accepted[1],{...accepted[2],selfFeedback:{liked:false}}],'2026-12-12'),false,'an earlier good day cannot erase a negative final answer');
assert.equal(positiveFeedback([{...accepted[2],staffFeedback:{liked:true},selfFeedback:{liked:false}}]),false,'the family answer wins over staff when both replied');
assert.equal(readyForEnrollment(accepted,'2026-12-10'),false,'future days cannot be marked complete');
assert.equal(readyForEnrollment(accepted.map(d=>({...d,selfFeedback:null})),'2026-12-12'),false,'no final positive opinion is not permission to enroll');
assert.equal(readyForEnrollment(accepted.map(d=>({...d,present:false})),'2026-12-12'),false,'absence cannot be treated as a positive review');
assert.equal(readyForEnrollment([accepted[0],accepted[1],{...accepted[2],present:false}],'2026-12-12'),false,
  'a historical positive answer on a day corrected to absent cannot authorize enrollment');
const trial=new LeadTrial({lead:new mongoose.Types.ObjectId(),classGroup:new mongoose.Types.ObjectId(),createdBy:new mongoose.Types.ObjectId(),days:dates.map(date=>({date,present:null}))});
assert.equal(trial.validateSync(),undefined,'three-day plan is valid in the stored model');
trial.days.push({date:'2026-12-13'});
assert.ok(trial.validateSync(),'four-day plans are rejected at the model boundary too');
assert.equal(LeadTrial.schema.path('deletedAt'),undefined,'trial history cannot be binned separately from its visitor');
assert.ok(Lead.schema.path('trialProgram'),'visitor keeps a durable trial reference even after status changes');
for(const kind of ['admission','trial'] as const)assert.equal(handoffBlock({admission:null,trialBooking:null,trialProgram:'active-plan',phones:[{normalized:'01712345678',original:'01712345678'}]},kind)?.code,'TRIAL_PROGRAM',
  'legacy hand-offs cannot bypass a live multi-day program and its enrollment confirmation');
const trialAction=readFileSync('src/actions/lead-trial.ts','utf8');
assert.ok(trialAction.includes("'days.$.present':presence==='yes'")&&!trialAction.includes("patch['days.$.selfFeedback']=null"),
  'correcting attendance never erases guardian feedback');
const funnel=readFileSync('src/lib/leads/funnel.ts','utf8');
assert.ok(funnel.includes("hasReference('trialProgram')"),'visitor-to-trial funnel keeps multi-day trials after admission');
const visitorMenu=readFileSync('src/components/admin/visitors-row.tsx','utf8');
assert.ok(visitorMenu.includes('data-more-multi-day-trial')&&visitorMenu.includes('href={`/admin/leads/${row.id}/trial`}'),
  'multi-day trial is reachable directly from each visitor row, not buried in the detail drawer');
const imperativeCalls=[...visitorMenu.matchAll(/\b(?:action|liftAction|statusAction|followAction)\((?:form|all\()/g)];
const transitionedCalls=[...visitorMenu.matchAll(/startTransition\(\(\) => (?:action|liftAction|statusAction|followAction)\((?:form|all\()/g)];
assert.equal(transitionedCalls.length,imperativeCalls.length,'visitor row status, follow-up and bulk actions dispatch within a React transition');
const enrollment=readFileSync('src/actions/center-students.ts','utf8');
assert.ok(enrollment.includes("sourceLead?await getFeaturePermission('students','write'):await requireAdmin()")&&enrollment.includes("['admin','superadmin','staff'].includes(admin.role)"),
  'general enrollment stays admin-only; staff needs an explicit Students write grant and a ready visitor trial');
assert.ok(enrollment.includes("LeadTrial.updateOne({_id:trialId,lead:sourceLead,status:'ready',student:null}")&&enrollment.includes('Lead.updateOne({_id:sourceLead,student:null,trialProgram:trialId}'),
  'student, login, visitor and trial are linked inside the existing enrollment transaction');
console.log('Trial program: exact 3/5 dated sessions, day-level evidence, positive decision gate and schema validity.');
