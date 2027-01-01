import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {preferredDigits} from '../src/lib/admin/digits';
import {readDay,typedDay,withSlash} from '../src/components/admin/list-dates';
import {classShiftText} from '../src/lib/classes/class-shared';
assert.equal(preferredDigits(undefined,'en'),'en');
assert.equal(preferredDigits(undefined,'bn'),'bn');
assert.equal(preferredDigits('bn','en'),'bn','saved preference overrides English page');
assert.equal(preferredDigits('en','bn'),'en','saved preference overrides Bangla page');
assert.equal(preferredDigits(undefined,undefined),'bn','failure retains the old default');
assert.equal(preferredDigits('invalid','en'),'en','unrecognized cookie cannot force Bangla on English page');
const source=readFileSync('src/lib/admin/digits.ts','utf8');
assert.ok(source.includes('await getLocale()')&&source.includes("catch{return 'bn'}"));
const english={morning:'Morning',day:'Noon',evening:'Afternoon',night:'Night'};
assert.equal(classShiftText({shift:'বিকাল',shifts:['day','evening']},english),'Noon, Afternoon');
assert.equal(classShiftText({shift:'',shifts:['night']},english),'Night');
assert.equal(classShiftText({shift:'সন্ধ্যা'},english),'বিকাল','the old evening word is shown as the afternoon');
assert.equal(classShiftText({shift:'বিকাল'},english),'বিকাল','legacy free word is not rewritten');
assert.equal(classShiftText({shift:'morning'},english),'Morning');
assert.equal(classShiftText({shift:''},english),'');
const enrolForm=readFileSync('src/components/admin/center-forms.tsx','utf8');
assert.ok(enrolForm.includes('shiftLabelsOf(classAdmin)')&&enrolForm.includes('shownShift(value)'),'the student form names every shift in the page language');
assert.doesNotMatch(readFileSync('src/components/admin/students/center-student-list.tsx','utf8'),/\bc\.shift/,'the class filter names the class only');
for(const form of ['center-import-commit','center-workbook-review']){
  assert.ok(readFileSync(`src/components/admin/data/${form}.tsx`,'utf8').includes('classShiftText('),`${form} translates saved shift keys`);
}
// A day typed by hand, in every way it is written at the desk.
const today='2026-12-27';
for(const text of ['31/12/2026','31-12-2026','31.12.2026','31 12 2026','31122026','31/12/26','31/12','৩১/১২/২০২৬','2026-12-31','31/12/2026/'])assert.equal(readDay(text,today),'2026-12-31',text);
for(const day of ['28','29','30','31'])assert.equal(readDay(`${day}/12`,today),`2026-12-${day}`,'the last days of a month');
assert.equal(readDay('1/2',today),'2026-02-01','day first, always');
assert.equal(readDay('5/1',today,today),'2027-01-05','a day that may not be past means the next one');
assert.equal(readDay('29/02/2028',today),'2028-02-29');
for(const text of ['','31','31/','31/02/2026','29/02/2027','32/12/2026','12/31/2026','abc','1/2/3/4'])assert.equal(readDay(text,today),null,`"${text}" is not a day`);
assert.equal(readDay(typedDay('2026-12-31','bn'),today),'2026-12-31','what the box shows can be typed again');
assert.deepEqual(['3','31','31/1','31/12','৩১','31/12/2'].map(withSlash),['3','31/','31/1','31/12/','৩১/','31/12/2']);
console.log('Dashboard digits: explicit preference wins; otherwise page language; class shifts use translated keys and preserve free words.');
