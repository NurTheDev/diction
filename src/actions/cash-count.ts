'use server';
import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { redirect } from 'next/navigation';
import { getLocale } from 'next-intl/server';
import { getFeaturePermission, requireFeaturePermission } from '@/lib/admin/guard';
import { dhakaDay } from '@/lib/admin/today';
import { watchAction } from '@/lib/admin/watch';
import { connectDB } from '@/lib/db';
import { cashDifference, countedTaka } from '@/lib/reports/cash-count';
import { dailyBreakdown } from '@/lib/reports/collections';
import { joinPaymentRows, paymentsOn } from '@/lib/reports/report-rows';
import { CenterCashCount } from '@/models/CenterCashCount';
import { CenterActivityLog } from '@/models/CenterRecords';

/**
 * Roadmap #11 · close the day: the signed-in person counts their own drawer. "Expected" is recomputed
 * here from today's valid receipts they took (the daily report's own math), never trusted from the form.
 */
export async function saveCashCount(form: FormData): Promise<void> {
  const user = await getFeaturePermission('payments', 'write') || await requireFeaturePermission('reports', 'read');
  const locale = (await getLocale()) === 'en' ? 'en' : 'bn';
  const day = dhakaDay();
  const counted = countedTaka(form.get('counted'));
  const note = String(form.get('note') || '').trim().slice(0, 500);
  const back = (outcome: string) => redirect(`/${locale}/admin/reports/daily?date=${day}&${outcome}`);
  if (!Number.isSafeInteger(counted)) back('count=invalid');
  await connectDB();
  const mine = dailyBreakdown(await joinPaymentRows(await paymentsOn(day), locale), user.id);
  const difference = cashDifference(mine.total, counted);
  const row = await CenterCashCount.create({ day, operator: user.id, expected: mine.total, counted, difference, receipts: mine.count, note });
  await CenterActivityLog.create({ actor: user.id, action: 'cash.count', target: row._id, after: { day, expected: mine.total, counted, difference } });
  if (difference !== 0) after(() => watchAction({ kind: 'cash', difference }, user.id));
  for (const l of ['bn', 'en']) revalidatePath(`/${l}/admin/reports/daily`);
  back(difference === 0 ? 'count=match' : 'count=saved');
}
