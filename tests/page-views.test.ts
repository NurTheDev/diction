import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { countablePath, isBot, viewSummary } from '../src/lib/reports/page-views';

assert.equal(countablePath('/bn/courses?x=1#top'), '/courses', 'locale and query dropped');
assert.equal(countablePath('/en'), '/');
assert.equal(countablePath('/'), '/');
assert.equal(countablePath('/en/blog/my-post/'), '/blog/my-post');
for (const p of ['/en/admin', '/bn/admin/students', '/dashboard', '/en/teacher/exams', '/en/parent', '/en/account/security', '/api/pv', '/en/login', '/en/verify'])
  assert.equal(countablePath(p), null, `${p} is not counted`);
for (const p of [null, 42, 'courses', '/x'.repeat(200), '/en/<script>']) assert.equal(countablePath(p), null, 'junk is not counted');
assert.ok(isBot('Googlebot/2.1') && isBot('HeadlessChrome') && isBot('') && isBot(null), 'bots and empty agents skipped');
assert.ok(!isBot('Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile Safari/537.36'), 'a phone browser counts');
const s = viewSummary([{ day: '2026-12-02', path: '/', count: 3 }, { day: '2026-12-01', path: '/courses', count: 5 }, { day: '2026-12-02', path: '/courses', count: 1 }]);
assert.equal(s.total, 9);
assert.deepEqual(s.days, [{ day: '2026-12-01', count: 5 }, { day: '2026-12-02', count: 4 }]);
assert.deepEqual(s.paths[0], { path: '/courses', count: 6 });
const model = readFileSync('src/models/PageView.ts', 'utf8');
assert.ok(!/ip|userAgent|user:|session|cookie/i.test(model.replace(/\/\*\*[^]*?\*\//g, '')), 'the stored record holds no visitor data');
assert.ok(readFileSync('src/app/[locale]/admin/reports/visits/page.tsx', 'utf8').includes('requireAdminPage()'), 'report is admin only');
console.log('page-views: ok');
