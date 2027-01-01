/** Roadmap #11 · end-of-day cash check: arithmetic, input, recount rule, and the wiring that keeps "expected" honest. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cashDifference, countedTaka, latestCounts } from '../src/lib/reports/cash-count';
import { watchReason } from '../src/lib/admin/watch-rules';
import { CenterCashCount } from '../src/models/CenterCashCount';

assert.equal(cashDifference(5000, 5000), 0);
assert.equal(cashDifference(5000, 4800), -200, 'short is negative');
assert.equal(cashDifference(5000, 5100), 100, 'over is positive');
assert.equal(cashDifference(0, 0), 0, 'a day with no receipts and an empty drawer matches');
assert.throws(() => cashDifference(-1, 0), /CASH_COUNT_INVALID/);
assert.throws(() => cashDifference(10, 1.5), /CASH_COUNT_INVALID/);

assert.equal(countedTaka('৪৮০০'), 4800);
assert.equal(countedTaka(' 120 '), 120);
assert.equal(countedTaka('0'), 0);
for (const bad of ['', '12.5', '-3', '1,000', 'abc', '12345678901']) assert.ok(Number.isNaN(countedTaka(bad)), bad);

const rows = [
  { operator: 'a', createdAt: '2026-12-16T15:00:00Z', expected: 100, counted: 90, difference: -10 },
  { operator: 'a', createdAt: '2026-12-16T16:00:00Z', expected: 100, counted: 100, difference: 0 },
  { operator: 'b', createdAt: '2026-12-16T15:30:00Z', expected: 50, counted: 60, difference: 10 },
];
assert.deepEqual(latestCounts(rows).map((r) => [r.operator, r.difference]).sort(), [['a', 0], ['b', 10]], 'a recount replaces the earlier count');

assert.equal(watchReason({ kind: 'cash', difference: 0 }), null);
assert.equal(watchReason({ kind: 'cash', difference: -1 }), 'cashShort', 'even one taka short is reported');
assert.equal(watchReason({ kind: 'cash', difference: 25 }), 'cashOver');

assert.ok(new CenterCashCount({ day: '2026-12-16', operator: 'a'.repeat(24), expected: 1, counted: -5, difference: -6 }).validateSync()?.errors.counted);
assert.equal((CenterCashCount.schema as any).path('deletedAt'), undefined, 'an audit record, never binned');

const action = readFileSync(new URL('../src/actions/cash-count.ts', import.meta.url), 'utf8');
assert.match(action, /getFeaturePermission\('payments', 'write'\) \|\| await requireFeaturePermission\('reports', 'read'\)/, 'who takes fees, or who may read the reports');
assert.match(action, /dailyBreakdown\(await joinPaymentRows\(await paymentsOn\(day\), locale\), user\.id\)/, 'expected comes from the daily report math, for the signed-in person only');
assert.doesNotMatch(action, /form\.get\('expected'\)/, 'the form never supplies what was expected');
assert.match(action, /const day = dhakaDay\(\)/, 'only today can be counted');
assert.match(action, /action: 'cash\.count'/);
assert.doesNotMatch(action, /update(One|Many)|delete/i, 'counts are added, never edited or removed');
console.log('Cash count: over/short arithmetic, whole-taka input with Bangla digits, newest count stands, any mismatch alerts the owner, expected is recomputed server-side from today\'s own receipts, counts are never edited.');
