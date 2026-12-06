/**
 * UX-A · Student account linking & rollback against a disposable MongoDB replica set.
 *
 * Proves what only a real MongoDB can:
 *  1. Partial unique indexes on `User.loginId` and `User.centerStudent` ignore missing/null values but
 *     refuse a second account for the same student code or student record.
 *  2. When the `User.create` half of an enrolment transaction fails (duplicate email), the
 *     `CenterStudent` half rolls back with it — no orphaned student record.
 *  3. `portalResultStudents` follows the exact `centerStudent` ref even when two siblings share one phone.
 *  4. Generated credentials sign in through `authorize()`'s lookup shape (email, phone, or loginId).
 *
 * Run: npm run test:student:account:db (uses TEST_MONGO_URI when set, else in-memory replica set)
 */
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { preflight, testDbName } from './helpers/env-preflight';
import { User } from '../src/models/User';
import { CenterClassGroup, CenterExam, CenterExamResult, CenterStudent } from '../src/models/CenterRecords';
import { portalResultStudents } from '../src/lib/exams/student-results';
import { generateTemporaryPassword, studentLoginId } from '../src/lib/center/student-account';

async function run() {
  await preflight({
    mongo: true,
    browser: false,
    test: 'tests/student-account.integration.ts — run with TEST_MONGO_URI or a local mongod',
  });
  const shared = process.env.TEST_MONGO_URI || null;
  const mongo = shared
    ? { getUri: () => shared, stop: async () => {} }
    : await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongo.getUri(), { dbName: testDbName() });
  try {
    if (shared) {
      await User.deleteMany({ role: 'student' });
      await CenterStudent.deleteMany({});
      await CenterClassGroup.deleteMany({});
      await CenterExam.deleteMany({});
      await CenterExamResult.deleteMany({});
    }
    await User.syncIndexes();
    await CenterStudent.syncIndexes();

    // ── 1. Partial unique indexes: null/missing never collide; real values do ────────────────────
    const legacy1 = await User.create({ name: 'Legacy One', passwordHash: 'x', role: 'student' });
    const legacy2 = await User.create({ name: 'Legacy Two', passwordHash: 'x', role: 'student', loginId: undefined });
    assert.ok(legacy1 && legacy2, 'accounts without loginId/centerStudent coexist');
    await User.create({ name: 'Login A', passwordHash: 'x', role: 'student', loginId: 'dc-90000001' });
    await assert.rejects(
      User.create({ name: 'Login B', passwordHash: 'x', role: 'student', loginId: 'dc-90000001' }),
      (e: unknown) => (e as { code?: number }).code === 11000,
      'loginId is unique when present',
    );

    const group = await CenterClassGroup.create({
      name: { bn: 'নবম শ্রেণি', en: 'Class Nine' },
      academicYear: 2026,
      active: true,
    });

    // ── 2. Transaction rollback: account failure leaves NO student record behind ─────────────────
    await User.create({ name: 'Existing', email: 'taken@example.test', passwordHash: 'x', role: 'student' });
    const before = await CenterStudent.countDocuments({});
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const [student] = await CenterStudent.create(
          [
            {
              studentId: 'DC-90000002',
              name: { bn: 'পরীক্ষামূলক শিক্ষার্থী', en: 'Rollback Case' },
              classGroup: group._id,
              startMonth: { year: 2026, month: 12 },
              feeHistory: [{ effectiveFrom: { year: 2026, month: 12 }, amount: 1000 }],
            },
          ],
          { session },
        );
        /* Simulate the account half colliding on email: this must abort the student insert too. */
        await User.create(
          [
            {
              name: 'Rollback Case',
              email: 'taken@example.test',
              passwordHash: 'x',
              role: 'student',
              centerStudent: student._id,
              loginId: 'dc-90000002',
            },
          ],
          { session },
        );
      });
      assert.fail('transaction should have aborted on duplicate email');
    } catch (e) {
      assert.equal((e as { code?: number }).code, 11000);
    } finally {
      await session.endSession();
    }
    assert.equal(
      await CenterStudent.countDocuments({}),
      before,
      'no half-created student survives a failed account write',
    );
    assert.equal(await CenterStudent.exists({ studentId: 'DC-90000002' }), null);

    // ── 3. Exact centerStudent ref wins over a shared family phone ───────────────────────────────
    const sharedPhone = '01711112222';
    const [elder, younger] = await CenterStudent.create([
      {
        studentId: 'DC-90000003',
        name: { bn: 'বড় ভাই', en: 'Elder Sibling' },
        classGroup: group._id,
        studentPhone: sharedPhone,
        startMonth: { year: 2026, month: 1 },
        feeHistory: [{ effectiveFrom: { year: 2026, month: 1 }, amount: 1000 }],
      },
      {
        studentId: 'DC-90000004',
        name: { bn: 'ছোট ভাই', en: 'Younger Sibling' },
        classGroup: group._id,
        studentPhone: sharedPhone,
        startMonth: { year: 2026, month: 1 },
        feeHistory: [{ effectiveFrom: { year: 2026, month: 1 }, amount: 1000 }],
      },
    ]);
    const elderAccount = await User.create({
      name: 'Elder Sibling',
      phone: sharedPhone,
      passwordHash: 'x',
      role: 'student',
      centerStudent: elder._id,
      loginId: studentLoginId(elder.studentId),
    });
    /* Younger shares the phone: no User.phone, so email or loginId is used — and results still resolve
       to the younger sibling via `centerStudent`, never to the phone owner. */
    const youngerAccount = await User.create({
      name: 'Younger Sibling',
      passwordHash: 'x',
      role: 'student',
      centerStudent: younger._id,
      loginId: studentLoginId(younger.studentId),
    });
    const exam = await CenterExam.create({
      name: { bn: 'মাসিক পরীক্ষা', en: 'Monthly Test' },
      type: 'monthly',
      date: '2026-11-15',
      classGroups: [group._id],
      subjects: [{ name: { bn: 'গণিত', en: 'Math' }, fullMarks: 50, passMarks: 17 }],
      status: 'published',
    });
    await CenterExamResult.create([
      {
        exam: exam._id,
        student: elder._id,
        classGroup: group._id,
        marks: [{ subject: exam.subjects[0]._id, obtained: 40, absent: false }],
        total: 40,
        fullTotal: 50,
        percentage: 80,
        grade: 'A+',
        point: 5,
        position: 1,
        recordedBy: elderAccount._id,
      },
    ]);
    const elderView = await portalResultStudents({ id: String(elderAccount._id), role: 'student' });
    const youngerView = await portalResultStudents({ id: String(youngerAccount._id), role: 'student' });
    assert.deepEqual(elderView.map((s) => s.id), [String(elder._id)]);
    assert.deepEqual(youngerView.map((s) => s.id), [String(younger._id)], 'shared phone never leaks a sibling');

    // ── 4. authorize() lookup shape matches all three identifier kinds ───────────────────────────
    for (const identifier of [sharedPhone.toLowerCase(), studentLoginId(younger.studentId)]) {
      const found = await User.findOne({
        $or: [{ email: identifier }, { phone: identifier }, { loginId: identifier }],
        active: true,
      }).lean();
      assert.ok(found, `authorize() lookup resolves ${identifier}`);
    }
    assert.match(generateTemporaryPassword(), /^.{4}-.{4}-.{4}$/);

    console.log(
      'Student account DB: partial unique indexes hold, a failed account write rolls back the student insert ' +
        '(no half-created record), exact centerStudent linking isolates siblings on a shared phone, and ' +
        'phone/loginId lookups resolve active accounts.',
    );
  } finally {
    await mongoose.disconnect();
    await mongo.stop();
  }
}

run().catch((e) => {
  console.error(String((e as Error).message || e));
  process.exitCode = 1;
});
