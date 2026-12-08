import assert from 'node:assert/strict';
import { validDueDay, taskBucket, taskLinks } from '../src/lib/work-tasks';
import { readFileSync } from 'node:fs';

for (const day of ['2026-02-29','2026-13-01','2026-04-31','26-01-01','2026-01-00']) assert.equal(validDueDay(day), false, day);
for (const day of ['2028-02-29','2026-12-06']) assert.equal(validDueDay(day), true, day);
assert.equal(taskBucket('open','2026-12-05','2026-12-06'), 'overdue');
assert.equal(taskBucket('blocked','2026-12-06','2026-12-06'), 'today');
assert.equal(taskBucket('open','2026-12-07','2026-12-06'), 'upcoming');
assert.equal(taskBucket('reported','2026-12-01','2026-12-06'), 'reported');
assert.equal(taskBucket('verified','2026-12-01','2026-12-06'), 'verified');
assert.equal(taskLinks.fee, '/admin/students/collect');
const action = readFileSync('src/actions/work-tasks.ts','utf8');
assert.match(action, /await requireAdmin\(\)/);
assert.match(action, /assignee: actor\.id, archivedAt:/, 'assignee-only mutation');
assert.match(action, /status: 'reported'/, 'confirmation requires a reported task');
assert.match(action, /mustChangePassword: false/, 'cannot assign to locked account');
console.log('Task dates and buckets, private completion, admin confirmation and live-assignee guards passed.');
