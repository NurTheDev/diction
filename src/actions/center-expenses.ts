'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getLocale } from 'next-intl/server';
import { requireAdmin } from '@/lib/admin/guard';
import { connectDB } from '@/lib/db';
import { dhakaDay } from '@/lib/admin/today';
import { CenterExpense } from '@/models/CenterExpense';
import { CenterActivityLog } from '@/models/CenterRecords';
import { expenseSchema, voidExpenseSchema } from '@/schemas/expense';

async function back(month: string, outcome: string): Promise<never> {
  const locale = (await getLocale()) === 'en' ? 'en' : 'bn';
  for (const l of ['bn', 'en']) revalidatePath(`/${l}/admin/reports/profit`);
  const [year, m] = month.split('-');
  redirect(`/${locale}/admin/reports/profit?year=${Number(year)}&month=${Number(m)}&${outcome}`);
}

/** Roadmap #7 · record money paid out. Admin and super admin only; audited; never in the future. */
export async function addExpense(form: FormData): Promise<void> {
  const admin = await requireAdmin();
  const parsed = expenseSchema.safeParse(Object.fromEntries(form));
  const month = String(form.get('paidOn') || dhakaDay()).slice(0, 7);
  if (!parsed.success || parsed.data.paidOn > dhakaDay()) return back(/^\d{4}-\d{2}$/.test(month) ? month : dhakaDay().slice(0, 7), 'error=invalid');
  await connectDB();
  const row = await CenterExpense.create({ ...parsed.data, recordedBy: admin.id });
  await CenterActivityLog.create({ actor: admin.id, action: 'expense.add', target: row._id, after: { ...parsed.data } });
  return back(parsed.data.paidOn.slice(0, 7), 'saved=1');
}

/** A wrong expense is voided with a reason, never deleted: the row and the reason stay in the book. */
export async function voidExpense(form: FormData): Promise<void> {
  const admin = await requireAdmin();
  const parsed = voidExpenseSchema.safeParse(Object.fromEntries(form));
  const month = /^\d{4}-\d{2}$/.test(String(form.get('month'))) ? String(form.get('month')) : dhakaDay().slice(0, 7);
  if (!parsed.success) return back(month, 'error=reason');
  await connectDB();
  const before = await CenterExpense.findOneAndUpdate({ _id: parsed.data.id, status: 'valid' },
    { $set: { status: 'void', voidReason: parsed.data.reason, voidedBy: admin.id, voidedAt: new Date() } }, { new: false }).lean<{ amount: number; category: string; paidOn: string } | null>();
  if (!before) return back(month, 'error=gone');
  await CenterActivityLog.create({ actor: admin.id, action: 'expense.void', target: parsed.data.id,
    before: { amount: before.amount, category: before.category, paidOn: before.paidOn, status: 'valid' }, after: { status: 'void', reason: parsed.data.reason } });
  return back(before.paidOn.slice(0, 7), 'voided=1');
}
