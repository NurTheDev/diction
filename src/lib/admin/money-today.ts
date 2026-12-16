import 'server-only';
import { dhakaDay } from '@/lib/admin/today';
import { connectDB } from '@/lib/db';
import { latestCounts } from '@/lib/reports/cash-count';
import { dailyBreakdown } from '@/lib/reports/collections';
import { loadMonthlyReport } from '@/lib/reports/collections-data';
import { profitSummary } from '@/lib/reports/profit';
import { joinPaymentRows, paymentsOn } from '@/lib/reports/report-rows';
import { CenterCashCount } from '@/models/CenterCashCount';
import { CenterExpense } from '@/models/CenterExpense';
import { drawerStatus, type DrawerStatus } from './money-today-rules';

export type MoneyToday = { todayTotal: number; todayReceipts: number; income: number; expenses: number; profit: number; drawers: DrawerStatus };

/**
 * Roadmap #37 · the owner's money glance. Every figure is an existing report's own number: today from the
 * daily report math, the month from the monthly report and the profit page. Nothing new is calculated.
 */
export async function loadMoneyToday(locale: string, now = new Date()): Promise<MoneyToday> {
  await connectDB();
  const day = dhakaDay(now), year = Number(day.slice(0, 4)), month = Number(day.slice(5, 7));
  const [todayRows, { matrix }, expenseRows, counts] = await Promise.all([
    paymentsOn(day).then((rows) => joinPaymentRows(rows, locale)),
    loadMonthlyReport({ year, month, locale }),
    CenterExpense.find({ paidOn: { $regex: `^${day.slice(0, 7)}-` }, status: 'valid' }).select('paidOn category amount status').limit(2000).lean<{ paidOn: string; category: string; amount: number; status: string }[]>(),
    CenterCashCount.find({ day }).select('operator createdAt expected counted difference').limit(200).lean<{ operator: unknown; createdAt: Date; expected: number; counted: number; difference: number }[]>(),
  ]);
  const today = dailyBreakdown(todayRows, null);
  const summary = profitSummary(matrix.grand, expenseRows, year, month);
  const latest = latestCounts(counts.map((c) => ({ ...c, operator: String(c.operator) })));
  return { todayTotal: today.total, todayReceipts: today.count, income: summary.income, expenses: summary.expenses, profit: summary.profit,
    drawers: drawerStatus(today.operators.map((o) => o.id), latest) };
}
