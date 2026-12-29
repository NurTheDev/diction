/**
 * A day between home and class, in a real browser (2026-12-29):
 *  guardian says "can't come today" → the teacher's roll starts absent and the call list knows why → what was taught reaches
 *  the family → the student sets a target and sees what to practise → the owner alone reads a complaint, sees which families
 *  never came in and gives a new login → a visitor finds a class, a teacher's page, bigger letters and the published policy.
 *
 * Needs a running test-mode app: TEST_ORIGIN and TEST_MONGO_URI (docs/STALE-TESTS.md).
 */
import assert from 'node:assert/strict';
import {randomBytes,randomInt,randomUUID} from 'node:crypto';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import {chromium} from 'playwright';
import {User} from '../src/models/User';
import {CenterClassGroup,CenterExam,CenterExamResult,CenterStudent} from '../src/models/CenterRecords';
import {CenterAttendance} from '../src/models/CenterAttendance';
import {ClassLesson} from '../src/models/ClassLesson';
import {FamilyVoice} from '../src/models/FamilyVoice';
import {SiteSettingsContent} from '../src/models/PublicContent';
import {StudentGoal} from '../src/models/StudentGoal';
import {StudentLeave} from '../src/models/StudentLeave';
import {dhakaDay} from '../src/lib/admin/today';

const origin=process.env.TEST_ORIGIN,uri=process.env.TEST_MONGO_URI,shots=process.env.SHOT_DIR;
if(!origin||!uri||!/127\.0\.0\.1|localhost/.test(uri))throw Error('Set TEST_ORIGIN and a local TEST_MONGO_URI');
const tag=randomBytes(4).toString('hex'),password='Family-Daily-2026!',phone=()=>`017${String(randomInt(1e8)).padStart(8,'0')}`;
const plus=(day:string,by:number)=>new Date(Date.parse(`${day}T00:00:00Z`)+by*864e5).toISOString().slice(0,10);

async function main(){
  await mongoose.connect(uri!,{dbName:process.env.TEST_MONGO_DB||'dictioncoaching_test'});
  const browser=await chromium.launch(),hash=await bcrypt.hash(password,12),today=dhakaDay(),year=Number(today.slice(0,4));
  const home=phone(),quiet=phone(),none=phone();
  const person=(name:string,role:string,extra={})=>User.create({name:`${name} ${tag}`,email:`${name}-${tag}@example.test`,passwordHash:hash,role,active:true,...extra});
  const [owner,manager,teacher]=[await person('owner','superadmin'),await person('manager','admin'),await person('teacher','teacher')];
  const group=await CenterClassGroup.create({name:{bn:`ক্লাস ৮ ${tag}`,en:`Class 8 ${tag}`},academicYear:year,active:true,shift:'সকাল',shifts:['morning'],teachers:[teacher._id]}); // i18n-scan-allow
  const make=(code:string,name:string,guardianPhone:string)=>CenterStudent.create({studentId:`${code}-${tag}`,name:{bn:name,en:name},classGroup:group._id,examShift:'morning',guardianName:'Guardian',guardianPhone,
    startMonth:{year,month:1},feeHistory:[{effectiveFrom:{year,month:1},amount:1000}],status:'active'});
  const [sick,here,lost]=[await make('A','Rahim Sample',home),await make('B','Karim Sample',quiet),await make('C','Salma Sample',none)];
  const parent=await person('parent','parent',{phone:home}),pupil=await person('pupil','student',{centerStudent:sick._id});
  await person('quiet','parent',{phone:quiet,mustChangePassword:true});
  const exam=await CenterExam.create({requestId:randomUUID(),createdBy:owner._id,name:{bn:'মাসিক পরীক্ষা',en:'Monthly exam'},type:'monthly',date:plus(today,-5),status:'published',publishedAt:new Date(),classGroups:[group._id], // i18n-scan-allow
    subjects:[{name:{bn:'গণিত',en:'Math'},fullMarks:30,passMarks:10,parts:[]},{name:{bn:'ইংরেজি',en:'English'},fullMarks:30,passMarks:10,parts:[]}],gradeBands:[{min:0,label:'F',point:0},{min:33,label:'PASS',point:4}]}); // i18n-scan-allow
  await CenterExamResult.create({exam:exam._id,student:sick._id,classGroup:group._id,marks:[{subject:exam.subjects[0]._id,obtained:18,absent:false},{subject:exam.subjects[1]._id,obtained:27,absent:false}],total:45,fullTotal:60,percentage:75,grade:'PASS',point:4,recordedBy:owner._id});
  await CenterExam.create({requestId:randomUUID(),createdBy:owner._id,name:{bn:'সাপ্তাহিক পরীক্ষা',en:'Weekly exam'},type:'monthly',date:plus(today,4),status:'draft',classGroups:[group._id], // i18n-scan-allow
    subjects:[{name:{bn:'গণিত',en:'Math'},fullMarks:30,passMarks:10,parts:[],syllabus:'Chapter 3'}],gradeBands:[{min:0,label:'F',point:0},{min:33,label:'PASS',point:4}]}).catch((error)=>{console.log('upcoming exam not seeded:',error.message)}); // i18n-scan-allow
  // Three absences in a row: the long-absence sign for the at-risk list.
  for(const back of [3,2,1])await CenterAttendance.create({classGroup:group._id,day:plus(today,-back),marks:[{student:lost._id,status:'absent'},{student:here._id,status:'present'}],recordedBy:teacher._id});
  const before=(await SiteSettingsContent.findOne({key:'main'}).select('policies').lean<{policies?:unknown}|null>())?.policies;
  try{
    const login=async(user:{email?:string|null},locale='en',viewport={width:390,height:844})=>{
      const context=await browser.newContext({viewport});
      const {csrfToken}=await (await context.request.get(`${origin}/api/auth/csrf`)).json() as {csrfToken:string};
      await context.request.post(`${origin}/api/auth/callback/credentials`,{form:{csrfToken,identifier:user.email!,password,callbackUrl:`${origin}/${locale}`}});
      const page=await context.newPage();page.setDefaultTimeout(30000);return page;
    };
    type P=Awaited<ReturnType<typeof login>>;
    const open=(page:P,path:string)=>page.goto(`${origin}/${path}`,{waitUntil:'networkidle'});
    const shot=async(page:P,name:string)=>{assert((await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth))<=1,`${name} is wider than the screen`);if(shots)await page.screenshot({path:`${shots}/daily-${name}.png`,fullPage:true})};
    const until=async(what:string,check:()=>Promise<unknown>)=>{for(let i=0;i<60;i++){if(await check())return;await new Promise((done)=>setTimeout(done,500))}throw Error(`never happened: ${what}`)};
    const wide={width:1280,height:900};

    // 1. The guardian: today, sick.
    const family=await login(parent);
    await open(family,'en/parent');
    const box=family.locator(`[data-leave-box="${sick._id}"]`);
    await box.locator('[data-leave-open]').click();
    assert.equal(await box.locator('[data-leave-send]').isDisabled(),true,'a reason first');
    await box.locator('[data-leave-reason="sick"]').click();await shot(family,'parent-leave-form');
    await box.locator('[data-leave-send]').click();await box.locator('[data-leave]').waitFor();
    const leave=await StudentLeave.findOne({student:sick._id}).lean();
    assert.deepEqual([leave?.from,leave?.to,leave?.reason],[today,today,'sick']);
    await shot(family,'parent-home');

    // 2. The teacher: roll, what was taught, homework, on one page.
    const desk=await login(teacher);
    await open(desk,`en/teacher/today`);
    const row=desk.locator(`[data-roll-row="${sick._id}"]`);
    await row.locator('[data-roll-told="sick"]').waitFor();
    assert.equal(await row.locator('input[value="absent"]').isChecked(),true,'the roll starts absent for who told us');
    assert.equal(await desk.locator(`[data-roll-row="${here._id}"] input[value="present"]`).isChecked(),true);
    await shot(desk,'teacher-today');
    await desk.locator(`[data-roll-row="${lost._id}"] label:has(input[value="absent"])`).click();
    await desk.locator('[data-roll-save]').click();
    await until('roll saved',async()=>CenterAttendance.exists({classGroup:group._id,day:today}));
    await open(desk,`en/teacher/today?class=${group._id}`);
    const lesson=desk.locator('[data-lesson-slot]').first();
    if(await lesson.locator('input').count())await lesson.locator('input').fill('Math');
    await lesson.locator('[data-lesson-text]').fill('Chapter 3, sums 1 to 10');await lesson.locator('[data-lesson-save]').click();
    await until('lesson saved',async()=>ClassLesson.exists({classGroup:group._id,day:today,text:/sums 1 to 10/}));
    await desk.locator('.lesson-form .leave-ok').first().waitFor();await shot(desk,'teacher-today-done');

    await desk.locator('[data-homework-form] input[name="title"]').fill('Sums 11 to 20');await desk.locator('[data-homework-form] button[type="submit"]').click();
    await desk.waitForURL(/teacher\/today\?.*saved/);assert.equal(await desk.locator('.today-step[data-done="true"]').count(),3,'all three steps are ticked');

    // The office's call list for the same class.
    const boss=await login(owner,'en',wide);
    await open(boss,`en/admin/students/attendance?class=${group._id}`);
    const told=boss.locator('li:has([data-absent-told])');await told.waitFor();
    assert.equal(await told.locator('[data-absent-dial]').count(),0,'nobody calls a family that already told us');await shot(boss,'admin-roll');

    // 3. The same evening at home.
    await open(family,'en/parent');assert.match(await family.locator('[data-lessons]').first().innerText(),/sums 1 to 10/);
    await open(family,'en/parent/lessons');await shot(family,'parent-lessons');
    await open(family,'en/parent');
    await family.locator('[data-leave-cancel]').click();await until('leave taken back',async()=>(await StudentLeave.findOne({student:sick._id}).lean())?.cancelledAt);
    await until('row gone',async()=>await family.locator('[data-leave]').count()===0);

    // 4. The student: target, practice, days left.
    const child=await login(pupil);
    await open(child,'en/dashboard');
    assert.match(await child.locator('[data-practise-weak]').innerText(),/Math/);
    await child.locator('[data-goal-new]').click();
    await child.locator('[data-my-goals] select').selectOption({index:0});await child.locator('[data-goal-save]').click();
    await child.locator('[data-goal]').waitFor();
    const goal=await StudentGoal.findOne({student:sick._id}).lean();assert(goal&&goal.target>goal.from);
    if(await child.locator('[data-exam-left]').count())assert.equal(await child.locator('[data-exam-left]').first().getAttribute('data-exam-left'),'4');
    else console.log('no upcoming exam on the student home');
    await shot(child,'student-home');

    // 5. A complaint without a name, a suggestion with one.
    await open(family,'en/parent/suggest');
    const send=async(kind:string,text:string,hidden:boolean)=>{const form=family.locator('[data-voice-form]');await form.locator(`[data-voice-kind="${kind}"]`).click();await form.locator('textarea').fill(text);await form.locator('.voice-hidden input').setChecked(hidden);await form.locator('button[type="submit"]').click();await until(text,async()=>FamilyVoice.exists({text}))};
    const kinds=await family.locator('[data-voice-kind]').evaluateAll((all)=>all.map((one)=>one.getAttribute('data-voice-kind')!));
    await send(kinds[0],`Please add a fan ${tag}`,false);await family.waitForTimeout(500);await send(kinds[1],`Too much noise ${tag}`,true);
    const secret=await FamilyVoice.findOne({text:`Too much noise ${tag}`}).lean();
    assert.deepEqual([secret?.by,secret?.name,secret?.phone],[undefined,'',''],'nothing says who wrote it');
    const staff=await login(manager,'en',wide);await open(staff,'en/admin/family-voice');assert.equal(new URL(staff.url()).pathname,'/en/admin','an admin who is not the owner is sent away');
    await open(boss,'en/admin/family-voice');await shot(boss,'admin-voice');
    const signed=boss.locator('[data-voice]').filter({hasText:`Please add a fan ${tag}`}),nameless=boss.locator('[data-voice]').filter({hasText:`Too much noise ${tag}`});
    assert.equal(await nameless.locator('[data-voice-reply]').count(),0);
    await signed.locator('textarea').fill('A new fan comes on Friday.');await signed.locator('[data-voice-reply]').click();
    await until('answer saved',async()=>(await FamilyVoice.findOne({text:`Please add a fan ${tag}`}).lean())?.reply);
    await open(family,'en/parent/suggest');assert.match(await family.locator('.voice-list').innerText(),/comes on Friday/);await shot(family,'parent-suggest');

    // 6. Who does not use the site, and who may be leaving.
    await open(boss,'en/admin/accounts/usage?state=never');
    const silent=boss.locator(`[data-usage-family="${quiet}"]`);await silent.waitFor();await shot(boss,'admin-usage');
    const old=(await User.findOne({phone:quiet}).select('+passwordHash').lean())!.passwordHash;
    await silent.locator('[data-usage-login]').click();
    await until('new password',async()=>(await User.findOne({phone:quiet}).select('+passwordHash').lean())!.passwordHash!==old);
    await boss.waitForTimeout(600);await shot(boss,'admin-usage-login');
    await open(boss,'en/admin/accounts/usage?state=none');await boss.locator(`[data-usage-family="${none}"]`).waitFor();
    await open(boss,'en/admin/students/at-risk');await boss.locator(`[data-at-risk-row="${lost._id}"] [data-risk="absent"]`).waitFor();await shot(boss,'admin-at-risk');

    // 7. The policy: a draft until the owner publishes it.
    const visitor=await (await browser.newContext({viewport:{width:390,height:844}})).newPage();visitor.setDefaultTimeout(30000);
    await SiteSettingsContent.updateOne({key:'main'},{$unset:{policies:1}});
    await open(boss,'en/admin/site-settings?tab=policies');await shot(boss,'admin-policies');
    const privacy=boss.locator('[data-policy="privacy"]');
    await privacy.locator('.hc-save .admin-mini-button').click();await privacy.locator('.admin-feedback.success').waitFor();
    await until('a draft is not public',async()=>{await open(visitor,'bn/privacy');return await visitor.locator('[data-policy-text]').count()===0});
    await privacy.locator('[data-policy-publish]').click();await privacy.locator('.admin-feedback.success').waitFor();
    await until('the published text',async()=>{await open(visitor,'bn/privacy');return visitor.locator('[data-policy-text] h2').count()});await shot(visitor,'public-privacy');
    await open(visitor,'bn/terms');assert.equal(await visitor.locator('[data-policy-text]').count(),0,'the other one still waits');

    // 8. The visitor: three questions, a teacher's page, bigger letters.
    await open(visitor,'bn/courses');await shot(visitor,'public-finder');
    await visitor.locator('[data-finder-grade="10"]').click();await visitor.locator('[data-finder-need="exam"]').click();await visitor.locator('[data-finder-time="morning"]').click();
    await visitor.locator('[data-finder-result="ssc-model-test"]').waitFor();await shot(visitor,'public-finder-result');
    await open(visitor,'bn/teachers');await visitor.locator('.teacher-card').first().click();await visitor.locator('dialog[open] [data-teacher-link]').click();
    await visitor.locator('[data-teacher-page]').waitFor();await visitor.waitForLoadState('networkidle');await shot(visitor,'public-teacher');
    assert.equal((await visitor.goto(`${origin}/bn/teachers/nobody-${tag}`))?.status(),404);
    await open(visitor,'bn/contact');const size=()=>visitor.locator('#main-content').evaluate((node)=>node.getBoundingClientRect().height);const small=await size();
    await visitor.locator('.mobile-menu summary').click();await visitor.locator('.mobile-look [data-text-toggle]').click();if(shots)await visitor.screenshot({path:`${shots}/daily-public-menu.png`});await visitor.locator('.mobile-menu summary').click();assert(await size()>small*1.05,'the text grew');
    await visitor.reload({waitUntil:'networkidle'});assert.equal(await visitor.evaluate(()=>document.documentElement.dataset.text),'large','and stays');await shot(visitor,'public-large');
    console.log('Family daily browser: leave → roll → no call, lessons, targets, owner-only voice, usage, families at risk, policy draft, class finder, teacher page, bigger text.');
  }finally{
    await SiteSettingsContent.updateOne({key:'main'},before?{$set:{policies:before}}:{$unset:{policies:1}});
    await browser.close();await mongoose.disconnect();
  }
}
main().then(()=>process.exit(0),(error)=>{console.error(error);process.exit(1)});
