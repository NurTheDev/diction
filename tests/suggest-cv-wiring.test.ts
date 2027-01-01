import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
const form=readFileSync('src/components/admin/site/teacher-cvs-ui.tsx','utf8');
for(const [kind,items,field] of [['university','UNIVERSITIES','university'],['department','DEPARTMENTS','department'],['institute','INSTITUTES','currentInstitute']]){
  assert.equal(form.split(`loadSavedNames('${kind}')`).length-1,2,`${field} in both quick-add and edit`);
  assert.ok(form.includes(`items={${items}}`));
  assert.ok(form.includes(`name="${field}"`));
}
assert.ok(form.includes('const INSTITUTES=[...SCHOOLS,...UNIVERSITIES]'));
assert.equal(form.split('data-cv-university=""').length-1,2);
const fold=form.indexOf('hidden={!more}'),department=form.indexOf('name="department"'),availability=form.indexOf('name="availabilityText"');
assert.ok(fold>0&&department<fold&&availability<fold,'department and free time are always visible');
assert.ok(!existsSync('src/components/admin/cv-qualification-input.tsx'));
assert.ok(!readFileSync('src/actions/teacher-cvs.ts','utf8').includes('suggestCvQualifications'));
console.log('CV suggestions: immediate built-ins plus saved names; department and free time on the main form.');
