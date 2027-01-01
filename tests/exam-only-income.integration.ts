/** Exam-only fees are income from 2027: same reports, same drawer, one receipt book. Earlier months never change. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { preflight, testDbName } from './helpers/env-preflight';
import '../src/lib/db';
import { officeWaiting } from '../src/lib/admin/office-waiting';
import { recordCenterCash } from '../src/lib/center/cash-batch';
import { databaseName } from '../src/lib/center/data-mode';
import { dhakaCalendar } from '../src/lib/center/month-status';
import { dailyBreakdown } from '../src/lib/reports/collections';
import { loadDailyReport, loadMonthlyReport } from '../src/lib/reports/collections-data';
import { daySheetReceipts } from '../src/lib/reports/day-sheet';
import { loadReceiptAudit } from '../src/lib/reports/receipt-audit-data';
import { loadYearSummary } from '../src/lib/reports/year-summary-data';
import { CenterCashCount } from '../src/models/CenterCashCount';
import { CenterClassGroup, CenterExamAdmission, CenterExamFeePayment, CenterPayment, CenterStudent } from '../src/models/CenterRecords';
import { User } from '../src/models/User';

async function run() {
  await preflight({ mongo: true, test: 'tests/exam-only-income.integration.ts — needs a MongoDB' });
  const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongo.getUri(), { dbName: testDbName() });
  Object.assign((globalThis as unknown as { mongooseCache: object }).mongooseCache, { conn: mongoose, promise: Promise.resolve(mongoose), dbName: databaseName() });
  try {
    const desk = await User.create({ name: 'Desk', email: 'desk@example.test', role: 'admin', passwordHash: 'x' });
    const group = await CenterClassGroup.create({ name: { bn: 'দশম', en: 'Ten' }, academicYear: 2027, active: true });
    const student = await CenterStudent.create({ studentId: 'S1', name: { bn: 'রাফি', en: 'Rafi' }, guardianName: 'G', guardianPhone: '01711000001', classGroup: group._id, admissionDate: '2026-12-01',
      startMonth: { year: 2026, month: 12 }, feeHistory: [{ effectiveFrom: { year: 2026, month: 12 }, amount: 1000 }], status: 'active' });
    const guest = await CenterExamAdmission.create({ requestId: randomUUID(), name: 'Guest', guardianPhone: '01711000002', classGroup: group._id, plan: 'monthly', amount: 300, startMonth: '2026-12', admittedBy: desk._id });
    const guestFee = (paidOn: string, receiptNo: string, amount = 300, status = 'valid') => CenterExamFeePayment.create({ requestId: randomUUID(), admission: guest._id, month: paidOn.slice(0, 7), amount, receiptNo, receiptKey: receiptNo, paidOn, receivedBy: desk._id, status });
    await CenterPayment.create({ student: student._id, classGroupAtPayment: group._id, type: 'monthly', academicYear: 2027, month: 1, amount: 1000, discount: 100, receiptNo: '10', receiptKey: '10', paidOn: '2027-01-05', receivedBy: desk._id, groupId: randomUUID() });
    await guestFee('2026-12-31', '8'); await guestFee('2027-01-05', '12'); await guestFee('2027-01-05', '13', 999, 'void');

    const jan = (await loadMonthlyReport({ year: 2027, month: 1, locale: 'en' })).matrix;
    assert.equal(jan.grand, 1200, 'tuition cash 900 and the valid exam-only 300');
    assert.deepEqual(jan.typeTotals, [{ type: 'exam_only', total: 300 }, { type: 'monthly', total: 900 }], 'exam-only money has its own line');
    assert.equal((await loadMonthlyReport({ year: 2026, month: 12, locale: 'en' })).matrix.grand, 0, 'a month before 2027 keeps the total it had');

    const day = await loadDailyReport({ date: '2027-01-05', operatorId: null, locale: 'en' });
    assert.deepEqual([day.breakdown.total, day.breakdown.count], [1200, 2]);
    assert.equal(dailyBreakdown(day.rows, String(desk._id)).total, 1200, 'the drawer is expected to hold both');
    const line = day.rows.find((row) => row.type === 'exam_only')!;
    assert.deepEqual([line.studentName, line.classLabel, line.monthKey, line.receiptNo], ['Guest', 'Ten', '2027-01', '12']);
    assert.deepEqual(daySheetReceipts(day.rows).receipts.find((row) => row.receiptNo === '12')?.extras, [{ type: 'exam_only', otherLabel: '' }], 'the printed sheet says what it was');

    const after = new Date('2027-02-15T06:00:00Z');
    const year = await loadYearSummary(2027, 'en', after);
    assert.deepEqual([year.examOnly, year.totals.extras, year.totals.collected, year.totals.students], [300, 300, 1000, 1]);
    assert.equal((await loadYearSummary(2026, 'en', after)).examOnly, 0);

    const audit = await loadReceiptAudit();
    assert.deepEqual(audit.gaps.map((gap) => [gap.from, gap.to, gap.before.examOnly]), [[11, 11, true]], 'the book is read across both ledgers');

    // Yesterday's drawer: waiting until it is counted.
    const next = new Date('2027-01-06T06:00:00Z');
    assert.deepEqual((await officeWaiting(true, false, next)).waiting.drawers, { count: 1, href: '/admin/reports/daily?date=2027-01-05' });
    await CenterCashCount.create({ day: '2027-01-05', operator: desk._id, expected: 1200, counted: 1200, difference: 0 });
    assert.equal((await officeWaiting(true, false, next)).waiting.drawers?.count, 0);

    // One receipt book: a number used for an exam-only fee, even a void one, is refused for tuition.
    const now = dhakaCalendar(new Date()), today = `${now.year}-${String(now.month).padStart(2, '0')}-${String(now.day).padStart(2, '0')}`;
    const cash = (receiptNo: string) => recordCenterCash({ requestId: randomUUID(), student: String(student._id), academicYear: now.year, receiptNo, paidOn: today, note: '', allowSharedReceipt: false, sharedReceiptReason: '', sharedReceiptSeen: '', allowExtra: false,
      lines: [{ type: 'other', amount: 50, otherLabel: 'Book' }] }, String(desk._id));
    await assert.rejects(cash('12'), /EXAM_RECEIPT_USED/);
    await assert.rejects(cash('১৩'), /EXAM_RECEIPT_USED/);
    assert.equal((await cash('14')).replayed, false, 'a free number is taken as before');
    console.log('exam-only income: ok');
  } finally {
    await mongoose.disconnect();
    await mongo.stop();
  }
}
run().catch((error) => { console.error(error); process.exit(1); });
