import assert from 'node:assert/strict';
import {cleanMarks,missedRolls,monthTotals,rollDayAllowed,TEACHER_BACK_DAYS} from '../src/lib/attendance/rules';

// 1. Which days may be marked.
assert.equal(rollDayAllowed('2026-12-16','2026-12-16','teacher'),true,'today');
assert.equal(rollDayAllowed('2026-12-17','2026-12-16','admin'),false,'never the future');
assert.equal(rollDayAllowed('2026-12-09','2026-12-16','teacher'),true,`a teacher may correct ${TEACHER_BACK_DAYS} days back`);
assert.equal(rollDayAllowed('2026-12-08','2026-12-16','teacher'),false,'but not further');
assert.equal(rollDayAllowed('2026-11-01','2026-12-16','staff'),true,'the office corrects the term');
assert.equal(rollDayAllowed('2026-02-31','2026-03-05','admin'),false,'31 February is not a day');
assert.equal(rollDayAllowed('16/12/2026','2026-12-16','admin'),false,'only ISO days');
assert.equal(rollDayAllowed('2026-01-02','2025-12-30','admin'),false,'across a year end the future is still refused');
assert.equal(rollDayAllowed('2025-12-30','2026-01-02','teacher'),true,'and the past still counts days, not months');

// 2. A sheet keeps only real students and statuses, one mark each, the last tap winning.
const allowed=new Set(['a','b']);
assert.deepEqual(cleanMarks([{student:'a',status:'present'},{student:'x',status:'present'},{student:'b',status:'sleeping'},{student:'a',status:'late'}],allowed),
  [{student:'a',status:'late'}],'strangers and unknown statuses are dropped');

// 3. A month from the rolls.
const rolls=[{marks:[{student:'a',status:'present'},{student:'b',status:'absent'}]},{marks:[{student:'a',status:'late'}]},{marks:[{student:'a',status:'absent'},{student:'b',status:'present'}]}];
assert.deepEqual(monthTotals(rolls,'a'),{daysHeld:3,daysAttended:2},'late counts as attended');
assert.deepEqual(monthTotals(rolls,'b'),{daysHeld:2,daysAttended:1},'a day without this student is not held for them');
assert.deepEqual(monthTotals(rolls,'c'),{daysHeld:null,daysAttended:null},'nothing recorded stays "not entered", not 0 of 0');
console.log('Attendance rules: today and the role window only, no future or impossible days; strangers and unknown statuses dropped with the last tap winning; month totals count only days the student was on the roll, late as attended, and nothing recorded stays unknown.');

// 4. A roll nobody took (24 December 2026 is a Thursday; Friday 18 December is the weekly day off).
const roll=(classGroup:string,...days:string[])=>days.map(day=>({classGroup,day}));
const none=new Map<string,{offDays:number[];holidays:string[]}>();
assert.deepEqual(missedRolls('2026-12-24',roll('a','2026-12-16','2026-12-15'),none),[{classGroup:'a',day:'2026-12-22'},{classGroup:'a',day:'2026-12-23'}],'the same weekday a week earlier had a roll; oldest first');
assert.deepEqual(missedRolls('2026-12-24',roll('a','2026-12-09','2026-12-23'),none),[],'taken yesterday: nothing is missing');
assert.deepEqual(missedRolls('2026-12-24',roll('a','2026-12-09'),none),[{classGroup:'a',day:'2026-12-23'}],'two weeks back also shows the class meets that day');
assert.deepEqual(missedRolls('2026-12-24',roll('a','2026-12-17'),none),[],'today is not late yet');
assert.deepEqual(missedRolls('2026-12-24',roll('a','2026-12-16','2026-12-15'),new Map([['a',{offDays:[2],holidays:['2026-12-23']}]])),[],'a day off and a holiday are not missed rolls');
console.log('Missed rolls: only a weekday the class really meets, never a day off, a holiday or today.');

// 5. The roll form (found in a browser run): a save bumps the revision, so it must not be in the form's key
// (the form remounted and the "Saved" line vanished), and the form must not be reset after its action (React
// clears a form passed as `action=`, so a second save in a row posted no marks).
import {readFileSync} from 'node:fs';
const page=readFileSync(new URL('../src/components/attendance/roll-page.tsx',import.meta.url),'utf8');
const form=readFileSync(new URL('../src/components/attendance/roll-call.tsx',import.meta.url),'utf8');
assert.match(page,/key=\{`\$\{classId\}:\$\{day\}`\}/,'the roll form is keyed by class and day only');
assert.doesNotMatch(form,/action=\{action\}/,'the roll form is not reset by React after a save');
assert.match(form,/startTransition\(\(\) => action\(data\)\)/,'the roll form submits through a transition');
console.log('Attendance form: one save after another keeps the marks and shows the saved line.');
