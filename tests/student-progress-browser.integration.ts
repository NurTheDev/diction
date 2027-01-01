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
import { CenterAttendance } from '../src/models/CenterAttendance';
import { CenterProgress, CenterProgressMeeting, CenterProgressObservation } from '../src/models/CenterProgress';
import { dhakaCalendar } from '../src/lib/center/month-status';
import { blankAssessment, monthDays, score, previousMonth } from '../src/lib/progress/rules';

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
      await page.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => {});
      assert.ok(!page.url().includes('/login') && page.url().includes(landing.split('?')[0]),
        `${account.role} signed in at ${landing}; callback=${response.status()} ${response.url()}; page=${page.url()}`);
      return page;
    };
    const goto = async (page: Page, route: string) => {
      await page.goto(origin + route, { waitUntil: 'domcontentloaded' });
      await page.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => {});
    };
    const route = `/en/admin/students/progress?class=${a._id}&month=${month}`;
    const teacherRoute = `/en/teacher/progress?class=${a._id}&month=${month}`;
    const report = (page: Page) => page.locator('.progress-row').filter({ hasText: 'Sample PROG-1' });
    const adminPage = await login(admin, route);
    assert.equal(await adminPage.getByRole('heading',{name:'Rate four learning habits'}).count(),1);
    assert.equal(await adminPage.locator('.progress-row').first().locator('.progress-rating-card').count(),4);
    assert.equal(await adminPage.locator('select[name=homework]').count(),0,
      'the 1–5 homework scale must not appear as an unexplained number-only dropdown');

    // The student record uses the same real session and disposable class as the rest of this suite.
    // Confirm the redesigned profile keeps its controls and fits both a desk and a phone.
    await goto(adminPage, `/en/admin/students/${s1._id}`);
    await adminPage.locator('[data-student-detail]').waitFor();
    assert.equal(await adminPage.locator('[data-profile-overview] dl > div').count(),2);
    assert.equal(await adminPage.locator('[data-profile-contact] dl > div').count(),3);
    assert.equal(await adminPage.locator('[data-profile-more]').count(),0,
      'empty optional fields do not create a wall of dashes');
    assert.equal(await adminPage.locator('[data-profile-payment]').count(),1);
    assert.equal(await adminPage.locator('[data-profile-status] [data-status-badge]').count(),1);
    for (const width of [360, 768, 1440]) {
      await adminPage.setViewportSize({width,height:900});
      const layout=await adminPage.evaluate(()=>{
        const main=document.querySelector('.student-detail-main')!.getBoundingClientRect();
        const side=document.querySelector('.student-detail-side')!.getBoundingClientRect();
        return {scroll:document.documentElement.scrollWidth,client:document.documentElement.clientWidth,
          stacked:side.top>=main.bottom-1,parallel:side.left>=main.right-1};
      });
      assert.ok(layout.scroll<=layout.client+1,`student profile overflows at ${width}px: ${JSON.stringify(layout)}`);
      assert.ok(width===1440?layout.parallel:layout.stacked,
        `student profile layout stays readable at ${width}px: ${JSON.stringify(layout)}`);
    }
    await adminPage.setViewportSize({width:1280,height:900});
    await goto(adminPage, route);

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
    for (const key of ['homework', 'focus', 'behavior', 'writing'])
      await row.locator(`label.progress-rating-choice:has(input[name=${key}][value="4"])`).click();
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
    await goto(parentPage, `/en/parent/progress?student=${s1._id}`);
    assert.equal(await parentPage.locator('[data-progress-report]').count(), 0);
    assert.ok(!(await parentPage.locator('body').innerText()).includes(secretNote));

    // Staff may save a sibling's draft but cannot publish; an exam manager may publish.
    row = staffPage.locator('.progress-row').filter({ hasText: 'Sample PROG-2' });
    await row.locator('summary.progress-row-head').click();
    await row.locator('[name=held]').fill('20');
    await row.locator('[name=attended]').fill('17');
    for (const key of ['homework', 'focus', 'behavior', 'writing'])
      await row.locator(`label.progress-rating-choice:has(input[name=${key}][value="3"])`).click();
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
    await goto(parentPage, `/en/parent/progress?student=${s1._id}`);
    await parentPage.locator('[data-progress-report]').first().waitFor({timeout:20000});
    assert.equal(await parentPage.locator('[data-progress-report]').count(), 1,
      `guardian URL=${parentPage.url()}, page=${(await parentPage.locator('body').innerText()).slice(0,600)}`);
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
    // Dated journal keeps staff-only evidence private; family notes enter a frozen report only on republish.
    const journal=`/en/teacher/progress/observations/${s1._id}?month=${month}`;
    await goto(teacherPage,journal);
    assert.equal(await teacherPage.getByRole('heading',{name:'Dated observations'}).count(),1);
    assert.equal(await teacherPage.getByText('What is this page for?').count(),1);
    const journalWidth=await teacherPage.locator('.progress-journal-new form').evaluate(form => {
      const formWidth=form.getBoundingClientRect().width;
      return (form.querySelector('textarea[name=note]')?.getBoundingClientRect().width||0)/formWidth;
    });
    assert.ok(journalWidth>.8,'the observation note should fill the form rather than float beside its label');
    const newNote=teacherPage.locator('.progress-row').first();
    await newNote.locator('[name=note]').fill('Needs support on Tuesday');
    await newNote.locator('[name=kind]').selectOption('behavior');
    await newNote.locator('[name=visibility]').selectOption('staff');
    await newNote.locator('button[type=submit]').click();
    await teacherPage.waitForURL(/observations.*notice=saved/);
    await goto(teacherPage,journal);
    await teacherPage.locator('.progress-row').first().locator('[name=note]').fill('Good participation on Wednesday');
    await teacherPage.locator('.progress-row').first().locator('[name=kind]').selectOption('positive');
    await teacherPage.locator('.progress-row').first().locator('[name=visibility]').selectOption('family');
    await teacherPage.locator('.progress-row').first().locator('button[type=submit]').click();
    await teacherPage.waitForURL(/observations.*notice=saved/);
    assert.equal(await CenterProgressObservation.countDocuments({student:s1._id}),2);
    await goto(studentPage,'/en/dashboard/progress');
    assert.ok(!(await studentPage.locator('body').innerText()).includes('Good participation on Wednesday'));
    assert.ok(!(await studentPage.locator('body').innerText()).includes('Needs support on Tuesday'));
    await goto(adminPage,route);
    assert.ok((await report(adminPage).innerText()).includes('Family-visible observations changed'));
    await report(adminPage).locator('[name=reason]').fill('Added a dated family observation.');
    await report(adminPage).locator('button[value=publish]').click();
    await adminPage.waitForURL(/notice=saved/);
    await goto(studentPage,'/en/dashboard/progress');
    assert.ok((await studentPage.locator('body').innerText()).includes('Good participation on Wednesday'));
    assert.ok(!(await studentPage.locator('body').innerText()).includes('Needs support on Tuesday'));
    await goto(outsiderPage,`/en/teacher/progress/observations/${s1._id}?month=${month}`);
    assert.ok(!outsiderPage.url().includes('/observations/') ||
      !(await outsiderPage.locator('body').innerText()).includes('Needs support on Tuesday'));

    // Changing a published exam result does not silently rewrite a guardian's old snapshot.
    await CenterExamResult.updateOne({student:s1._id,exam:exam._id},{$set:{percentage:65,total:65},$inc:{revision:1}});
    await goto(adminPage,route);
    assert.ok((await report(adminPage).innerText()).includes('Exam results changed'));
    await goto(studentPage,'/en/dashboard/progress');
    const frozen=await studentPage.locator('.progress-report').innerText();
    assert.equal((await CenterProgress.findOne({student:s1._id,month}))?.published?.exams[0]?.percentage,85);
    assert.ok(/(?:85|৮৫)\s*%/.test(frozen),
      `a changed exam result must not replace the family-facing published exam score: ${frozen.slice(0,1000)}`);
    await report(adminPage).locator('[name=reason]').fill('Exam result was corrected by the exam team.');
    await report(adminPage).locator('button[value=publish]').click();
    await adminPage.waitForURL(/notice=saved/);
    doc=await CenterProgress.findOne({student:s1._id,month});
    assert.equal(doc?.published?.exams[0]?.percentage,65);
    assert.equal(doc?.history.at(-1)?.exams[0]?.percentage,85);
    await goto(studentPage,'/en/dashboard/progress');
    assert.ok(/(?:65|৬৫)\s*%/.test(await studentPage.locator('.progress-report').innerText()));

    // An operator records a meeting. Only the explicit shared actions reach the linked guardian.
    const meetingRoute=`/en/admin/students/progress/meetings/${s1._id}?month=${month}`;
    await goto(adminPage,meetingRoute);
    const meetingForm=adminPage.locator('.progress-row form').first();
    await meetingForm.locator('[name=internalSummary]').fill('STAFF_SECRET_MEETING_ONLY');
    await meetingForm.locator('[name=studentAction]').fill('Practice one page each day');
    await meetingForm.locator('[name=guardianAction]').fill('Review the practice page');
    await meetingForm.locator('[name=shared]').check();
    await meetingForm.locator('button[type=submit]').click();
    await adminPage.waitForURL(/meetings.*notice=saved/);
    assert.equal(await CenterProgressMeeting.countDocuments({student:s1._id}),1);
    await goto(parentPage,`/en/parent/progress?student=${s1._id}`);
    assert.ok((await parentPage.locator('body').innerText()).includes('Practice one page each day'));
    assert.ok(!(await parentPage.locator('body').innerText()).includes('STAFF_SECRET_MEETING_ONLY'));
    await goto(unrelatedPage,`/en/parent/progress?student=${s1._id}`);
    assert.ok(!(await unrelatedPage.locator('body').innerText()).includes('Practice one page each day'));
    await parentPage.getByRole('button',{name:'Acknowledge action plan'}).click();
    await parentPage.getByText('Acknowledged',{exact:true}).waitFor({timeout:20000});
    assert.ok((await CenterProgressMeeting.findOne({student:s1._id}))?.acknowledgedAt);
    await goto(adminPage,meetingRoute);
    const editMeeting=adminPage.locator('.progress-row form').nth(1);
    await editMeeting.locator('[name=guardianAction]').fill('New action after the conversation');
    await editMeeting.locator('[name=shared]').uncheck();
    await editMeeting.locator('button[type=submit]').click();
    await adminPage.waitForURL(/meetings.*notice=saved/);
    const savedMeeting=await CenterProgressMeeting.findOne({student:s1._id});
    assert.equal(savedMeeting?.history.length,1);
    assert.equal(savedMeeting?.acknowledgedAt,null);
    await goto(parentPage,`/en/parent/progress?student=${s1._id}`);
    assert.ok(!(await parentPage.locator('body').innerText()).includes('New action after the conversation'));
    await goto(adminPage,`/en/admin/students/${s1._id}/progress/print`);
    assert.ok(!(await adminPage.locator('.progress-print').innerText()).includes('STAFF_SECRET_MEETING_ONLY'));

    // The whole class in one press: the roll fills attendance, only an empty box is filled by the shortcut,
    // a family sees the live card at once but the teacher's ratings only after they are published.
    const classRoute=(section:string)=>`/en/${section}/progress?class=${b._id}&month=${month}`;
    await CenterAttendance.create([4,5,6].map(day=>({classGroup:b._id,day:`${month}-0${day}`,recordedBy:admin._id,marks:[{student:other._id,status:day===6?'absent':'present'}]})));
    await goto(outsiderPage,classRoute('teacher'));
    const quickRow=outsiderPage.locator(`[data-quick-row="${other._id}"]`);
    assert.ok((await quickRow.innerText()).includes('67%'),'attendance is already in the row');
    await quickRow.locator(`select[name="focus:${other._id}"]`).selectOption('2');
    await outsiderPage.locator('[data-quick-all]').selectOption('4');
    assert.equal(await outsiderPage.locator('[data-quick-left]').getAttribute('data-quick-left'),'0');
    assert.equal(await outsiderPage.locator('[data-quick-publish]').count(),0,'a teacher saves, the office publishes');
    await outsiderPage.locator('[data-quick-save]').click();
    await outsiderPage.waitForURL(/notice=class&saved=1&published=0&left=0/);
    assert.equal(await outsiderPage.locator('[data-quick-answer]').count(),1);
    const whole=await CenterProgress.findOne({student:other._id,month});
    assert.deepEqual([whole?.draft.daysHeld,whole?.draft.daysAttended,whole?.draft.ratings.focus,whole?.draft.ratings.writing],[3,2,2,4]);
    await goto(unrelatedPage,'/en/parent/progress');
    assert.equal(await unrelatedPage.locator('[data-progress-live] [data-live-part=attendance]').getAttribute('data-blank'),null);
    assert.equal(await unrelatedPage.locator('[data-progress-live] [data-live-part=classwork]').getAttribute('data-blank'),'true');
    await goto(adminPage,classRoute('admin/students'));
    await adminPage.locator('[data-quick-publish]').click();
    await adminPage.waitForURL(/notice=class&saved=0&published=1&left=0/);
    assert.ok((await CenterProgress.findOne({student:other._id,month}))?.published);
    await goto(adminPage,classRoute('admin/students'));
    await adminPage.locator('[data-quick-publish]').click();
    await adminPage.waitForURL(/notice=class&saved=0&published=0&left=0/);
    assert.equal((await CenterProgress.findOne({student:other._id,month}))?.history.length,0,'a second press sends nothing twice');
    await goto(unrelatedPage,'/en/parent/progress');
    assert.equal(await unrelatedPage.locator('[data-progress-live] [data-live-part=classwork]').getAttribute('data-blank'),null);
    // The student's own button opens that student's form, already unfolded.
    await goto(adminPage,`/en/admin/students/${sibling._id}?tab=progress`);
    const evaluate=await adminPage.locator('[data-student-evaluate]').getAttribute('href');
    assert.ok(evaluate?.includes(`student=${sibling._id}`));
    await goto(adminPage,evaluate!);
    assert.ok(await adminPage.locator('.progress-row').filter({hasText:'Sample PROG-2'}).evaluate(row=>(row as HTMLDetailsElement).open||!!row.querySelector('details[open]')));

    // A first published review anchors each dimension, while the next month's target outcome
    // must be recorded before correcting that next report. Months have no fixed review day.
    const baselineMonth=previousMonth(month);
    const baselineAssessment=blankAssessment();
    baselineAssessment.daysHeld=20;baselineAssessment.daysAttended=17;
    baselineAssessment.ratings={homework:3,focus:3,behavior:3,writing:3};
    baselineAssessment.targets='Read daily for fifteen minutes';
    await CenterProgress.create({student:s1._id,classGroup:a._id,month:baselineMonth,revision:2,
      draft:baselineAssessment,draftBy:admin._id,draftDirty:false,published:{assessment:baselineAssessment,
      exams:[],className:{bn:a.name.bn,en:a.name.en},priorTarget:'',observations:[],
      asOf:`${baselineMonth}-${monthDays(baselineMonth)}`,index:score(baselineAssessment,[]),
      at:new Date(),by:admin._id,reason:''}});
    await goto(adminPage,route);
    await report(adminPage).locator('[name=reason]').fill('Reviewing prior target.');
    await report(adminPage).locator('button[value=publish]').click();
    await adminPage.waitForURL(/error=TARGET_OUTCOME_REQUIRED/);
    await goto(teacherPage,teacherRoute);
    row=report(teacherPage);
    await row.locator('[name=homeworkAssigned]').fill('12');
    await row.locator('[name=homeworkCompleted]').fill('8');
    await row.locator('.progress-interruption-option:has(input[value=yes])').click();
    await row.locator('[name=behaviorEvidence]').fill('Needs reminders during transitions');
    await row.locator('[name=priorTargetStatus]').selectOption('partly');
    await row.locator('[name=priorTargetNote]').fill('Read three days a week');
    await row.locator('button[value=save]').click();
    await teacherPage.waitForURL(/notice=saved/);
    await goto(adminPage,route);
    await report(adminPage).locator('[name=reason]').fill('Documented target follow-up and classroom support.');
    await report(adminPage).locator('button[value=publish]').click();
    await adminPage.waitForURL(/notice=saved/);
    await goto(studentPage,'/en/dashboard/progress');
    const second=studentPage.locator('[data-progress-report]').first();
    assert.ok((await second.innerText()).includes('Read daily for fifteen minutes'));
    assert.ok(/(?:8\s*\/\s*12|৮\s*\/\s*১২)/.test(await second.innerText()));
    assert.ok((await second.locator('.progress-area-table').innerText()).includes('percentage points'));
    assert.ok((await second.locator('.progress-alerts').innerText()).includes('Class interruptions need support'));

    // A retrospective class correction remains editable after a transfer; a former teacher loses access.
    await CenterStudent.updateOne({_id:s1._id},{$set:{classGroup:b._id,classHistory:[
      {classGroup:a._id,effectiveFrom:{year:2025,month:1}},
      {classGroup:b._id,effectiveFrom:{year:today.year,month:today.month}}]}});
    await goto(adminPage,route);
    assert.equal(await report(adminPage).count(),1);
    await report(adminPage).locator('[name=reason]').fill('Confirmed historical class after transfer.');
    await report(adminPage).locator('button[value=publish]').click();
    await adminPage.waitForURL(/notice=saved/);
    doc=await CenterProgress.findOne({student:s1._id,month});
    assert.equal(String(doc?.classGroup),String(a._id));
    await goto(teacherPage,teacherRoute);
    assert.equal(await report(teacherPage).count(),0,'former teacher is not assigned to the transferred student');

    await CenterSettings.updateOne({ key: 'main' }, { $set: { disabledRoles: ['parent'] } }, { upsert: true });
    await goto(parentPage, `/en/parent/progress?student=${s1._id}`);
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
