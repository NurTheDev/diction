/**
 * Roadmap #7 · the month's profit, pure: income is the monthly collection report's own grand total
 * (passed in, never recomputed here), expenses are this month's valid expense rows. Voided rows count
 * for nothing, and the three totals are sums of the same rows, so they can never disagree.
 */
import { EXPENSE_CATEGORIES, type ExpenseCategory } from '@/models/CenterExpense';

export type ExpenseRow = { category: string; amount: number; status: string; paidOn: string };
export type ProfitSummary = { income: number; expenses: number; profit: number; byCategory: { category: ExpenseCategory; total: number }[] };

export function profitSummary(income: number, rows: ExpenseRow[], year: number, month: number): ProfitSummary {
  const prefix = `${year}-${String(month).padStart(2, '0')}-`;
  const sums = new Map<ExpenseCategory, number>();
  for (const row of rows) {
    if (row.status !== 'valid' || !row.paidOn.startsWith(prefix)) continue;
    if (!Number.isSafeInteger(row.amount) || row.amount < 1) throw Error('EXPENSE_AMOUNT_INVALID');
    const category = (EXPENSE_CATEGORIES as readonly string[]).includes(row.category) ? (row.category as ExpenseCategory) : 'other';
    sums.set(category, (sums.get(category) || 0) + row.amount);
  }
  const byCategory = EXPENSE_CATEGORIES.filter((c) => sums.has(c)).map((category) => ({ category, total: sums.get(category)! }));
  const expenses = byCategory.reduce((sum, entry) => sum + entry.total, 0);
  if (!Number.isSafeInteger(income) || !Number.isSafeInteger(expenses)) throw Error('PROFIT_UNSAFE');
  return { income, expenses, profit: income - expenses, byCategory };
}

/** What a centre pays every month. Supplies, marketing and "other" differ each time, so they are never offered. */
const REGULAR: readonly string[] = ['salary', 'rent', 'utilities'];
export type RegularExpense = { id: string; category: string; payee: string; amount: number; status: string };
/**
 * Last month's regular expenses that this month does not have yet: same type and same payee. Each row of this
 * month answers for one row of last month, so a salary paid in two halves is offered until both are written.
 * A suggestion only: nothing is recorded until a person ticks it and saves.
 */
export function regularExpenses(last: RegularExpense[], current: Omit<RegularExpense, 'id'>[]): RegularExpense[] {
  const key = (row: { category: string; payee: string }) => `${row.category}|${row.payee.trim().toLowerCase()}`;
  const written = new Map<string, number>();
  for (const row of current) if (row.status === 'valid') written.set(key(row), (written.get(key(row)) || 0) + 1);
  return last.filter((row) => {
    if (row.status !== 'valid' || !REGULAR.includes(row.category)) return false;
    const left = written.get(key(row)) || 0;
    if (left) written.set(key(row), left - 1);
    return !left;
  });
}
/** '2027-01' → '2026-12'. */
export const monthBefore = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 2, 1)).toISOString().slice(0, 7);
