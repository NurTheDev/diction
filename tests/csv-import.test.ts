import assert from 'node:assert/strict';
import {importKinds,importColumns,importTemplate,parseImport} from '../src/lib/admin/csv-import-format';
import {parseCsvGrid} from '../src/lib/leads/import-csv';

assert.deepEqual(importKinds,['visitors','students','classes','candidates','faculty'],
  'teacher login accounts are excluded from CSV creation');
for(const kind of importKinds){
  const template=importTemplate(kind);
  assert.ok(template.startsWith('\ufeff'));
  assert.deepEqual(parseCsvGrid(template)[0],importColumns[kind]);
  const [row]=parseImport(kind,template);
  assert.equal(row.row,2);
  assert.ok(row.issues.some(issue=>issue.code==='example'),
    'the sample row cannot accidentally be saved as real data');
  if(kind==='students')assert.ok(row.issues.some(issue=>issue.field==='Class ID'));
  assert.equal(row.patch.passwordHash,undefined,'no template can write passwords');
}
const example=importTemplate('visitors');
const duplicate=example+example.split('\r\n')[1]+'\r\n';
assert.ok(parseImport('visitors',duplicate)[1].issues.some(i=>i.code==='duplicate'));
const changedHeader=example.replace('Visitor ID','Account ID');
assert.throws(()=>parseImport('visitors',changedHeader),/headers/);
const student=importTemplate('students').replace('PASTE_CLASS_ID','507f1f77bcf86cd799439011');
assert.equal(parseImport('students',student)[0].issues.length,0);
assert.equal(parseImport('students',student)[0].patch.classGroup,'507f1f77bcf86cd799439011');
assert.equal(parseImport('students',student.replace('01700000000','=HYPERLINK(1)'))[0].issues[0].field,'Guardian phone');
assert.deepEqual(parseImport('candidates',importTemplate('candidates'))[0].patch.subjects,['math'],
  'candidate subject tags are derived from the written source using the existing reader');
const faculty=importTemplate('faculty').replace('example-teacher','real-profile');
assert.equal(parseImport('faculty',faculty.replace('false,false','true,true'))[0].patch.slug,'real-profile');
assert.equal(parseImport('faculty',faculty.replace('real-profile','../../admin'))[0].issues[0].field,'Slug');
const badPhoto=parseCsvGrid(faculty);badPhoto[1][10]='http://example.com/photo.jpg';
assert.ok(parseImport('faculty',badPhoto.map(row=>row.map(value=>`"${value}"`).join(',')).join('\r\n'))[0].issues.some(i=>i.field==='Photo URL'));
assert.throws(()=>parseImport('classes',importTemplate('classes').repeat(600)),/headers|rows|size/);
console.log('CSV import: five isolated templates, strict headers, row checks, duplicate IDs and safe fields.');
