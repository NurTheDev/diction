/** Roadmap #37 · the owner's money card: drawer status is pure; every money figure is an existing report's own number. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { drawerStatus } from '../src/lib/admin/money-today-rules';

assert.deepEqual(drawerStatus([], []), { took: 0, counted: 0, waiting: 0, off: 0 });
assert.deepEqual(drawerStatus(['a', 'b', 'c'], [{ operator: 'a', difference: 0 }, { operator: 'b', difference: -50 }]), { took: 3, counted: 2, waiting: 1, off: 1 });
assert.deepEqual(drawerStatus(['a', 'a', ''], [{ operator: 'z', difference: 10 }]), { took: 1, counted: 1, waiting: 1, off: 1 }, 'a count from someone who took nothing still shows its mismatch');

const loader = readFileSync(new URL('../src/lib/admin/money-today.ts', import.meta.url), 'utf8');
assert.match(loader, /dailyBreakdown\(todayRows, null\)/, 'today = the daily report\'s math');
assert.match(loader, /profitSummary\(matrix\.grand, expenseRows, year, month\)/, 'month = the monthly report total and the profit page math');
assert.doesNotMatch(loader, /\.reduce\(/, 'no new money sums here');
const page = readFileSync(new URL('../src/app/[locale]/admin/page.tsx', import.meta.url), 'utf8');
assert.ok(page.indexOf('<MoneyTodayCard') > page.indexOf('const admin = await requireAdmin()'), 'the card sits in the admin-only part of the overview');
console.log('Money today: drawer status counts who took money, who counted and who is off; every figure comes from an existing report; admin-only.');
