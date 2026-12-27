/**
 * Roadmap #44 · portal learner merge rules.
 *
 * Proves without a database:
 *   - a centre class schedule prints localized shift keys, stored Bangla shift labels and the
 *     owner's free-text shift exactly as written, plus its room;
 *   - the portal reader resolves identity through `portalResultStudents` and reads centre
 *     class/attendance only, with legacy reads kept as the fallback and nothing deleted;
 *   - the portal pages go through the merged reader, and the learner grade box formats numbers
 *     without turning a text level into NaN.
 */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {classScheduleText,SAVED_SHIFT_WORDS} from '../src/lib/classes/class-shared';
import bn from '../src/messages/bn.json';
import en from '../src/messages/en.json';

const enLabels={morning:en.classAdmin.shiftMorning,day:en.classAdmin.shiftDay,evening:en.classAdmin.shiftEvening,night:en.classAdmin.shiftNight,room:en.classAdmin.room};
const bnLabels={morning:bn.classAdmin.shiftMorning,day:bn.classAdmin.shiftDay,evening:bn.classAdmin.shiftEvening,night:bn.classAdmin.shiftNight,room:bn.classAdmin.room};
const bnShiftLabels=SAVED_SHIFT_WORDS;

assert.equal(
  classScheduleText({shifts:['morning','evening'],shift:'',room:'201'},enLabels,bnShiftLabels),
  'Morning, Afternoon · Room 201',
  'canonical shift keys localize and join the room',
);
assert.equal(
  classScheduleText({shifts:['morning','evening'],shift:'',room:'201'},bnLabels,bnShiftLabels),
  'সকাল, বিকাল · রুম 201',
  'Bangla catalog labels render the same class in Bangla',
);
assert.equal(
  classScheduleText({shifts:[],shift:'morning',room:''},enLabels,bnShiftLabels),
  'Morning',
  'legacy single shift key still localizes',
);
assert.equal(
  classScheduleText({shifts:[],shift:bn.classAdmin.shiftDay,room:''},enLabels,bnShiftLabels),
  'Noon',
  'a stored Bangla shift label maps to the English catalog word on an English screen',
);
assert.equal(
  classScheduleText({shifts:[],shift:'প্রভাতী',room:'১২'},enLabels,bnShiftLabels),
  'প্রভাতী · Room ১২',
  "the owner's own shift word is shown as written",
);
assert.equal(
  classScheduleText({shifts:[],shift:'',room:'Lab 2'},enLabels,bnShiftLabels),
  'Room Lab 2',
  'a room alone is still a schedule answer',
);
assert.equal(classScheduleText({shifts:[],shift:'',room:''},enLabels,bnShiftLabels),'');
assert.equal(classScheduleText({},enLabels),'');

const read=(file:string)=>readFileSync(file,'utf8');
const reader=read('src/lib/academic-read.ts');
assert.equal((reader.match(/portalResultStudents\(/g)||[]).length,1,'one identity rule: portalResultStudents');
assert.match(reader,/CenterStudent\.find\(\{_id:\{\$in:ids\},status:\{\$ne:'removed'\}\}\)/);
assert.match(reader,/\$match:\{'marks\.student':doc\._id\}/,'attendance comes from the marked student\'s rolls');
assert.match(reader,/CenterAttendance\.aggregate/);
assert.match(reader,/CenterClassGroup\.find/);
assert.match(reader,/\$sort:\{day:-1,createdAt:-1\}/,'recent rolls newest first');
assert.match(reader,/rows\.slice\(0,20\)/,'the attendance table lists the latest 20 rolls');
assert.match(reader,/Student\.findOne\(\{user:user\.id\}\)/,'legacy student fallback');
assert.match(reader,/Student\.find\(\{parent:user\.id\}\)\.limit\(50\)/,'legacy parent fallback');
assert.match(reader,/return Promise\.all\(profiles\.map\(profile=>learnerView\(profile,locale,today\)\)\)/);
assert.doesNotMatch(reader,/\b(deleteMany|deleteOne|findOneAndDelete)\b/,'the reader never deletes legacy data');
assert.doesNotMatch(reader,/\bExam\.find\b/, 'no retired batch-exam read');

const dashboard=read('src/app/[locale]/dashboard/page.tsx');
assert.match(dashboard,/portalLearnerViews\(/);
assert.doesNotMatch(dashboard,/from\("@\/models\/Academic"\)/,'student portal no longer reads legacy Student directly');
const parent=read('src/app/[locale]/parent/page.tsx');
assert.match(parent,/portalLearnerViews\(/);
assert.doesNotMatch(parent,/from '@\/models\/Academic'/,'parent portal no longer reads legacy Student directly');

const learner=read('src/components/portal/learner.tsx');
assert.doesNotMatch(learner,/number\(Number\(view\.grade\)\)/,'a non-numeric grade can no longer render NaN');
assert.match(learner,/grade = view\.grade\.trim\(\)/);
assert.match(learner,/\^\\d\+\(\?:\\\.\\d\+\)\?\$/,'numeric grades keep locale formatting; text grades stay verbatim');
assert.match(learner,/grade === "—"/,'preview placeholder preserved');

for(const key of ['shiftMorning','shiftDay','shiftEvening','room'] as const){
  assert.ok(bn.classAdmin[key]?.trim() && en.classAdmin[key]?.trim(),`classAdmin.${key} in both catalogs`);
}

console.log('portal merge: localized centre schedule, one identity rule, centre-first reader, legacy fallback and text-grade rendering verified.');
