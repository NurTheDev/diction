import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DEFAULT_SUBJECT_PLAN,planSubjects,subjectKey} from '../src/lib/exams/subject-groups';
const source=(file:string)=>readFileSync(file,'utf8');
const en=JSON.parse(source('src/messages/en.json')).pages;
const bn=JSON.parse(source('src/messages/bn.json')).pages;
for(const pages of [en,bn]){
  assert.equal(pages.subjects.length,5,'the existing course / sheet taxonomy is unchanged');
}
const home=source('src/app/[locale]/page.tsx');
// Every subject of the center's own list is on the front page, once, with words in both languages and its own icon.
const start=source('src/components/public/home-start.tsx'),keys=planSubjects(DEFAULT_SUBJECT_PLAN).map(subjectKey);
assert.equal(keys.length,18);assert.equal(new Set(keys).size,keys.length,'no subject twice');
for(const key of keys)for(const lang of ['bn','en'])assert(JSON.parse(source(`src/messages/${lang}.json`)).homeStart.subject[key],`${key} in ${lang}`);
for(const key of keys)assert.match(start,new RegExp(`\\b${key}: [A-Z]`),`${key} has an icon`);
assert.match(start,/subjectPlan\(\)/,'the list the owner edits, not a copy of it');
assert.match(home,/<HomeSubjects locale/);
assert.match(start,/aria-hidden=\{copy > 0/,'a screen reader hears each subject once');
assert.match(home,/className="home-subjects"/);
assert.doesNotMatch(home,/copy !== 0/);
const schedule=source('src/components/admin/leads/lead-schedule-form.tsx');
const scheduleCss=source('src/styles/admin/exams-results-core.css');
assert.match(schedule,/lead-edit-form lead-schedule-form/);
assert.match(schedule,/lead-schedule-preview/);
assert.match(scheduleCss,/\.lead-schedule-form \.lead-edit-grid\s*\{\s*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
assert.match(scheduleCss,/@media \(max-width: 700px\)\s*\{\s*\.lead-schedule-form \.lead-edit-grid/);
const payment=source('src/components/admin/money/center-daily-collection.tsx');
const paymentCss=source('src/styles/admin/daily-collection.css');
assert.match(payment,/<form className="daily-payment-form"/);
assert.match(payment,/<div className="daily-payment-details">[\s\S]*?receiptLabel[\s\S]*?dateLabel[\s\S]*?<\/div>/);
assert.match(paymentCss,/\.daily-entry \.daily-payment-form label\s*\{\s*display: grid/);
assert.match(paymentCss,/@media \(max-width: 760px\)\s*\{\s*\.daily-payment-details\s*\{\s*grid-template-columns: minmax\(0, 1fr\)/);
console.log('Screenshot UI: expanded subjects, responsive schedule controls and spaced cash-entry fields.');
