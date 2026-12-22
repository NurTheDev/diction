import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {preferredDigits} from '../src/lib/admin/digits';
import {classShiftText} from '../src/lib/classes/class-shared';
assert.equal(preferredDigits(undefined,'en'),'en');
assert.equal(preferredDigits(undefined,'bn'),'bn');
assert.equal(preferredDigits('bn','en'),'bn','saved preference overrides English page');
assert.equal(preferredDigits('en','bn'),'en','saved preference overrides Bangla page');
assert.equal(preferredDigits(undefined,undefined),'bn','failure retains the old default');
assert.equal(preferredDigits('invalid','en'),'en','unrecognized cookie cannot force Bangla on English page');
const source=readFileSync('src/lib/admin/digits.ts','utf8');
assert.ok(source.includes('await getLocale()')&&source.includes("catch{return 'bn'}"));
const english={morning:'Morning',day:'Day',evening:'Evening'};
assert.equal(classShiftText({shift:'বিকাল',shifts:['day','evening']},english),'Day, Evening');
assert.equal(classShiftText({shift:'বিকাল'},english),'বিকাল','legacy free word is not rewritten');
assert.equal(classShiftText({shift:'morning'},english),'Morning');
assert.equal(classShiftText({shift:''},english),'');
for(const form of ['center-forms','center-student-list','center-import-commit','center-workbook-review','monthly-evaluation-card']){
  assert.ok(readFileSync(`src/components/admin/${form}.tsx`,'utf8').includes('classShiftText('),`${form} translates saved shift keys`);
}
console.log('Dashboard digits: explicit preference wins; otherwise page language; class shifts use translated keys and preserve free words.');
