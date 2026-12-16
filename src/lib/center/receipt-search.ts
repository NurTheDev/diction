import 'server-only';
import { normalizedReceipt } from '@/lib/center/import-locks';
import { CenterPayment, CenterStudent } from '@/models/CenterRecords';

export type ReceiptHit = { studentId: string; receiptNo: string; name: string; paidOn: string; void: boolean };
type Name = { bn?: string; en?: string };

/**
 * #35 · find a receipt by its number, for the admin quick search. Exact match on the stored receipt key
 * (a receipt number is a key, not a word), one hit per student who holds that number, no money math:
 * the student page shows the money. A receipt whose every line is void says so.
 * The caller must have checked the role; the caller's DB connection is reused.
 */
export async function findReceipts(query: string, locale: 'bn' | 'en'): Promise<ReceiptHit[]> {
  const raw = String(query || '').trim().slice(0, 80);
  const key = normalizedReceipt(raw);
  if (!key) return [];
  const lines = await CenterPayment.find({ $or: [{ receiptKey: key }, { receiptNo: raw }] })
    .select('student receiptNo paidOn status').sort({ paidOn: -1 }).limit(30)
    .lean<{ student: unknown; receiptNo: string; paidOn?: string; status: string }[]>();
  const hits = new Map<string, ReceiptHit>();
  for (const line of lines) {
    const id = `${String(line.student)}|${line.receiptNo}`;
    const hit = hits.get(id) ?? { studentId: String(line.student), receiptNo: line.receiptNo, name: '', paidOn: line.paidOn || '', void: true };
    if (line.status === 'valid') hit.void = false;
    hits.set(id, hit);
  }
  const rows = [...hits.values()].slice(0, 4);
  if (!rows.length) return [];
  const students = await CenterStudent.find({ _id: { $in: rows.map((r) => r.studentId) } }).select('name')
    .lean<{ _id: unknown; name: Name }[]>();
  const names = new Map(students.map((s) => [String(s._id), (locale === 'en' ? s.name.en || s.name.bn : s.name.bn || s.name.en) || '']));
  return rows.map((r) => ({ ...r, name: names.get(r.studentId) || '' }));
}
