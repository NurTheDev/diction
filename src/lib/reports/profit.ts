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
