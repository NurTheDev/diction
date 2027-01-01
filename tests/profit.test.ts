/**
 * Roadmap #7 · expenses and profit. Money rules: income is the monthly collection report's own total
 * (never recomputed), voided expenses count for nothing, expenses are never deleted, every change is audited.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { monthBefore, profitSummary, regularExpenses } from '../src/lib/reports/profit';
import { CenterExpense } from '../src/models/CenterExpense';
import { expenseSchema, voidExpenseSchema } from '../src/schemas/expense';

const row = (paidOn: string, category: string, amount: number, status = 'valid') => ({ paidOn, category, amount, status });

// The three totals are sums of the same rows; other months and voided rows are ignored.
const s = profitSummary(50000, [
  row('2026-12-01', 'salary', 12000), row('2026-12-05', 'salary', 8000), row('2026-12-07', 'rent', 10000),
  row('2026-12-08', 'rent', 99999, 'void'), row('2026-11-30', 'rent', 5000), row('2027-12-01', 'rent', 5000),
  row('2026-12-09', 'mystery', 500),
], 2026, 12);
assert.deepEqual(s, { income: 50000, expenses: 30500, profit: 19500,
  byCategory: [{ category: 'salary', total: 20000 }, { category: 'rent', total: 10000 }, { category: 'other', total: 500 }] });
assert.equal(s.byCategory.reduce((a, b) => a + b.total, 0), s.expenses);
// A loss is a negative profit, not hidden.
assert.equal(profitSummary(1000, [row('2026-12-01', 'rent', 4000)], 2026, 12).profit, -3000);
assert.deepEqual(profitSummary(0, [], 2026, 1), { income: 0, expenses: 0, profit: 0, byCategory: [] });
// Bad stored amounts fail loudly rather than being summed.
assert.throws(() => profitSummary(0, [row('2026-12-01', 'rent', 1.5)], 2026, 12), /EXPENSE_AMOUNT_INVALID/);

// Input: whole taka 1..100,000,000, Bangla digits accepted, a real date, a known type.
const ok = expenseSchema.safeParse({ paidOn: '2026-12-10', category: 'salary', amount: '১২০০০', payee: ' Rahim ', note: '' });
assert.ok(ok.success && ok.data.amount === 12000 && ok.data.payee === 'Rahim');
for (const bad of [{ amount: '0' }, { amount: '12.5' }, { amount: '-5' }, { amount: '100000001' }, { category: 'party' }, { paidOn: '2026-13-01' }, { paidOn: '10/12/2026' }])
  assert.equal(expenseSchema.safeParse({ paidOn: '2026-12-10', category: 'rent', amount: '100', ...bad }).success, false, JSON.stringify(bad));
assert.equal(voidExpenseSchema.safeParse({ id: 'a'.repeat(24), reason: '  ' }).success, false, 'a void needs a reason');

// The model refuses what the form refuses, and has no recycle-bin fields: it is voided, never hidden.
const doc = new CenterExpense({ paidOn: '2026-12-10', category: 'rent', amount: 0, recordedBy: 'a'.repeat(24) });
assert.ok(doc.validateSync()?.errors.amount, 'zero taka refused');
assert.equal((CenterExpense.schema as any).path('deletedAt'), undefined);

// Every month's expenses: only salary, rent and bills of last month that this month does not have yet.
const paid = (id: string, category: string, payee: string, amount: number, status = 'valid') => ({ id, category, payee, amount, status });
const last = [paid('1', 'salary', 'Rahim', 6000), paid('2', 'salary', 'Rahim', 6000), paid('3', 'rent', '', 10000), paid('4', 'supplies', 'Shop', 300), paid('5', 'utilities', 'DESCO', 900, 'void')];
assert.deepEqual(regularExpenses(last, []).map((r) => r.id), ['1', '2', '3'], 'not supplies, not a voided bill');
assert.deepEqual(regularExpenses(last, [paid('9', 'salary', ' rahim ', 5000)]).map((r) => r.id), ['2', '3'], 'one half written, the other half still waits');
assert.deepEqual(regularExpenses(last, [paid('9', 'salary', 'Rahim', 5000), paid('8', 'salary', 'Rahim', 5000), paid('7', 'rent', '', 1, 'void')]).map((r) => r.id), ['3'], 'a voided row does not count as written');
assert.equal(monthBefore('2027-01'), '2026-12'); assert.equal(monthBefore('2026-12'), '2026-11');

// Wiring: admins only, audited, never deleted, income from the existing monthly report.
const actions = readFileSync(new URL('../src/actions/center-expenses.ts', import.meta.url), 'utf8');
assert.equal((actions.match(/await requireFeaturePermission\('reports'\)/g) || []).length, 3, 'all three actions need "Money reports" with edit, which only an admin gives');
assert.doesNotMatch(actions, /delete(One|Many)|findOneAndDelete|softDelete/, 'expenses are voided, never deleted');
assert.match(actions, /action: 'expense\.add'/); assert.match(actions, /action: 'expense\.void'/);
assert.match(actions, /paidOn > dhakaDay\(\)/, 'no expense dated in the future');
const page = readFileSync(new URL('../src/app/[locale]/admin/reports/profit/page.tsx', import.meta.url), 'utf8');
assert.match(page, /requireFeaturePage\('reports'\)/);
assert.match(page, /mayWrite && <form action=\{voidExpense\}/, 'a read-only grant shows no way to change an expense');
assert.match(page, /profitSummary\(matrix\.grand,/, 'income is the monthly collection report\'s own total');

console.log('Profit: income is the monthly report\'s own total, expenses sum valid rows of the month only (voids and other months ignored), a loss shows as negative, inputs are whole taka with Bangla digits allowed, expenses are admin-only, audited and voided, never deleted.');
