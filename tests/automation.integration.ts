/**
 * Automatic work against a real MongoDB: the "Do next" reads (missed rolls, students at risk, parents and
 * booked calls waiting), the record each scheduled job leaves, and last month's regular expenses written once.
 */
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { NextResponse } from 'next/server';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { missedRollWork, atRiskStudents } from '../src/lib/attendance/follow-up';
import { jobRows, jobsNeedingHelp, phoneReach, recordJob } from '../src/lib/admin/job-runs';
import { officeWaiting } from '../src/lib/admin/office-waiting';
import { loadMorningJobs } from '../src/lib/admin/morning-jobs-data';
import { dhakaDay } from '../src/lib/admin/today';
import { databaseName } from '../src/lib/center/data-mode';
import { missingRegularExpenses, repeatRegularExpenses } from '../src/lib/reports/regular-expenses';
import { CenterAttendance } from '../src/models/CenterAttendance';
import { CenterExpense } from '../src/models/CenterExpense';
import { CenterActivityLog, CenterClassGroup, CenterImportLock, CenterStudent } from '../src/models/CenterRecords';
import { Admission, ContactMessage } from '../src/models/Intake';
import { JobRun } from '../src/models/JobRun';
import { Lead } from '../src/models/Lead';
import { ParentCallback } from '../src/models/ParentCallback';
import { MasterRoutine } from '../src/models/Routine';
import { User } from '../src/models/User';

const answer = (body: object, status = 200) => async () => NextResponse.json(body, { status });
async function main() {
  const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  try {
    await mongoose.connect(mongo.getUri(), { dbName: 'dictioncoaching_test' });
    Object.assign((globalThis as unknown as { mongooseCache: object }).mongooseCache, { conn: mongoose, promise: Promise.resolve(mongoose), dbName: databaseName() });
    await Promise.all([CenterExpense.init(), CenterActivityLog.init(), CenterImportLock.init(), JobRun.init()]);
    const now = new Date(), back = (days: number) => dhakaDay(new Date(now.getTime() - days * 86_400_000));
    const owner = await User.create({ name: 'Auto owner', email: 'auto-owner@example.test', passwordHash: 'x', role: 'superadmin', active: true });
    const teacher = await User.create({ name: 'Auto teacher', email: 'auto-teacher@example.test', passwordHash: 'x', role: 'teacher', active: true });
    const year = Number(back(0).slice(0, 4)), start = { year: year - 1, month: 1 };
    const [mine, other, closed] = await CenterClassGroup.create([{ name: { bn: 'আমার' }, academicYear: year, active: true, teachers: [teacher._id] }, { name: { bn: 'অন্য' }, academicYear: year, active: true }, { name: { bn: 'পুরোনো' }, academicYear: year, active: false }]);
    // No fixed day off, so the test means the same on every weekday.
    await MasterRoutine.collection.insertMany([mine, other].map((group) => ({ classGroup: group._id, shift: 'morning', weekday: new Date(`${back(2)}T00:00:00Z`).getUTCDay(), active: true, dayType: 'class' })));
    const student = (id: string, classGroup: unknown, status = 'active') => CenterStudent.create({ studentId: id, name: { bn: id }, classGroup, status, guardianPhone: '01711000999', startMonth: start, feeHistory: [{ effectiveFrom: start, amount: 1000 }] });
    const [away, here, gone] = [await student('AU-1', mine._id), await student('AU-2', mine._id), await student('AU-3', mine._id, 'removed')];

    // 1. Missed rolls and students at risk.
    const marks = (status: string) => [{ student: away._id, status: 'absent' }, { student: here._id, status }, { student: gone._id, status: 'absent' }];
    await CenterAttendance.create([
      ...[9, 5, 4].map((days) => ({ classGroup: mine._id, day: back(days), marks: marks(days === 4 ? 'late' : 'absent'), recordedBy: owner._id })),
      { classGroup: other._id, day: back(9), marks: [], recordedBy: owner._id }, { classGroup: other._id, day: back(2), marks: [], recordedBy: owner._id },
      { classGroup: closed._id, day: back(9), marks: [], recordedBy: owner._id },
    ]);
    const office = `/admin/students/attendance?class=${mine._id}&day=${back(2)}`;
    assert.deepEqual(await missedRollWork(now), { count: 1, href: office }, 'one class missed one day; the taken roll and the closed class are not counted');
    assert.deepEqual(await missedRollWork(now, [String(mine._id)]), { count: 1, href: office.replace('/admin/students/', '/teacher/') });
    assert.equal((await missedRollWork(now, [])).count, 0, 'a teacher with no class has no roll');
    assert.deepEqual((await atRiskStudents(now)).map((row) => [row.studentId, row.absences, row.since]), [['AU-1', 3, back(9)]], 'came late once = not at risk; a removed student is not called');

    // 2. Families waiting, and the same counts in the morning list.
    await ParentCallback.create({ parent: teacher._id, name: 'Parent', phone: '01711000998', nextFollowUp: back(0), open: true });
    const call = (scheduledAt: Date, status = 'scheduled') => ({ day: dhakaDay(scheduledAt), time: '10:00', scheduledAt, assignedTo: owner._id, createdBy: owner._id, status });
    const lead = (id: string, appointment: object) => Lead.create({ leadId: id, date: back(0), studentName: id, phones: [{ original: '01712345678', normalized: '01712345678' }], callAppointments: [appointment] });
    await lead('AU-L1', call(new Date(now.getTime() - 3_600_000))); await lead('AU-L2', call(new Date(now.getTime() + 3 * 86_400_000))); await lead('AU-L3', call(new Date(now.getTime() - 3_600_000), 'done'));
    await Admission.collection.insertOne({ reference: 'AU', status: 'pending' }); await ContactMessage.collection.insertOne({ reference: 'AU', read: false });
    const waiting = await officeWaiting(true, false, now);
    assert.deepEqual(waiting, { waiting: { rolls: { count: 1, href: office }, atRisk: 1, callbacks: 1, calls: 1, jobs: 0, voices: 0, classes: undefined }, incomplete: false });
    assert.equal((await officeWaiting(false, false, now)).waiting.jobs, undefined, 'only a super admin hears about the jobs');
    const list = async (id: unknown, role: string) => Object.fromEntries((await loadMorningJobs({ id: String(id), role }, now)).items.map((item) => [item.key, item.count]));
    assert.deepEqual(await list(owner._id, 'staff'), { callbacks: 1, rolls: 1, admissions: 1, messages: 1 }, 'the front desk sees who is waiting');
    assert.deepEqual(await list(teacher._id, 'teacher'), { rolls: 1 }, 'a teacher sees only their own missed roll');

    // 3. Job records: the job's own answer is untouched; a failure names its steps; a cut-off run is found.
    const good = await recordJob('daily', answer({ ok: true }));
    assert.deepEqual([good.status, await good.json()], [200, { ok: true }], 'the answer still has its body');
    await recordJob('smsFlush', answer({ ok: true, failed: 3, pushFailed: [] }));
    assert.deepEqual((await jobRows()).map((row) => row.state), ['ok', 'ok', 'never', 'never'], 'failed SMS are the SMS page\'s business, not a failed job');
    await recordJob('daily', answer({ ok: false, error: 'partial_failure', failed: ['trim', 'purge.assets'] }, 503));
    await recordJob('smsFlush', answer({ ok: true, failed: 0, pushFailed: ['weekly'] }));
    await JobRun.create({ job: 'monthEnd', startedAt: new Date(Date.now() - 3_600_000) });
    assert.deepEqual((await jobRows()).map((row) => [row.state, row.failed]), [['failed', ['trim', 'purge.assets']], ['failed', ['weekly']], ['stopped', []], ['never', []]]);
    assert.equal(await jobsNeedingHelp(), 3);
    await recordJob('daily', answer({ error: 'unavailable' }, 503));
    assert.deepEqual((await jobRows())[0].failed, ['unavailable']);
    const create = JobRun.create; (JobRun as unknown as { create: unknown }).create = async () => { throw Error('record failed'); };
    assert.equal((await recordJob('daily', answer({ ok: true }))).status, 200, 'a record that cannot be written never stops the job');
    (JobRun as unknown as { create: unknown }).create = create;
    assert.deepEqual((await phoneReach()).rows.map((row) => [row.role, row.on, row.accounts]), [['parent', 0, 0], ['student', 0, 0], ['teacher', 0, 1], ['office', 0, 1]]);

    // 4. Regular expenses: last month's, once, with this month's amounts, all or none.
    const actor = String(owner._id), expense = (paidOn: string, category: string, payee: string, amount: number, status = 'valid') => ({ paidOn, category, payee, amount, status, recordedBy: owner._id });
    const [rahim, rent] = await CenterExpense.create([expense('2026-10-05', 'salary', 'Rahim', 12000), expense('2026-10-01', 'rent', 'Owner', 10000), expense('2026-10-07', 'supplies', 'Shop', 300), expense('2026-09-01', 'salary', 'Old', 1)]);
    assert.deepEqual((await missingRegularExpenses('2026-11')).map((row) => row.payee), ['Owner', 'Rahim']);
    const pick = [{ id: String(rahim._id), amount: '\u09e7\u09e8\u09eb\u09e6\u09e6' }, { id: String(rent._id), amount: '10000' }];
    assert.equal(await repeatRegularExpenses('2026-11-05', [pick[0], { ...pick[1], amount: '0' }], actor), null, 'one wrong amount');
    assert.equal(await CenterExpense.countDocuments({ paidOn: /^2026-11/ }), 0, 'writes nothing at all');
    assert.equal(await repeatRegularExpenses(dhakaDay(new Date(now.getTime() + 40 * 86_400_000)), pick, actor), 0, 'another month has its own list');
    const both = await Promise.all([repeatRegularExpenses('2026-11-05', pick, actor), repeatRegularExpenses('2026-11-05', pick, actor)]);
    assert.deepEqual([...both].sort(), [0, 2], 'two taps at once write each expense once');
    assert.deepEqual((await CenterExpense.find({ paidOn: '2026-11-05' }).sort({ amount: 1 }).lean()).map((row) => [row.category, row.payee, row.amount, String(row.recordedBy)]), [['rent', 'Owner', 10000, actor], ['salary', 'Rahim', 12500, actor]]);
    assert.equal(await CenterActivityLog.countDocuments({ action: 'expense.add' }), 2, 'each one is in the audit log');
    assert.equal(await repeatRegularExpenses('2026-11-05', pick, actor), 0, 'an old tab adds nothing');
    const today = dhakaDay(now), tomorrow = dhakaDay(new Date(now.getTime() + 86_400_000));
    if (tomorrow.slice(0, 7) === today.slice(0, 7)) {
      const before = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 2, 3)).toISOString().slice(0, 10);
      const source = await CenterExpense.create(expense(before, 'rent', 'Future', 5));
      assert.equal(await repeatRegularExpenses(tomorrow, [{ id: String(source._id), amount: '5' }], actor), null, 'never dated in the future');
    }
    console.log('Automation (DB): missed rolls and at-risk students are found once and only for active classes and students; waiting families and booked calls are counted; every job leaves a record that names what failed and never changes the job; regular expenses are written once, with this month\'s amounts, audited, all or none.');
  } finally { await mongoose.disconnect(); await mongo.stop(); }
}
main().then(() => process.exit(0), (error) => { console.error(error); process.exit(1); });
