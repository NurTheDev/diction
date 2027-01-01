import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=(file:string)=>readFileSync(file,'utf8');
const staff=['admin/leads/leads-ui','admin/leads/lead-edit-form','admin/leads/lead-handoff',
  'admin/center-forms','admin/students/students-row'];
for(const file of staff){
  const source=read(`src/components/${file}.tsx`);
  assert.ok(source.includes('SuggestInput')&&source.includes('SCHOOLS')&&source.includes("loadSavedNames('school')"),
    `${file} offers built-in and saved schools`);
  assert.ok(!/<input\b(?=[^>]*name="school")/.test(source),`${file} has no unsuggested school input`);
}
const publicForm=read('src/components/forms/admission-form.tsx');
assert.ok(publicForm.includes("<SuggestInput items={SCHOOLS} id=\"school\" {...register('school')}/>"));
assert.ok(!publicForm.includes('loadSavedNames'),'public form never fetches private saved names');
assert.match(read('src/components/admin/suggest-input.tsx'),/typeof ref==='function'\)ref\(el\)/,
  'react-hook-form gets its input ref, not the outer wrapper');
console.log('School suggestion fields: staff saved names, public built-in names only, all original form names preserved.');
