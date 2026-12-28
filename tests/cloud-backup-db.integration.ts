/**
 * The automatic cloud backup from end to end, against a disposable database and a pretend Google Drive:
 * copy the files, take the full copy, make room, read everything back, let a student go and bring them
 * back, and rebuild an empty database. Run: npm run test:cloud:db
 */
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import bcrypt from 'bcryptjs';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { restoreBackup } from '../scripts/restore-backup';
import { purgeRemovedStudents } from '../src/lib/center/student-purge';
import { archivedYears, keepStudent, moveOldYears, oldYearOf, returnStudent, studentFile } from '../src/lib/cloud/archive';
import { backupStream, KEEP_RUNS, runBackup, weeklyDue } from '../src/lib/cloud/backup';
import { copyFiles, letGoOfFiles, storedFile } from '../src/lib/cloud/files';
import { runCloudWork } from '../src/lib/cloud/job';
import { unpack } from '../src/lib/cloud/rows';
import { currentStore, readFile } from '../src/lib/cloud/store';
import { sealSecret } from '../src/lib/totp';
import { CenterAttendance } from '../src/models/CenterAttendance';
import { CenterHomework } from '../src/models/CenterHomework';
import { CenterProgress } from '../src/models/CenterProgress';
import { CenterClassGroup, CenterExam, CenterExamResult, CenterPayment, CenterSettings, CenterStudent } from '../src/models/CenterRecords';
import { CloudFile, CloudLink, CloudRun } from '../src/models/CloudFile';
import { MediaFile } from '../src/models/MediaFile';
import { User } from '../src/models/User';
import { fakeDrive, serveDrive } from './fake-drive';
import { preflight } from './helpers/env-preflight';

const SECRET = 'a-test-secret-that-is-long-enough-000', TOKEN = 'drive-password';
const later = () => Date.now() + 60_000;

async function run() {
  await preflight({ mongo: true, test: 'tests/cloud-backup-db.integration.ts' });
  const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  Object.assign(process.env, { CENTER_DATA_MODE: 'test', NEXTAUTH_SECRET: SECRET, NEXTAUTH_URL: 'http://localhost:3000', MONGODB_URI: mongo.getUri(), CLOUDINARY_CLOUD_NAME: '', CLOUDINARY_API_KEY: '', CLOUDINARY_API_SECRET: '' });
  const drive = fakeDrive(TOKEN), server = await serveDrive(drive), folder = mkdtempSync(join(tmpdir(), 'diction-restore-'));
  try {
    // Nothing connected: nothing is sent, nothing is deleted, and a purge works as it always did.
    assert.deepEqual(await runCloudWork({ deadline: later() }), { store: null, full: false });
    assert.equal((await runCloudWork({ deadline: later(), limit: 1 })).full, true, 'with nowhere to go, the owner hears about a filling database');
    assert.equal(await CloudFile.countDocuments(), 0);

    const owner = await User.create({ name: 'Owner', passwordHash: 'secret-hash', role: 'superadmin', email: 'owner@example.test' });
    const group = await CenterClassGroup.create({ name: { bn: 'সপ্তম শ্রেণি', en: 'Class 7' }, level: 'Class 7', academicYear: 2026, active: true, shift: 'সকাল', shifts: ['morning'], monthlyFee: 1000 });
    const pupil = (n: number, extra: object = {}) => CenterStudent.create({ studentId: `CL-${n}`, name: { bn: `শিক্ষার্থী ${n}`, en: `Student ${n}` }, classGroup: group._id, startMonth: { year: 2024, month: 1 }, guardianName: 'Guardian', guardianPhone: '01700000001', feeHistory: [{ effectiveFrom: { year: 2024, month: 1 }, amount: 1000 }], status: 'active', ...extra });
    const stays = await pupil(1), leaves = await pupil(2, { status: 'removed', removal: { leaveDate: '2026-11-20', reason: 'moved away', removedAt: new Date('2026-11-21'), removedBy: owner._id, purgeAt: new Date('2026-12-21') } });
    const exam = await CenterExam.create({ name: { bn: 'মাসিক', en: 'Monthly' }, type: 'monthly', date: '2026-10-10', classGroups: [group._id], subjects: [{ name: { bn: 'গণিত' }, fullMarks: 30, passMarks: 10 }], status: 'published', createdBy: owner._id });
    await CenterExamResult.create({ exam: exam._id, student: leaves._id, classGroup: group._id, marks: [], total: 25, fullTotal: 30, percentage: 83.3, grade: 'A+', recordedBy: owner._id });
    await CenterPayment.create({ student: leaves._id, classGroupAtPayment: group._id, type: 'monthly', academicYear: 2026, month: 10, amount: 1000, receiptNo: 'CL-R1', receiptKey: 'cl-r1', groupId: 'cl1', paidOn: '2026-10-03', receivedBy: owner._id });
    await CenterProgress.collection.insertOne({ student: leaves._id, month: '2026-10', note: 'good' } as never);
    const roll = (day: string, absent: unknown[] = []) => CenterAttendance.create({ classGroup: group._id, day, marks: [stays, leaves].map((s) => ({ student: s._id, status: absent.includes(s) ? 'absent' : 'present' })), recordedBy: owner._id });
    for (const [day, absent] of [['2024-02-03', []], ['2024-02-04', [stays]], ['2024-05-01', []], ['2025-03-01', []], ['2026-10-05', [leaves]]] as [string, unknown[]][]) await roll(day, absent);
    await CenterHomework.create({ classGroup: group._id, title: 'Sums', dueDate: '2024-02-05', createdBy: owner._id, submitted: [leaves._id] });
    const pictures = [];
    for (let i = 0; i < 4; i++) pictures.push(await MediaFile.create({ publicId: `p${i}`, url: `/x/${i}`, width: 10, height: 10, format: 'webp', bytes: 200_000, storage: 'mongo', data: Buffer.alloc(200_000, i + 1) }));
    const raw = (id: unknown) => mongoose.connection.db!.collection('mediafiles').findOne({ _id: id as mongoose.Types.ObjectId });

    await CloudLink.create({ key: 'drive', url: server.url, token: sealSecret(TOKEN, SECRET), linkedAt: new Date() });
    assert.equal(await currentStore(), 'drive');

    // 1. New files are copied once; the database keeps its own while there is room.
    assert.deepEqual(await copyFiles('drive', later()), { copied: 4, left: 0 });
    assert.deepEqual(await copyFiles('drive', later()), { copied: 0, left: 0 });
    assert.ok((await raw(pictures[0]._id))?.data, 'copied, not moved');
    assert.ok([...drive.files.values()].every((file) => file.bytes.subarray(0, 4).toString() === 'DCB1' && !file.bytes.includes('Student')), 'only locked files leave');

    // 2. The full copy, cut off after no time at all, goes on where it stopped.
    assert.equal(await weeklyDue(), true);
    assert.equal((await runBackup('drive', Date.now() - 1)).finished, false);
    assert.equal(await weeklyDue(), true, 'an unfinished copy is still due');
    const first = await runBackup('drive', later());
    assert.equal(first.finished, true); assert.equal(await CloudRun.countDocuments(), 1); assert.equal(await weeklyDue(), false);
    assert.ok((await CenterSettings.findOne({ key: 'main' }).lean<{ lastBackupAt?: Date }>())?.lastBackupAt, 'the monthly reminder stands down');
    const run = await CloudRun.findOne().lean();
    assert.equal(await backupStream(String(new mongoose.Types.ObjectId())), null);
    const download = Buffer.from(await new Response(await backupStream(String(run!._id))).arrayBuffer()), lines = unpack(download);
    for (const table of ['users', 'centerstudents', 'centerpayments', 'centerattendances', 'centerhomeworks', 'mediafiles', 'cloudfiles']) assert.ok(lines.some((line) => line.c === table), `${table} is in the copy`);
    assert.ok(!lines.some((line) => ['cloudlinks', 'cloudruns', 'ratelimits', '_complete'].includes(line.c)));
    assert.ok(!JSON.stringify(lines).includes('secret-hash'), 'a downloaded copy carries no password');
    assert.ok(lines.filter((line) => line.c === 'cloudfiles').every((line) => !line.d.key) && lines.filter((line) => line.c === 'mediafiles').every((line) => !line.d.data));
    const gz = join(folder, 'copy.jsonl.gz'); writeFileSync(gz, download);

    // 3. Making room: only checked copies are let go of, oldest first, and the file still opens.
    const sick = await CloudFile.findOne({ kind: 'file', source: pictures[0]._id }).lean(), sickBytes = drive.files.get(sick!.ref)!.bytes;
    drive.files.get(sick!.ref)!.bytes = Buffer.concat([sickBytes.subarray(0, -1), Buffer.from([sickBytes.at(-1)! ^ 1])]);
    drive.files.delete((await CloudFile.findOne({ kind: 'file', source: pictures[1]._id }).lean())!.ref);
    assert.equal(await letGoOfFiles(1, later()), 200_000, 'a broken copy and a lost one are passed over');
    assert.ok((await raw(pictures[0]._id))?.data && (await raw(pictures[1]._id))?.data, 'and the database keeps its own');
    drive.down = true;
    await assert.rejects(letGoOfFiles(1, later()), 'a cloud that does not answer stops the work'); assert.equal(await CloudFile.countDocuments({ kind: 'file' }), 2);
    drive.down = false; drive.files.delete(sick!.ref);
    assert.deepEqual(await copyFiles('drive', later()), { copied: 2, left: 0 }, 'both are copied again');
    assert.equal(await letGoOfFiles(300_000, later()), 400_000);
    assert.equal((await raw(pictures[0]._id))?.data, undefined); assert.ok((await raw(pictures[3]._id))?.data);
    for (const [i, picture] of pictures.entries()) assert.deepEqual(await storedFile('mediafiles', picture._id, (await raw(picture._id))?.data as never), Buffer.alloc(200_000, i + 1), `picture ${i}`);
    drive.down = true;
    await assert.rejects(storedFile('mediafiles', pictures[0]._id, undefined), /access/);
    drive.down = false;

    // 4. Old years: two years stay, the older one moves whole and can be read for one student.
    assert.equal(await moveOldYears('drive', 2026, later()), 4);
    assert.deepEqual((await CenterAttendance.find().sort({ day: 1 }).lean()).map((row) => row.day), ['2025-03-01', '2026-10-05']);
    assert.equal(await moveOldYears('drive', 2026, later()), 0); assert.deepEqual(await archivedYears(), [2024]);
    assert.deepEqual(await oldYearOf(String(stays._id), 2024), { months: [{ month: '2024-02', came: 1, held: 2 }, { month: '2024-05', came: 1, held: 1 }], homework: [{ title: 'Sums', dueDate: '2024-02-05', done: false }] });
    assert.equal((await oldYearOf(String(leaves._id), 2024)).homework[0].done, true);
    assert.deepEqual(await oldYearOf(String(new mongoose.Types.ObjectId()), 2024), { months: [], homework: [] });

    // 5. A student whose days are over: kept in the cloud first, or not erased at all.
    drive.down = true;
    assert.deepEqual(await purgeRemovedStudents(new Date('2026-12-29'), keepStudent), { purged: 0, logged: 0, failed: 1 });
    assert.ok(await CenterStudent.exists({ _id: leaves._id })); assert.equal(await CenterProgress.countDocuments({ student: leaves._id }), 1);
    drive.down = false;
    assert.equal((await purgeRemovedStudents(new Date('2026-12-29'), keepStudent)).purged, 1);
    assert.equal(await CenterStudent.countDocuments(), 1); assert.equal(await CenterPayment.countDocuments(), 1, 'money stays in the database');
    const card = await CloudFile.findOne({ kind: 'student' }).lean();
    assert.deepEqual({ ...card!.label }, { studentId: 'CL-2', name: 'শিক্ষার্থী 2 / Student 2', phone: '01700000001', className: 'সপ্তম শ্রেণি', leaveDate: '2026-11-20' });
    const record = (await studentFile(String(card!._id)))!;
    assert.deepEqual([...new Set(record.map((line) => line.c))].sort(), ['centerattendances', 'centerexamresults', 'centerexams', 'centerpayments', 'centerprogresses', 'centerstudents']);
    assert.ok(record.filter((line) => line.c === 'centerattendances').every((line) => (line.d.marks as unknown[]).length === 1), 'nobody else’s marks are in the file');

    const other = await pupil(2);
    assert.equal(await returnStudent(String(card!._id), new Date('2027-02-01')), 'taken');
    await CenterStudent.deleteOne({ _id: other._id });
    assert.equal(await returnStudent(String(card!._id), new Date('2027-02-01')), 'ok');
    const back = await CenterStudent.findById(leaves._id).lean<{ status: string; removal: { purgeAt: Date; leaveDate: string }; feeHistory: { amount: number }[] }>();
    assert.equal(back?.status, 'removed'); assert.equal(back?.removal.purgeAt.toISOString().slice(0, 10), '2027-02-01'); assert.equal(back?.feeHistory[0].amount, 1000);
    assert.equal(await CenterProgress.countDocuments({ student: leaves._id }), 1);
    assert.equal(await returnStudent(String(card!._id), new Date()), 'gone', 'the file went when the record came back');

    // 6. The nightly job makes room by itself, keeps four copies, and forgets the copy of an erased picture.
    const work = await runCloudWork({ deadline: later(), limit: 1_000_000 });
    assert.ok('madeRoom' in work && work.madeRoom!.freed >= 200_000);
    await MediaFile.deleteOne({ _id: pictures[3]._id }); await copyFiles('drive', later());
    assert.equal(await CloudFile.countDocuments({ kind: 'file' }), 3);
    for (let i = 0; i < KEEP_RUNS; i++) await runBackup('drive', later());
    assert.equal(await CloudRun.countDocuments(), KEEP_RUNS);
    const parts = await CloudFile.find({ kind: 'backup' }).distinct('group'); assert.equal(parts.length, KEEP_RUNS, 'the files of older copies are gone too');
    for (const file of await CloudFile.find().lean()) assert.ok(drive.files.has(file.ref)); assert.equal(drive.files.size, await CloudFile.countDocuments(), 'nothing is left lying about in the Drive');

    // 7. Rebuild. A database that holds something is refused; an empty one becomes the same centre again.
    await assert.rejects(restoreBackup(mongoose.connection.db!, gz), /not empty/);
    const client = mongoose.connection.getClient(), fromFile = client.db('from_file');
    const one = await restoreBackup(fromFile, gz);
    assert.equal(one.rows, lines.length); assert.equal(await fromFile.collection('centerpayments').countDocuments(), 1);
    const boss = await fromFile.collection('users').findOne({ role: 'superadmin' });
    assert.ok(one.password && await bcrypt.compare(one.password, boss!.passwordHash) && boss!.mustChangePassword);
    const locked = join(folder, 'drive'); await import('node:fs/promises').then((fs) => fs.mkdir(locked));
    for (const file of drive.files.values()) writeFileSync(join(locked, file.name), file.bytes);
    const fromDrive = client.db('from_drive'), two = await restoreBackup(fromDrive, locked, SECRET);
    assert.equal(two.password, null, 'the locked copy still has the real passwords'); assert.equal(two.files, 3);
    assert.equal((await fromDrive.collection('users').findOne({ role: 'superadmin' }))?.passwordHash, 'secret-hash');
    assert.deepEqual(Buffer.from((await fromDrive.collection('mediafiles').findOne({ _id: pictures[0]._id }))!.data.buffer), Buffer.alloc(200_000, 1), 'with its pictures inside again');
    const [was, is] = await Promise.all([mongoose.connection.db!, fromDrive].map((db) => db.collection('centerstudents').find().sort({ _id: 1 }).toArray()));
    assert.deepEqual(is, was, 'every student is exactly the same');
    await assert.rejects(restoreBackup(client.db('wrong'), locked, 'another secret'));
    // A copy that was cut off is never taken for a whole one.
    for (const name of [...drive.files.values()].map((file) => file.name).filter((name) => name.includes('-complete-1-'))) rmSync(join(locked, name));
    await assert.rejects(restoreBackup(client.db('half'), locked, SECRET), /No complete backup/);

    const link = await CloudFile.findOne({ kind: 'file' }).lean();
    await CloudFile.updateOne({ _id: link!._id }, { $unset: { key: '' } });
    assert.equal((await readFile(link!._id)).length, 200_000, 'the server secret opens a file whose key was lost');
    console.log('Cloud backup: copied, checked, moved, read back, a student returned, four copies kept, and an empty database rebuilt exactly.');
  } finally { rmSync(folder, { recursive: true, force: true }); await server.close(); await mongoose.disconnect(); await mongo.stop(); }
}
run().then(() => process.exit(0)).catch((error) => { console.error(error); process.exit(1); });
