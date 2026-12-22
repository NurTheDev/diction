import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const action=readFileSync('src/actions/suggest.ts','utf8');
const loader=readFileSync('src/components/admin/saved-name-loader.ts','utf8');
assert.ok(action.indexOf('requireArchiver()')<action.indexOf('connectDB()'));
assert.ok(action.indexOf('requireAdmin()')<action.indexOf('connectDB()'));
for(const field of ["'school'","'department'","'university'","'institute'",'deletedAt:null','$trim','$group','$sort','$limit:500','_id:0']){
  assert.ok(action.includes(field),`saved names guard includes ${field}`);
}
assert.ok(action.includes('CenterStudent.collection.name'),'school suggestions include students and visitors');
assert.ok(loader.includes('new Map<Kind,Promise<string[]>>')&&loader.includes('names.delete(kind)'),
  'one page-visit request per kind, but a failed request can retry');
console.log('Saved suggestions: role-gated, trimmed and counted on live records, names-only output, cached per visit.');
