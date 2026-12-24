import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { absentStreaks } from '../src/lib/attendance/dropout';

const m = (day: string, student: string, status: string) => ({ day, student, status });
const out = absentStreaks([
  m('2026-12-01', 'a', 'present'), m('2026-12-03', 'a', 'absent'), m('2026-12-02', 'a', 'absent'), m('2026-12-04', 'a', 'absent'),
  m('2026-12-02', 'b', 'absent'), m('2026-12-03', 'b', 'absent'), m('2026-12-04', 'b', 'late'),
  m('2026-12-02', 'c', 'absent'), m('2026-12-03', 'c', 'absent'),
  m('2026-12-01', 'd', 'absent'), m('2026-12-02', 'd', 'absent'), m('2026-12-03', 'd', 'absent'), m('2026-12-04', 'd', 'absent'),
]);
assert.deepEqual(out.get('a'), { absences: 3, since: '2026-12-02' }, 'counted back from the latest roll, any input order');
assert.equal(out.has('b'), false, 'came late at the last roll: not at risk');
assert.equal(out.has('c'), false, 'two absences is below the bar');
assert.deepEqual(out.get('d'), { absences: 4, since: '2026-12-01' });
assert.equal(absentStreaks([]).size, 0);
const page = readFileSync('src/app/[locale]/admin/students/at-risk/page.tsx', 'utf8');
assert.ok(page.includes("requireFeaturePage('students')"), 'same guard as the student list');
assert.ok(page.includes('await atRiskStudents()'), 'the page and "Do next" read the same list');
assert.ok(readFileSync('src/lib/attendance/follow-up.ts', 'utf8').includes("status: 'active'"), 'only active students are listed');
console.log('dropout: ok');
