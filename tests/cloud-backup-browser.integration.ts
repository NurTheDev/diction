/**
 * The backup page in a real browser: the owner links a (pretend) Google Drive in five steps, takes a full
 * copy and downloads it; a student whose record is only in the cloud is found, read and brought back; staff see
 * none of it. Needs a running test-mode app: TEST_ORIGIN and TEST_MONGO_URI (docs/STALE-TESTS.md).
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { chromium } from 'playwright';
import { unpack } from '../src/lib/cloud/rows';
import { seal, sha256 } from '../src/lib/cloud/seal';
import { lineOf, pack } from '../src/lib/cloud/rows';
import { CenterStudent } from '../src/models/CenterRecords';
import { CloudFile, CloudLink, CloudRun } from '../src/models/CloudFile';
import { User } from '../src/models/User';
import { fakeDrive, serveDrive } from './fake-drive';

const origin = process.env.TEST_ORIGIN, uri = process.env.TEST_MONGO_URI, shots = process.env.SHOT_DIR;
if (!origin || !uri || !/127\.0\.0\.1|localhost/.test(uri)) throw Error('Set TEST_ORIGIN and a local TEST_MONGO_URI');
const tag = randomBytes(3).toString('hex'), password = 'Cloud-Backup-2026!';

async function main() {
  await mongoose.connect(uri!, { dbName: process.env.TEST_MONGO_DB || 'dictioncoaching_test' });
  const drive = fakeDrive('not yet'), server = await serveDrive(drive), browser = await chromium.launch(), hash = await bcrypt.hash(password, 12);
  const person = (name: string, role: string) => User.create({ name: `${name} ${tag}`, email: `cb-${name}-${tag}@example.test`, passwordHash: hash, role, active: true });
  const [owner, staff] = [await person('owner', 'superadmin'), await person('admin', 'admin')];
  try {
    const login = async (email: string, viewport = { width: 1280, height: 860 }) => {
      const context = await browser.newContext({ viewport }), { csrfToken } = await (await context.request.get(`${origin}/api/auth/csrf`)).json() as { csrfToken: string };
      await context.request.post(`${origin}/api/auth/callback/credentials`, { form: { csrfToken, identifier: email, password, callbackUrl: `${origin}/en` } });
      const page = await context.newPage(); page.setDefaultTimeout(20000); return page;
    };
    const page = await login(owner.email!), errors: string[] = []; page.on('pageerror', (error) => errors.push(error.message));
    const shot = async (name: string, on = page) => { if (shots) await on.screenshot({ path: `${shots}/${name}.png`, fullPage: true }); };
    const fits = async (on = page) => assert.ok(await on.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, 'no sideways scroll');

    // Linking: the script on the page is the one the Drive runs; a wrong address and a shut door say so.
    await page.goto(`${origin}/bn/admin/backup`, { waitUntil: 'networkidle' });
    assert.equal(await page.locator('[data-cloud-backup]').getAttribute('data-store'), 'none');
    await page.locator('[data-drive-setup] summary').click(); await page.locator('[data-drive-start]').click();
    const script = await page.locator('[data-drive-script]').inputValue(), token = /var TOKEN = '([a-f0-9]{48})'/.exec(script)?.[1];
    assert.ok(token); await shot('cloud-link');
    const connect = async (url: string) => { await page.locator('[data-drive-setup] input[name=url]').fill(url); await page.locator('[data-drive-finish]').click(); };
    await connect('https://example.com/exec'); await page.locator('[data-drive-state=url]').waitFor();
    drive.down = true; await connect(server.url); await page.locator('[data-drive-state=access]').waitFor(); drive.down = false;
    await connect(server.url); await page.locator('[data-drive-state=token]').waitFor();
    assert.ok(!(await CloudLink.findOne().lean())?.linkedAt);
    drive.load(token!); await connect(server.url); await page.locator('[data-drive-state=ok]').waitFor();
    assert.equal(drive.files.size, 0, 'the test file is taken away again');
    assert.ok(!(await CloudLink.findOne().lean())!.token.includes(token!), 'the password is locked in the database');

    // A full copy, and its download.
    await page.reload({ waitUntil: 'networkidle' }); assert.equal(await page.locator('[data-cloud-backup]').getAttribute('data-store'), 'drive');
    await page.locator('[data-cloud-now]').click(); await page.locator('[data-cloud-answer=done]').waitFor({ timeout: 90_000 });
    await page.locator('[data-cloud-run]').first().waitFor(); await shot('cloud-panel');
    const href = await page.locator('[data-cloud-download]').first().getAttribute('href'), file = await page.context().request.get(origin + href!);
    assert.match(file.headers()['content-disposition'], /diction-full-backup-\d{4}-\d\d-\d\d\.jsonl\.gz/);
    const lines = unpack(await file.body());
    assert.ok(lines.some((line) => line.c === 'centerstudents')); assert.ok(!JSON.stringify(lines).includes(hash), 'without passwords');
    await page.setViewportSize({ width: 390, height: 844 }); await fits(); await shot('cloud-panel-phone'); await page.setViewportSize({ width: 1280, height: 860 });

    // An old student: only in the cloud, found by phone number, read, and brought back.
    const _id = new mongoose.Types.ObjectId(), classGroup = new mongoose.Types.ObjectId(), exam = new mongoose.Types.ObjectId();
    const data = pack([
      lineOf('centerstudents', { _id, studentId: `OLD-${tag}`, name: { bn: `Karim ${tag}`, en: `Karim ${tag}` }, classGroup, status: 'removed', guardianName: 'Father', guardianPhone: '01711111111', startMonth: { year: 2024, month: 1 }, admissionDate: '2024-01-05', feeHistory: [{ effectiveFrom: { year: 2024, month: 1 }, amount: 900 }], classHistory: [], holds: [], removalHistory: [], revision: 0, removal: { leaveDate: '2026-06-30', reason: 'Moved to another town', removedBy: owner._id, removedAt: new Date('2026-06-30'), purgeAt: new Date('2026-07-30') } }),
      lineOf('centerpayments', { _id: new mongoose.Types.ObjectId(), student: _id, type: 'monthly', month: 5, academicYear: 2026, amount: 900, receiptNo: 'R-77', status: 'valid', paidOn: '2026-05-04' }),
      lineOf('centerexams', { _id: exam, name: { bn: 'May test', en: 'May test' }, date: '2026-05-20' }), lineOf('centerexamresults', { _id: new mongoose.Types.ObjectId(), exam, student: _id, total: 24, fullTotal: 30, percentage: 80, grade: 'A+' }),
      lineOf('centerattendances', { _id: new mongoose.Types.ObjectId(), day: '2026-05-06', classGroup, marks: [{ student: _id, status: 'present' }] }),
    ]);
    const { blob, key } = seal(data, 'whatever'); drive.files.set('old', { id: 'old', name: 'old', bytes: blob, folder: 'home', trashed: false });
    const card = await CloudFile.create({ kind: 'student', group: 'student', source: _id, name: 'old', store: 'drive', ref: 'old', key, sha256: sha256(data), bytes: blob.length, rows: 5, label: { studentId: `OLD-${tag}`, name: `Karim ${tag}`, phone: '01711111111', className: 'Class 7', leaveDate: '2026-06-30' } });
    const office = await login(staff.email!); office.on('pageerror', (error) => errors.push(error.message));
    await office.goto(`${origin}/bn/admin/students/removed`, { waitUntil: 'networkidle' });
    await office.locator('[data-old-students] input[name=q]').fill('০১৭১১১১১১১১'); await office.locator('[data-old-students] form button').click(); // i18n-scan-allow
    await office.locator('[data-old-open]').first().waitFor(); await shot('cloud-old-list', office);
    await office.goto(`${origin}/en/admin/students/removed/${card._id}`, { waitUntil: 'networkidle' }); await shot('cloud-old-student', office);
    const words = await office.locator('[data-old-student=read]').innerText();
    for (const part of [`Karim ${tag}`, 'May 2026', 'R-77', 'May test', '24 / 30', 'A+', 'Came 1 of 1 days', 'Moved to another town']) assert.ok(words.includes(part), `${part} is shown`);
    assert.equal(await office.locator('.admin-danger').count(), 0, 'only the owner may erase the last copy');
    await office.setViewportSize({ width: 390, height: 844 }); await fits(office); await shot('cloud-old-phone', office);
    drive.down = true; await office.reload(); await office.locator('[data-old-student=unread]').waitFor(); drive.down = false; await office.reload({ waitUntil: 'networkidle' });
    await office.locator('[data-old-back]').click(); await office.locator('[data-old-answer=back]').waitFor(); assert.ok((await office.locator('.center-preview-row').allInnerTexts()).some((text) => text.includes(`Karim ${tag}`)), 'the usual restore form is on the same page');
    assert.equal((await CenterStudent.findById(_id).lean<{ status: string }>())?.status, 'removed'); assert.ok(!drive.files.has('old'));

    // Everybody else is turned away.
    await office.goto(`${origin}/en/admin/backup`); assert.equal(await office.locator('[data-cloud-backup]').count(), 0);
    const refused = await office.context().request.get(origin + href!); assert.ok(!(refused.headers()['content-type'] || '').includes('gzip'));
    assert.deepEqual(errors, []);
    console.log('Cloud backup screens: linked in five steps, a full copy taken and downloaded, an old student found, read and brought back, staff kept out of the backup.');
  } finally {
    await Promise.all([User.deleteMany({ _id: { $in: [owner._id, staff._id] } }), CenterStudent.deleteMany({ studentId: `OLD-${tag}` }), CloudFile.deleteMany({}), CloudRun.deleteMany({}), CloudLink.deleteMany({})]);
    await browser.close(); await server.close(); await mongoose.disconnect();
  }
}
main().then(() => process.exit(0)).catch((error) => { console.error(error); process.exit(1); });
