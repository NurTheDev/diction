import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { dailyPick } from '../src/lib/practice/daily-revision';

const items = Array.from({ length: 40 }, (_, i) => ({ key: `q${i}` }));
const today = dailyPick(items, '2026-12-16');
assert.equal(today.length, 5);
assert.deepEqual(dailyPick([...items].reverse(), '2026-12-16'), today, 'same day, same set, whatever the input order');
assert.equal(new Set(today.map((x) => x.key)).size, 5, 'no repeats');
assert.notDeepEqual(dailyPick(items, '2026-12-17'), today, 'a new day brings a new set');
assert.deepEqual(dailyPick(items.slice(0, 3), '2026-12-16').length, 3, 'fewer mistakes than the set: all of them');
assert.deepEqual(dailyPick([], '2026-12-16'), []);
const page = readFileSync('src/app/[locale]/dashboard/model-tests/mistakes/page.tsx', 'utf8');
assert.ok(page.includes("getPortalUser('student')") && page.includes('dailyPick(mistakes'), 'student-only page shows the daily set from their own mistakes');
console.log('daily-revision: ok');
