import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {FREE_TIME_CHOICES,hasFreeTime,toggleFreeTime} from '../src/lib/teachers/free-time-buttons';
assert.deepEqual(FREE_TIME_CHOICES,['Full Time','Flexible','After 3:00 PM','Morning','Day','Evening','Night','Weekdays','Weekends']);
assert.equal(toggleFreeTime('','Full Time'),'Full Time');
assert.equal(toggleFreeTime('Custom time','Flexible'),'Custom time, Flexible');
assert.equal(toggleFreeTime('Morning, Custom time','Morning'),'Custom time');
assert.equal(toggleFreeTime('morning','Morning'),'');
assert.equal(hasFreeTime('Weekdays, Weekends','Weekends'),true);
for(const locale of ['bn','en']){
  const catalog=JSON.parse(readFileSync(`src/messages/${locale}.json`,'utf8'));
  assert.equal(Object.keys(catalog.teacherCvs.fields.freeTimeChoices).length,9);
}
const source=readFileSync('src/components/admin/site/teacher-cvs-ui.tsx','utf8');
assert.ok(source.includes('setAvailabilityText(current=>toggleFreeTime(current,choice))'));
assert.ok(source.includes('aria-pressed={hasFreeTime(availabilityText,choice)}'));
console.log('CV free-time shortcuts: eight choices, additive/removable, arbitrary text stays editable.');
