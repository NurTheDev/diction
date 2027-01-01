/**
 * The month of exams in a real browser: the office saves every shift in one press, a second visit adds
 * nothing twice, the class teacher writes a syllabus for all shifts, a Science student sees only their own
 * subjects, and the paper has one sheet for each shift.
 *
 * Needs a running test-mode app: TEST_ORIGIN and TEST_MONGO_URI (docs/STALE-TESTS.md).
 */
import assert from 'node:assert/strict';
import {randomBytes,randomInt} from 'node:crypto';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import {chromium} from 'playwright';
import {User} from '../src/models/User';
import {CenterClassGroup,CenterExam,CenterStudent} from '../src/models/CenterRecords';
import {CenterExamRoutine} from '../src/models/CenterExamRoutine';
import {MasterRoutine} from '../src/models/Routine';
import {dhakaCalendar} from '../src/lib/center/month-status';
import {subjectKey} from '../src/lib/exams/subject-groups';

const origin=process.env.TEST_ORIGIN,uri=process.env.TEST_MONGO_URI,shots=process.env.SHOT_DIR;
if(!origin||!uri||!/127\.0\.0\.1|localhost/.test(uri))throw Error('Set TEST_ORIGIN and a local TEST_MONGO_URI');
const tag=randomBytes(3).toString('hex'),password='Exam-Month-2026!',phone=()=>`017${String(randomInt(1e8)).padStart(8,'0')}`;

async function main(){
  await mongoose.connect(uri!,{dbName:process.env.TEST_MONGO_DB||'dictioncoaching_test'});
  const browser=await chromium.launch(),hash=await bcrypt.hash(password,12);
  // The month after next, so no date has passed; its year may be the next one.
  const now=new Date(),later=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()+2,1)),month=later.toISOString().slice(0,7),year=later.getUTCFullYear();
  const person=(name:string,role:string,extra={})=>User.create({name:`${name} ${tag}`,email:`xm-${name}-${tag}@example.test`,passwordHash:hash,role,active:true,...extra});
  const [admin,teacher]=[await person('admin','superadmin'),await person('teacher','teacher')];
  const group=(bn:string,en:string,academicYear=year)=>CenterClassGroup.create({name:{bn,en},level:en,academicYear,active:true,teachers:[teacher._id],shift:'সকাল',shifts:['morning','day']}); // i18n-scan-allow
  const [six,ten]=[await group('ষষ্ঠ শ্রেণি','Class 6'),await group('দশম শ্রেণি','Class 10')],ids=[String(six._id),String(ten._id)]; // i18n-scan-allow
  // In December next year's classes have no week yet: the exam day is read from this year's class of the same name.
  const thisYear=dhakaCalendar(now).year,before=thisYear===year?[]:[await group('ষষ্ঠ শ্রেণি','Class 6',thisYear),await group('দশম শ্রেণি','Class 10',thisYear)]; // i18n-scan-allow
  const [studentPhone,guardianPhone]=[phone(),phone()];
  const student=await CenterStudent.create({studentId:`XM-${tag}`,name:{bn:'Rahim Test',en:'Rahim Test'},classGroup:ten._id,examShift:'morning',group:'science',guardianPhone,studentPhone,
    startMonth:{year,month:1},feeHistory:[{effectiveFrom:{year,month:1},amount:1000}]});
  // A shift with nobody in it gets no exam day by itself, so the day shift needs a student too.
  await CenterStudent.create({studentId:`XD-${tag}`,name:{bn:'Karim Test',en:'Karim Test'},classGroup:ten._id,examShift:'day',group:'science',guardianPhone:phone(),studentPhone:phone(),
    startMonth:{year,month:1},feeHistory:[{effectiveFrom:{year,month:1},amount:1000}]});
  const child=await person('child','student',{phone:studentPhone,centerStudent:student._id});
  // The office has set Monday as the exam day of Class 6 in the morning.
  await MasterRoutine.create({classGroup:(before[0]||six)._id,classLabel:{bn:'ষষ্ঠ শ্রেণি'},shift:'সকাল',weekday:1,dayType:'exam',periods:[]}); // i18n-scan-allow
  try{
    const login=async(user:{email?:string|null},viewport={width:1280,height:860})=>{
      const context=await browser.newContext({viewport});
      const {csrfToken}=await (await context.request.get(`${origin}/api/auth/csrf`)).json() as {csrfToken:string};
      await context.request.post(`${origin}/api/auth/callback/credentials`,{form:{csrfToken,identifier:user.email!,password,callbackUrl:`${origin}/en`}});
      const page=await context.newPage();page.setDefaultTimeout(20000);return page;
    };
    const page=await login(admin),errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
    const shot=async(name:string,on=page)=>{if(shots)await on.screenshot({path:`${shots}/${name}.png`,fullPage:true})};
    const wide=(on=page)=>on.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
    await page.goto(`${origin}/bn/admin/students/exam-routine`,{waitUntil:'networkidle'});await shot('exam-editor');
    await page.locator('[data-exam-month-open]').click();await page.locator('[data-exam-month-maker]').waitFor();
    await page.goto(`${origin}/bn/admin/students/exam-routine/auto?month=${month}`,{waitUntil:'networkidle'});
    const card=(id:string,shift:string)=>page.locator(`[data-month-class="${id}|${shift}"]`);
    const ticked=await page.locator('[data-month-class][data-on]').evaluateAll(rows=>rows.map(row=>row.getAttribute('data-month-class')!));
    for(const id of ticked)if(!ids.includes(id.split('|')[0]))await page.locator(`[data-month-class="${id}"] .rcm-tick input`).uncheck();
    for(const id of ids)for(const shift of ['morning','day'])assert.equal(await card(id,shift).getAttribute('data-on'),'true',`${id} ${shift} is ready by itself`);
    await card(ids[0],'morning').locator('summary').click();
    assert.equal(await card(ids[0],'morning').locator('[data-month-weekday]').inputValue(),'1','the exam day of the class routine');
    const days=await card(ids[0],'morning').locator('[data-month-day]').count();assert.ok(days>=4);
    assert.equal(await card(ids[0],'morning').locator('[data-month-row]').count(),days*3);
    // A date that is off goes, and the subjects move up.
    await card(ids[0],'morning').locator('[data-month-date]:checked').first().uncheck();
    assert.equal(await card(ids[0],'morning').locator('[data-month-row]').count(),(days-1)*3);
    // One syllabus, both shifts.
    await card(ids[0],'morning').locator('[data-month-syllabus]').first().fill('Chapter 1');
    await card(ids[0],'day').locator('summary').click();
    assert.equal(await card(ids[0],'day').locator('[data-month-syllabus]').first().inputValue(),'Chapter 1');
    await card(ids[1],'morning').locator('summary').click();
    assert.ok(await wide()<=0);await shot('exam-month');
    await page.locator('[data-month-save]').click();await page.locator('[data-month-done]').waitFor({timeout:60000});
    const made=Number(await page.locator('[data-month-done]').getAttribute('data-month-done')),stored=await CenterExamRoutine.countDocuments({classGroup:{$in:ids},month});
    assert.equal(made,stored);assert.equal(await CenterExam.countDocuments({classGroups:{$in:ids},status:'draft'}),stored,'a draft exam for the marks of each');
    const first=(await CenterExamRoutine.findOne({classGroup:six._id,shift:'day',month,syllabus:'Chapter 1'}).lean<{fullMarks:number;passMarks:number}|null>())!;
    assert.deepEqual([first.fullMarks,first.passMarks],[30,10]);
    await page.goto(`${origin}/bn/admin/students/exam-routine/auto?month=${month}`,{waitUntil:'networkidle'});
    assert.equal(await card(ids[0],'morning').getAttribute('data-on'),null,'a month that is there is not made again');
    await card(ids[0],'day').locator('.rcm-tick input').check();
    const others=await page.locator('[data-month-class][data-on]').evaluateAll(rows=>rows.map(row=>row.getAttribute('data-month-class')!));
    for(const id of others)if(id!==`${ids[0]}|day`)await page.locator(`[data-month-class="${id}"] .rcm-tick input`).uncheck();
    await page.locator('[data-month-save]').click();await page.locator('[data-month-done="0"]').waitFor();
    assert.equal(await CenterExamRoutine.countDocuments({classGroup:{$in:ids},month}),stored,'nothing twice');
    assert.deepEqual(errors,[]);

    // The class teacher writes what was missing, once for both shifts.
    const desk=await login(teacher,{width:390,height:844});
    await desk.goto(`${origin}/bn/teacher/exam-routine?class=${ids[1]}&shift=morning&month=${month}`,{waitUntil:'networkidle'});
    const missing=desk.locator('[data-missing-syllabus]'),left=Number(await missing.getAttribute('data-missing-syllabus'));assert.ok(left>=12);
    assert.equal(await desk.locator('[data-exam-clashes]').count(),0,'three subjects a day is no warning');
    await shot('exam-syllabus-phone',desk);assert.ok(await wide(desk)<=0);
    await missing.locator('textarea').first().fill('Poem and grammar');await missing.locator('form button').click();
    await desk.locator(`[data-missing-syllabus="${left-1}"]`).waitFor();
    assert.equal(await CenterExamRoutine.countDocuments({classGroup:ten._id,month,syllabus:'Poem and grammar'}),2,'both shifts');

    // A Science student sees no Accounting and no History.
    const home=await login(child,{width:390,height:844});
    await home.goto(`${origin}/bn/dashboard/exam-routine?month=${month}`,{waitUntil:'networkidle'});
    const seen=(await home.locator('.exam-routine-sheet > table tbody tr td:nth-child(2)').allInnerTexts()).map(subjectKey);
    assert.ok(seen.includes('physics')&&!seen.includes('accounting')&&!seen.includes('history'),seen.join());
    await shot('exam-student',home);

    // The office's own spreadsheet: a script, a tab that is sent, a look, and one press.
    await page.goto(`${origin}/bn/admin/students/exam-routine`,{waitUntil:'networkidle'});await page.locator('[data-exam-sheet-open]').click();
    await page.locator('[data-sheet-start]').click();
    const script=await page.locator('[data-sheet-script]').inputValue(),token=/var TOKEN = "([a-f0-9]{48})"/.exec(script)![1];assert.match(script,/\/api\/exam-sheet"/);
    const on=(number:number)=>`${number}/${Number(month.slice(5))}/${year}`;
    const grid=[['Class 6 (Morning)','','','','Class 10 (Morning) Arts','',''],['Date','Subject','Syllabus','','Date','Subject','Syllabus'],[on(8),'Bangla','Poem 9','',on(9),'History','Chapter 3'],[on(15),'Math 100/33','','',on(16),'Bangla','Story']];
    const sent=await page.request.post(`${origin}/api/exam-sheet`,{data:{token,action:'send',locale:'bn',month:'',grid}});
    assert.deepEqual([sent.status(),(await sent.json()).errors],[200,0]);
    const sixBefore=await CenterExamRoutine.countDocuments({classGroup:six._id,shift:'morning',month});assert.ok(sixBefore>2);
    await page.goto(`${origin}/bn/admin/students/exam-routine/sheet`,{waitUntil:'networkidle'});
    await page.locator('[data-sheet-draft="ready"]').waitFor();assert.equal(await page.locator('[data-sheet-class]').count(),2);assert.match(await page.locator('[data-sheet-class] summary').first().innerText(),/সকাল/); // i18n-scan-allow
   await shot('exam-sheet');
    assert.equal(await CenterExamRoutine.countDocuments({classGroup:six._id,shift:'morning',month}),sixBefore,'sending alone changes nothing');
    await page.locator('[data-sheet-use]').click();await page.locator('[data-sheet-answer="ok"]').waitFor({timeout:60000});await page.locator('[data-sheet-draft="none"]').waitFor();
    const now6=await CenterExamRoutine.find({classGroup:six._id,shift:'morning',month}).sort({date:1}).lean<{date:string;fullMarks:number;syllabus:string}[]>();
    assert.deepEqual(now6.map(row=>[row.date.slice(8),row.fullMarks]),[['08',30],['15',100]]);
    assert.equal(now6[0].syllabus,'Poem 9');
    assert.ok(await CenterExamRoutine.exists({classGroup:ten._id,shift:'morning',month,groups:['arts'],syllabus:'Story'}));
    await home.goto(`${origin}/bn/dashboard/exam-routine?month=${month}`,{waitUntil:'networkidle'});
    assert.ok(!(await home.locator('.exam-routine-sheet > table').innerText()).includes('Story'),'the Bangla of Arts is not for a Science student');
    await page.goto(`${origin}/bn/admin/students/exam-routine?class=${ids[1]}&shift=morning&month=${month}`,{waitUntil:'networkidle'});
    assert.ok(await page.locator('.exam-routine-sheet > table [data-department="arts"]').count()>=1);await shot('exam-editor-departments');
    await desk.goto(`${origin}/bn/admin/students/exam-routine/sheet`,{waitUntil:'networkidle'});
    assert.equal(await desk.locator('[data-sheet-setup]').count(),0,'a class teacher does not get the sheet of every class');
    assert.deepEqual(errors,[]);

    await page.goto(`${origin}/bn/admin/students/exam-routine/print?month=${month}`,{waitUntil:'networkidle'});
    assert.ok(await page.locator('[data-exam-sheet]').count()>=4);assert.ok(await wide()<=0);await shot('exam-print');
    await page.emulateMedia({media:'print'});
    assert.equal(await page.locator('[data-exam-sheet] strong').first().evaluate(node=>getComputedStyle(node).visibility),'visible');
    if(shots){const {writeFile}=await import('node:fs/promises');await writeFile(`${shots}/exam-print.pdf`,await page.pdf({format:'A4',margin:{top:'10mm',bottom:'10mm',left:'10mm',right:'10mm'}}))}
    const small=await login(admin,{width:390,height:844});
    await small.goto(`${origin}/bn/admin/students/exam-routine/auto?month=${month}`,{waitUntil:'networkidle'});
    await small.locator(`[data-month-class="${ids[1]}|day"] summary`).click();assert.ok(await wide(small)<=0);await shot('exam-month-phone',small);
    console.log('exam-month-browser: ok');
  }finally{
    await Promise.all([CenterExam.deleteMany({classGroups:{$in:ids}}),CenterExamRoutine.deleteMany({classGroup:{$in:ids}}),MasterRoutine.deleteMany({classGroup:{$in:[...ids,...before.map(row=>row._id)]}}),CenterStudent.deleteOne({_id:student._id}),
      CenterClassGroup.deleteMany({_id:{$in:[...ids,...before.map(row=>row._id)]}}),User.deleteMany({_id:{$in:[admin._id,teacher._id,child._id]}})]);
    await browser.close();await mongoose.disconnect();
  }
}
main().catch(error=>{console.error(error);process.exit(1)});
