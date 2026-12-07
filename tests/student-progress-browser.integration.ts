/**
 * Isolated end-to-end proof for Student Progress. Starts a disposable replica set and a production
 * Next server, then uses real credential sessions and a real Chromium browser. Never reads MONGODB_URI
 * from the environment or deletes an existing collection. Run after `npm run build` with
 * `npm run test:progress:browser` on a runner with Playwright Chromium and a mongod binary.
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { spawn, type ChildProcess } from 'node:child_process';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { preflight } from './helpers/env-preflight';
import { User } from '../src/models/User';
import { CenterStudent, CenterClassGroup, CenterExam, CenterExamResult, CenterSettings } from '../src/models/CenterRecords';
import { CenterProgress } from '../src/models/CenterProgress';
import { dhakaCalendar } from '../src/lib/center/month-status';
import { previousMonth } from '../src/lib/progress/rules';

const port = 3187;
const origin = `http://127.0.0.1:${port}`;
const dbName = 'dictioncoaching_test';
const today = dhakaCalendar(new Date());
const month = previousMonth(`${today.year}-${String(today.month).padStart(2, '0')}`);
const secretNote = 'VISIBLE_ONLY_AFTER_PUBLISH';
const revisedNote = 'REVISED_FAMILY_NOTE';

async function ready(server: ChildProcess): Promise<void> {
  for (let attempt = 0; attempt < 90; attempt++) {
    if (server.exitCode !== null) throw Error('Isolated Next server stopped before answering');
    try {
      if ((await fetch(`${origin}/api/auth/csrf`, { signal: AbortSignal.timeout(1500) })).ok) return;
    } catch { /* wait until the production server starts */ }
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  throw Error('Isolated Next server did not answer within 90 seconds');
}

async function run() {
  await preflight({ mongo: true, browser: true, test: 'Student Progress isolated browser and database suite' });
  const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  let server: ChildProcess | undefined;
  let browser: Browser | undefined;
  const sessions: BrowserContext[] = [];
  let logs = '';
  try {
    const uri = mongo.getUri();
    // The replica set belongs to this process. Use a dedicated test database; never use a real URI.
    await mongoose.connect(uri, { dbName });
    const password = randomBytes(18).toString('base64url') + 'Aa1!';
    const hash = await bcrypt.hash(password, 10);
    const makeUser = (name: string, role: 'admin'|'teacher'|'staff'|'exam_manager'|'student'|'parent', phone?: string) =>
      User.create({ name, email: `${name.toLowerCase().replace(/\s+/g, '-')}-progress@example.test`,
        passwordHash: hash, role, phone, active: true });
    const [admin, teacher, outsider, staff, manager, studentUser, parent, otherParent] = await Promise.all([
      makeUser('Progress Admin','admin'), makeUser('Progress Teacher','teacher'),
      makeUser('Other Teacher','teacher'), makeUser('Progress Staff','staff'),
      makeUser('Exam Manager','exam_manager'), makeUser('Progress Student','student','01811000011'),
      makeUser('Progress Parent','parent','01711000011'), makeUser('Other Parent','parent','01711000099'),
    ]);
    const [a, b] = await CenterClassGroup.create([
      { name: { bn: 'নমুনা নবম ক', en: 'Sample Nine A' }, academicYear: Number(month.slice(0,4)), active: true, teachers: [teacher._id] },
      { name: { bn: 'নমুনা নবম খ', en: 'Sample Nine B' }, academicYear: Number(month.slice(0,4)), active: true, teachers: [outsider._id] },
    ]);
    const studentRecord = (id: string, group: typeof a, guardianPhone: string, studentPhone: string) =>
      CenterStudent.create({ studentId: id, name: { bn: `নমুনা ${id}`, en: `Sample ${id}` }, classGroup: group._id,
        guardianName: 'Sample guardian', guardianPhone, studentPhone, admissionDate: '2025-01-01',
        startMonth: { year: 2025, month: 1 }, feeHistory: [{ effectiveFrom: { year: 2025, month: 1 }, amount: 7851 }] });
    const [s1, sibling, other] = await Promise.all([
      studentRecord('PROG-1', a, '01711000011', '01811000011'),
      studentRecord('PROG-2', a, '01711000011', '01811000022'),
      studentRecord('PROG-3', b, '01711000099', '01811000033'),
    ]);
    await User.updateOne({ _id: studentUser._id }, { $set: { centerStudent: s1._id } });
    const exam = await CenterExam.create({ name: { bn: 'মাসিক পরীক্ষা', en: 'Monthly exam' },
      date: `${month}-10`, type: 'monthly', classGroups: [a._id],
      subjects: [{ name: { bn: 'গণিত', en: 'Math' }, fullMarks: 100, passMarks: 33 }], status: 'published' });
    await CenterExamResult.create({ exam: exam._id, student: s1._id, classGroup: a._id,
      marks: [{ subject: exam.subjects[0]._id, obtained: 85, absent: false }],
      total: 85, fullTotal: 100, percentage: 85, grade: 'A', recordedBy: admin._id });

    server = spawn(process.execPath, [require.resolve('next/dist/bin/next'), 'start', '-H', '0.0.0.0', '-p', String(port)], {
      cwd: process.cwd(), env: { ...process.env, CENTER_DATA_MODE: 'test', MONGODB_URI: uri,
        NEXTAUTH_SECRET: randomBytes(40).toString('base64url'), NEXTAUTH_URL: origin,
        AUTH_URL: origin, AUTH_TRUST_HOST: 'true', PREVIEW_WITHOUT_SERVICES: '0' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    server.stdout?.on('data', chunk => { logs = (logs + String(chunk)).slice(-6000); });
    server.stderr?.on('data', chunk => { logs = (logs + String(chunk)).slice(-6000); });
    await ready(server);
    browser = await chromium.launch({ headless: true });
    const login = async (account: typeof admin, landing: string) => {
      const context = await browser!.newContext({ viewport: { width: 1280, height: 900 } });
      sessions.push(context);
      const csrf = await (await context.request.get(`${origin}/api/auth/csrf`)).json() as { csrfToken: string };
      const response = await context.request.post(`${origin}/api/auth/callback/credentials`, { headers: { origin },
        form: { csrfToken: csrf.csrfToken, identifier: account.email!, password, callbackUrl: origin + landing } });
      const page = await context.newPage();
      await page.goto(origin + landing, { waitUntil: 'domcontentloaded' });
      await page.waitForLoadState('networkidle', { timeout: 30000 }).catch(() => {});
      assert.ok(!page.url().includes('/login') && page.url().includes(landing.split('?')[0]),
        `${account.role} signed in at ${landing}; callback=${response.status()} ${response.url()}; page=${page.url()}`);
      return page;
    };
    const goto = async (page: Page, route: string) => {
      await page.goto(origin + route, { waitUntil: 'domcontentloaded' });
      await page.waitForLoadState('networkidle', { timeout: 30000 }).catch(() => {});
    };
    const route = `/en/admin/students/progress?class=${a._id}&month=${month}`;
    const teacherRoute = `/en/teacher/progress?class=${a._id}&month=${month}`;
    const report = (page: Page) => page.locator('.progress-row').filter({ hasText: 'Sample PROG-1' });
    const adminPage = await login(admin, route);
    const teacherPage = await login(teacher, teacherRoute);
    const studentPage = await login(studentUser, '/en/dashboard/progress');
    const parentPage = await login(parent, '/en/parent/progress');
    const staffPage = await login(staff, route);
    const managerPage = await login(manager, route);
    const outsiderPage = await login(outsider, `/en/teacher/progress?class=${a._id}&month=${month}`);
    assert.equal(await outsiderPage.locator('.progress-row').filter({ hasText: 'Sample PROG-1' }).count(), 0,
      'a teacher assigned to another class cannot see this student');
    const unrelatedPage = await login(otherParent, '/en/parent/progress');
    await unrelatedPage.getByText(/PROG-3/).first().waitFor({ timeout: 30000 });
    assert.ok((await unrelatedPage.locator('.portal-card').first().innerText()).includes('PROG-3'),
      `other guardian view: ${unrelatedPage.url()} / ${(await unrelatedPage.locator('body').innerText()).slice(0, 500)}`);
    assert.ok(!(await unrelatedPage.locator('.portal-card').first().innerText()).includes('PROG-1'));

    // Teacher enters the monthly review; neither portal may see it until an authorized publish.
    let row = report(teacherPage);
    await row.locator('[name=held]').fill('20');
    await row.locator('[name=attended]').fill('18');
    for (const key of ['homework', 'focus', 'behavior', 'writing']) await row.locator(`[name=${key}]`).selectOption('4');
    await row.locator('[name=writingFeedback]').fill('Clearer steps in written solutions.');
    await row.locator('[name=familyNote]').fill(secretNote);
    await row.locator('button[value=save]').click();
    await teacherPage.waitForURL(/\/en\/teacher\/progress.*notice=saved/);
    let doc = await CenterProgress.findOne({ student: s1._id, month });
    assert.equal(doc?.draft.familyNote, secretNote);
    assert.equal(doc?.published, null);
    await goto(studentPage, '/en/dashboard/progress');
    assert.equal(await studentPage.locator('[data-progress-report]').count(), 0);
    assert.ok(!(await studentPage.locator('body').innerText()).includes(secretNote));
    await goto(parentPage, '/en/parent/progress');
    assert.equal(await parentPage.locator('[data-progress-report]').count(), 0);
    assert.ok(!(await parentPage.locator('body').innerText()).includes(secretNote));

    // Staff may save a sibling's draft but cannot publish; an exam manager may publish.
    row = staffPage.locator('.progress-row').filter({ hasText: 'Sample PROG-2' });
    await row.locator('[name=held]').fill('20');
    await row.locator('[name=attended]').fill('17');
    for (const key of ['homework', 'focus', 'behavior', 'writing']) await row.locator(`[name=${key}]`).selectOption('3');
    await row.locator('button[value=save]').click();
    await staffPage.waitForURL(/\/en\/admin\/students\/progress.*notice=saved/);
    assert.equal(await staffPage.locator('button[value=publish]').count(), 0);
    await goto(managerPage, route);
    await report(managerPage).locator('button[value=publish]').click();
    await managerPage.waitForURL(/\/en\/admin\/students\/progress.*notice=saved/);
    doc = await CenterProgress.findOne({ student: s1._id, month });
    assert.equal(doc?.published?.assessment.familyNote, secretNote);
    assert.equal(doc?.published?.exams[0]?.percentage, 85);
    assert.equal(doc?.published?.index.coverage, 100);
    await goto(studentPage, '/en/dashboard/progress');
    const own = await studentPage.locator('.progress-report').innerText();
    assert.ok(own.includes(secretNote) && own.includes('Monthly exam'));
    assert.ok(!own.includes('PROG-2') && !own.includes('7851') && !own.includes('01711000011'));
    await goto(parentPage, '/en/parent/progress');
    assert.equal(await parentPage.locator('[data-progress-report]').count(), 1);
    assert.ok((await parentPage.locator('.progress-report').innerText()).includes(secretNote));
    await goto(parentPage, `/en/parent/progress?student=${other._id}`);
    assert.ok(!(await parentPage.locator('body').innerText()).includes('PROG-3'),
      'a guessed child id cannot switch the guardian to another family');

    // Published data stays frozen while a teacher changes a draft. A correction needs a reason.
    await goto(teacherPage, teacherRoute);
    row = report(teacherPage);
    await row.locator('[name=familyNote]').fill(revisedNote);
    await row.locator('button[value=save]').click();
    await teacherPage.waitForURL(/\/en\/teacher\/progress.*notice=saved/);
    await goto(studentPage, '/en/dashboard/progress');
    assert.ok((await studentPage.locator('.progress-report').innerText()).includes(secretNote));
    assert.ok(!(await studentPage.locator('.progress-report').innerText()).includes(revisedNote));
    await goto(adminPage, route);
    await report(adminPage).locator('button[value=publish]').click();
    await adminPage.waitForURL(/\/en\/admin\/students\/progress.*error=REASON_REQUIRED/);
    row = report(adminPage);
    await row.locator('[name=reason]').fill('Reviewed writing progress with the teacher.');
    await row.locator('button[value=publish]').click();
    await adminPage.waitForURL(/\/en\/admin\/students\/progress.*notice=saved/);
    doc = await CenterProgress.findOne({ student: s1._id, month });
    assert.equal(doc?.history.length, 1);
    assert.equal(doc?.history[0].assessment.familyNote, secretNote);
    assert.equal(doc?.published?.assessment.familyNote, revisedNote);
    await goto(studentPage, '/en/dashboard/progress');
    const published = await studentPage.locator('.progress-report').innerText();
    assert.ok(published.includes(revisedNote) && !published.includes(secretNote));
    await goto(adminPage, `/en/admin/students/${s1._id}/progress/print`);
    assert.equal(await adminPage.locator('.progress-print button').count(), 1);
    assert.ok((await adminPage.locator('.progress-print').innerText()).includes(revisedNote));
    await adminPage.emulateMedia({ media: 'print' });
    assert.equal(await adminPage.locator('.admin-sidebar').evaluate(el => getComputedStyle(el).display), 'none');
    await adminPage.emulateMedia({ media: 'screen' });
    await CenterSettings.updateOne({ key: 'main' }, { $set: { disabledRoles: ['parent'] } }, { upsert: true });
    await goto(parentPage, '/en/parent/progress');
    assert.equal(await parentPage.locator('[data-progress-report]').count(), 0);
    await CenterClassGroup.updateOne({ _id: a._id }, { $set: { teachers: [] } });
    await goto(teacherPage, teacherRoute);
    assert.equal(await teacherPage.locator('.progress-row').count(), 0,
      'revoking the class assignment takes effect without a new login');
    console.log('Student Progress browser + DB: role scope, drafts, staff entry, manager publish, exam snapshot, family privacy, corrections, print and revocation passed.');
  } catch (error) {
    console.error('Isolated app log tail:', logs);
    throw error;
  } finally {
    for (const context of sessions) await context.close().catch(() => {});
    await browser?.close();
    if (server && server.exitCode === null) {
      server.kill('SIGTERM');
      await Promise.race([new Promise(resolve => server!.once('exit', resolve)),
        new Promise(resolve => setTimeout(resolve, 3000))]);
    }
    await mongoose.disconnect();
    await mongo.stop();
  }
}
void run().catch(error => { console.error(error); process.exitCode = 1; });
