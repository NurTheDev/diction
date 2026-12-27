import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=(file:string)=>readFileSync(file,'utf8');
const en=JSON.parse(source('src/messages/en.json')).pages;
const bn=JSON.parse(source('src/messages/bn.json')).pages;
for(const pages of [en,bn]){
  assert.equal(pages.subjects.length,5,'the existing course / sheet taxonomy is unchanged');
  assert.equal(pages.subjectMarquee.length,12,'the homepage shows more than the original five categories');
  assert.equal(new Set(pages.subjectMarquee).size,pages.subjectMarquee.length,'avoid repeated subjects within one marquee circuit');
}
const home=source('src/app/[locale]/page.tsx');
assert.match(home,/p\.raw\("subjectMarquee"\)/);
assert.match(home,/className="home-subjects"/,'one still list, so no duplicate has to be hidden from a screen reader');
assert.doesNotMatch(home,/copy !== 0/);
const schedule=source('src/components/admin/lead-schedule-form.tsx');
const scheduleCss=source('src/styles/admin/exams-results-core.css');
assert.match(schedule,/lead-edit-form lead-schedule-form/);
assert.match(schedule,/lead-schedule-preview/);
assert.match(scheduleCss,/\.lead-schedule-form \.lead-edit-grid\s*\{\s*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
assert.match(scheduleCss,/@media \(max-width: 700px\)\s*\{\s*\.lead-schedule-form \.lead-edit-grid/);
const payment=source('src/components/admin/center-daily-collection.tsx');
const paymentCss=source('src/styles/admin/daily-collection.css');
assert.match(payment,/<form className="daily-payment-form"/);
assert.match(payment,/<div className="daily-payment-details">[\s\S]*?receiptLabel[\s\S]*?dateLabel[\s\S]*?<\/div>/);
assert.match(paymentCss,/\.daily-entry \.daily-payment-form label\s*\{\s*display: grid/);
assert.match(paymentCss,/@media \(max-width: 760px\)\s*\{\s*\.daily-payment-details\s*\{\s*grid-template-columns: minmax\(0, 1fr\)/);
console.log('Screenshot UI: expanded subjects, responsive schedule controls and spaced cash-entry fields.');
