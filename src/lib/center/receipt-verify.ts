import 'server-only';
import { connectDB } from '@/lib/db';
import { normalizedReceipt } from '@/lib/center/import-locks';
import { CenterCashBatch, CenterClassGroup, CenterPayment, CenterStudent } from '@/models/CenterRecords';
import { checkCodeMatches } from './receipt-check';

type Name = { bn: string; en?: string };
export type ReceiptCheck =
  | { state: 'unknown' }
  | { state: 'genuine' | 'void'; paidOn: string; total: number; firstName: string; className: string; familyCount?: number };

/**
 * Roadmap #8 · the public receipt check. Only a receipt number with its matching code says anything,
 * and then only the date, the total, the student's first name and class: enough to trust a slip, too
 * little to learn about a family. A fully voided receipt says so.
 */
export async function verifyReceipt(receiptNo: string, code: string, locale: 'bn' | 'en'): Promise<ReceiptCheck> {
  const key = normalizedReceipt(String(receiptNo || '').slice(0, 120));
  if (!key || !code) return { state: 'unknown' };
  await connectDB();
  const batches = await CenterCashBatch.find({ receiptKey: key }).select('_id student paidOn paymentIds').limit(20)
    .lean<{ _id: unknown; student: unknown; paidOn: string; paymentIds: unknown[] }[]>();
  const batch = batches.find((b) => checkCodeMatches(String(b._id), code));
  if (!batch) return { state: 'unknown' };
  const [payments, student] = await Promise.all([
    CenterPayment.find({ _id: { $in: batch.paymentIds } }).select('amount discount status student').lean<{ amount: number; discount?: number; status: string; student: unknown }[]>(),
    CenterStudent.findById(batch.student).select('name classGroup').lean<{ name: Name; classGroup?: unknown } | null>(),
  ]);
  const group = student?.classGroup ? await CenterClassGroup.findById(student.classGroup).select('name').lean<{ name: Name } | null>() : null;
  const pick = (n?: Name | null) => (locale === 'en' && n?.en) || n?.bn || '';
  const total = payments.filter((p) => p.status === 'valid').reduce((sum, p) => sum + p.amount - (p.discount || 0), 0);
  return { state: total > 0 ? 'genuine' : 'void', paidOn: batch.paidOn, total,
    firstName: pick(student?.name).trim().split(/\s+/)[0] || '', className: pick(group?.name), ...(new Set(payments.map(p=>String(p.student))).size > 1 ? { familyCount: new Set(payments.map(p=>String(p.student))).size } : {}) };
}
