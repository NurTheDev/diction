import 'server-only';
import mongoose, { type ClientSession } from 'mongoose';
import type { z } from 'zod';
import { dhakaDay } from '@/lib/admin/today';
import { acquireCenterLocks } from '@/lib/center/import-locks';
import { CenterExpense } from '@/models/CenterExpense';
import { CenterActivityLog } from '@/models/CenterRecords';
import { expenseSchema } from '@/schemas/expense';
import { monthBefore, regularExpenses, type RegularExpense } from './profit';

type Row = { _id: unknown; category: string; payee?: string; amount: number; status: string };
/** Last month's salaries, rent and bills not yet written in `month` (YYYY-MM). */
export async function missingRegularExpenses(month: string, session?: ClientSession): Promise<RegularExpense[]> {
  // What a teacher was paid for their classes is counted afresh each time, never repeated.
  const read = async (of: string) => (await CenterExpense.find({ paidOn: { $regex: `^${of}-` }, teacherPayment: null }).select('category payee amount status').sort({ paidOn: 1, _id: 1 }).limit(1000).session(session || null).lean<Row[]>())
    .map((row) => ({ id: String(row._id), category: row.category, payee: row.payee || '', amount: row.amount, status: row.status }));
  const last = await read(monthBefore(month));
  return last.length ? regularExpenses(last, await read(month)) : [];
}

/**
 * Write the ticked rows, all or none. The list is worked out again under a lock, so a second tap, a second
 * person or an old tab adds nothing twice. Returns how many were written; `null` when a date or amount is wrong.
 */
export async function repeatRegularExpenses(paidOn: string, picked: { id: string; amount: unknown }[], actor: string, now = new Date()): Promise<number | null> {
  const month = paidOn.slice(0, 7), session = await mongoose.startSession();
  try {
    return await session.withTransaction(async () => {
      await acquireCenterLocks([`expenses:${month}`], session);
      const waiting = new Map((await missingRegularExpenses(month, session)).map((row) => [row.id, row]));
      const rows: z.infer<typeof expenseSchema>[] = [];
      for (const pick of picked) {
        const source = waiting.get(pick.id);
        if (!source) continue;
        waiting.delete(pick.id);
        const parsed = expenseSchema.safeParse({ paidOn, category: source.category, payee: source.payee, amount: pick.amount });
        if (!parsed.success || paidOn > dhakaDay(now)) return null;
        rows.push(parsed.data);
      }
      if (!rows.length) return 0;
      const made = await CenterExpense.create(rows.map((row) => ({ ...row, recordedBy: actor })), { session, ordered: true });
      await CenterActivityLog.create(made.map((row, index) => ({ actor, action: 'expense.add', target: row._id, after: { ...rows[index], repeated: true } })), { session, ordered: true });
      return made.length;
    });
  } finally { await session.endSession(); }
}
