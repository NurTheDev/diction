/** Disposable authenticated acceptance: schedule publication, linked drafts, shifts, permissions and families. */
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {spawn,type ChildProcess} from 'node:child_process';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import {chromium,type Browser,type BrowserContext,type Page} from 'playwright';
import {preflight} from './helpers/env-preflight';
import {User} from '../src/models/User';
import {CenterStudent,CenterClassGroup,CenterExam,CenterSettings} from '../src/models/CenterRecords';
import {CenterExamRoutine} from '../src/models/CenterExamRoutine';
import {Batch as LegacyBatch,Exam as LegacyExam,Result as LegacyResult,Student as LegacyStudent} from '../src/models/Academic';
import {dhakaCalendar} from '../src/lib/center/month-status';
import {weekdayOf} from '../src/lib/routine/time';
const origin='http://127.0.0.1:3188';
const now=dhakaCalendar(new Date());
const month=`${now.year}-${String(now.month).padStart(2,'0')}`;
async function ready(server:ChildProcess){for(let i=0;i<90;i++){
  if(server.exitCode!==null)throw Error('test server stopped');
  try{if((await fetch(`${origin}/api/auth/csrf`,{signal:AbortSignal.timeout(1500)})).ok)return}catch{}
  await new Promise(resolve=>setTimeout(resolve,1000));
}throw Error('test server did not start')}
async function run(){
 await preflight({mongo:true,browser:true,test:'Exam routine isolated browser and database suite'});
 const mongo=await MongoMemoryReplSet.create({replSet:{count:1}});
 let server:ChildProcess|undefined,browser:Browser|undefined;const sessions:BrowserContext[]=[];let logs='';
 try{
  const uri=mongo.getUri();await mongoose.connect(uri,{dbName:'dictioncoaching_test'});
  const password=randomBytes(18).toString('base64url')+'Aa1!',hash=await bcrypt.hash(password,10);
  const make=(name:string,role:'admin'|'teacher'|'staff'|'exam_manager'|'student'|'parent',phone?:string)=>User.create({name,email:`routine-${name}@example.test`,role,phone,passwordHash:hash,active:true});
  const [admin,teacher,outsider,staff,manager,child,unassigned,guardian,stranger]=await Promise.all([
    make('admin','admin'),make('teacher','teacher'),make('outsider','teacher'),make('staff','staff'),make('manager','exam_manager'),
    make('child','student','01812000001'),make('unassigned','student','01812000002'),make('guardian','parent','01712000001'),make('stranger','parent','01712000099'),
  ]);
  const [group,other]=await CenterClassGroup.create([
    {name:{bn:'নবম ক',en:'Nine A'},academicYear:now.year,active:true,teachers:[teacher._id],shifts:['morning','evening']},
    {name:{bn:'নবম খ',en:'Nine B'},academicYear:now.year,active:true,teachers:[outsider._id],shifts:['morning']},
  ]);
  const student=(code:string,groupId:mongoose.Types.ObjectId,phone:string,guardianPhone:string,shift='')=>CenterStudent.create({
    studentId:code,name:{bn:`নমুনা ${code}`,en:`Example ${code}`},classGroup:groupId,examShift:shift,status:'active',
    guardianName:'Guardian',guardianPhone,studentPhone:phone,admissionDate:'2025-01-01',startMonth:{year:2025,month:1},feeHistory:[{effectiveFrom:{year:2025,month:1},amount:7111}],notes:'PRIVATE_NOTE',
  });
  const [s1,s2,s3]=await Promise.all([
    student('ER-1',group._id,'01812000001','01712000001','morning'),
    student('ER-2',group._id,'01812000002','01712000001'),
    student('ER-3',other._id,'01812000003','01712000099','morning'),
  ]);
  await Promise.all([User.updateOne({_id:child._id},{$set:{centerStudent:s1._id}}),User.updateOne({_id:unassigned._id},{$set:{centerStudent:s2._id}})]);
  server=spawn(process.execPath,[require.resolve('next/dist/bin/next'),'start','-H','0.0.0.0','-p','3188'],{
    cwd:process.cwd(),env:{...process.env,CENTER_DATA_MODE:'test',MONGODB_URI:uri,NEXTAUTH_SECRET:randomBytes(40).toString('base64url'),NEXTAUTH_URL:origin,AUTH_URL:origin,AUTH_TRUST_HOST:'true',PREVIEW_WITHOUT_SERVICES:'0'},stdio:['ignore','pipe','pipe'],
  });
  server.stdout?.on('data',x=>{logs=(logs+String(x)).slice(-7000)});server.stderr?.on('data',x=>{logs=(logs+String(x)).slice(-7000)});
  await ready(server);browser=await chromium.launch({headless:true});
  async function login(account:typeof admin,path:string){const context=await browser!.newContext();sessions.push(context);
    const csrf=await(await context.request.get(`${origin}/api/auth/csrf`)).json() as {csrfToken:string};
    await context.request.post(`${origin}/api/auth/callback/credentials`,{headers:{origin},form:{csrfToken:csrf.csrfToken,identifier:account.email!,password,callbackUrl:origin+path}});
    const page=await context.newPage();await goto(page,path);assert.ok(!page.url().includes('/login'),`${account.role} login: ${page.url()}`);return page;
  }
  async function goto(page:Page,path:string){await page.goto(origin+path,{waitUntil:'domcontentloaded'});await page.waitForLoadState('networkidle',{timeout:30000}).catch(()=>{})}
  // Print mode once hid the entire body and then hid the sheet's portal container.
  // Exercise all three DOM placements, not just the teacher's page, with Chromium's print cascade.
  async function assertPrintSheet(page:Page,expected:string){
    await page.emulateMedia({media:'print'});
    const state=await page.locator('.exam-routine-sheet').evaluate(sheet=>{
      const cell=sheet.querySelector('.exam-routine-syllabus');
      const style=getComputedStyle(sheet),cellStyle=cell&&getComputedStyle(cell);
      const rect=sheet.getBoundingClientRect();
      return {visibility:style.visibility,display:style.display,cellVisibility:cellStyle?.visibility,
        width:rect.width,height:rect.height,hiddenAncestor:!!sheet.closest('[hidden]')||!![...function*(node:Element){while(node){yield node;node=node.parentElement!}}(sheet)].some(node=>getComputedStyle(node).display==='none')};
    });
    assert.equal(state.visibility,'visible');assert.equal(state.cellVisibility,'visible');
    assert.ok(!state.hiddenAncestor&&state.display!=='none'&&state.width>400&&state.height>100,
      `${expected} sheet has no printable box: ${JSON.stringify(state)}`);
    const handouts=page.locator('[data-routine-print-copy]');
    assert.equal(await handouts.count(),4,`${expected} short schedule provides four copies to cut from one A4 page`);
    assert.equal(await handouts.first().isVisible(),true,'paper shows the compact copy, not only the screen preview');
    const ink=await handouts.first().evaluate(copy=>({
      text:getComputedStyle(copy.querySelector('td')!).color,
      background:getComputedStyle(copy.querySelector('th')!).backgroundColor,
      border:getComputedStyle(copy.querySelector('td')!).borderTopColor,
    }));
    assert.deepEqual(ink,{text:'rgb(0, 0, 0)',background:'rgb(255, 255, 255)',border:'rgb(0, 0, 0)'},
      `${expected} print uses only black ink and white paper`);
    const pdf=await page.pdf({printBackground:true,preferCSSPageSize:true});
    assert.ok(pdf.length>3000,`${expected} print PDF is unexpectedly empty`);
    const {getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs');
    const printed=await getDocument({data:new Uint8Array(pdf)}).promise;
    const pagePreviews=await Promise.all(Array.from({length:printed.numPages},async(_,i)=>{
      const page=await printed.getPage(i+1),words=await page.getTextContent();
      return words.items.map(item=>'str'in item?item.str:'').join(' ').slice(0,100);
    }));
    assert.equal(printed.numPages,1,`${expected} four handouts use one page, not four expensive pages: ${JSON.stringify(pagePreviews)}`);
    const firstPage=await printed.getPage(1),content=await firstPage.getTextContent();
    const text=content.items.map(item=>'str'in item?item.str:'').join(' ');
    assert.ok((text.match(/Algebra/g)||[]).length>=4,`${expected} PDF carries all four matching exam tables`);
    await printed.destroy();
    await page.emulateMedia({media:'screen'});
  }
  const route=`/en/teacher/exam-routine?class=${group._id}&shift=morning&month=${month}`;
  const teacherPage=await login(teacher,route);
  await teacherPage.locator('.exam-routine-entry [data-day-text=date]').fill(`10/${month.slice(5)}/${month.slice(0,4)}`);
  await teacherPage.locator('.exam-routine-entry input[name=subject]').fill('Algebra');
  await teacherPage.locator('.exam-routine-entry textarea[name=syllabus]').fill('Chapter 4\nExercise 2');
  await teacherPage.locator('.exam-routine-entry input[name=fullMarks]').fill('80');
  await teacherPage.locator('.exam-routine-entry input[name=passMarks]').fill('30');
  await teacherPage.getByRole('button',{name:'Add to routine'}).click();
  await teacherPage.getByRole('status').getByText('Routine updated').waitFor({timeout:30000});
  const rows=await CenterExamRoutine.find({classGroup:group._id,shift:'morning',month}).lean();
  assert.equal(rows.length,1);assert.equal(rows[0].syllabus,'Chapter 4\nExercise 2');
  const linked=await CenterExam.findById(rows[0].exam).lean<{status:string;examShift:string;subjects:{passMarks:number}[]}|null>();
  assert.equal(linked?.status,'draft','publishing a schedule cannot publish exam results');
  assert.equal(linked?.examShift,'morning');assert.equal(linked?.subjects[0].passMarks,30);
  await assertPrintSheet(teacherPage,'teacher');
  /* The home lists only exams that are still to come, with what to study; the whole month and its print sheet are one tap away. */
  const childPage=await login(child,'/en/dashboard');
  await CenterExam.updateOne({_id:rows[0].exam},{$set:{date:new Date(Date.now()+3*86400000).toISOString().slice(0,10)}});
  await goto(childPage,'/en/dashboard');
  assert.equal(await childPage.locator('[data-dashboard-exam-routine] .exam-routine-syllabus').innerText(),'Chapter 4\nExercise 2');
  assert.ok(!(await childPage.content()).includes('PRIVATE_NOTE'));
  await CenterExam.updateOne({_id:rows[0].exam},{$set:{date:rows[0].date}});
  await goto(childPage,`/en/dashboard/exam-routine?month=${month}`);
  assert.equal(await childPage.locator('.exam-routine-syllabus').innerText(),'Chapter 4\nExercise 2');
  assert.ok(!(await childPage.content()).includes('PRIVATE_NOTE'));
  await assertPrintSheet(childPage,'student');
  const noShift=await login(unassigned,'/en/dashboard/exam-routine');
  assert.equal(await noShift.locator('.exam-routine-sheet').count(),0);
  assert.ok((await noShift.locator('body').innerText()).includes('assign your shift'));
  const parent=await login(guardian,`/en/parent/exam-routine?student=${s2._id}`);
  assert.equal(await parent.locator('.exam-routine-sheet').count(),0);
  await goto(parent,`/en/parent/exam-routine?student=${s1._id}&month=${month}`);
  assert.equal(await parent.locator('.exam-routine-syllabus').innerText(),'Chapter 4\nExercise 2');
  assert.ok(!(await parent.content()).includes('PRIVATE_NOTE'));
  await assertPrintSheet(parent,'guardian');
  const otherParent=await login(stranger,`/en/parent/exam-routine?student=${s1._id}`);
  assert.equal(await otherParent.locator('.exam-routine-syllabus').count(),0,'unrelated parent cannot select the child by id');
  const outsiderPage=await login(outsider,route);
  assert.equal(await outsiderPage.locator('.exam-routine-syllabus').count(),0,'teacher cannot see another class');
  const staffPage=await login(staff,`/en/admin/students/exam-routine?class=${group._id}&shift=evening&month=${month}`);
  assert.equal(await staffPage.locator('.exam-routine-entry').count(),1,'staff can author a separate shift');
  await staffPage.locator('.exam-routine-entry [data-day-text=date]').fill(`11/${month.slice(5)}/${month.slice(0,4)}`);
  await staffPage.locator('.exam-routine-entry input[name=subject]').fill('Geometry');
  await staffPage.locator('.exam-routine-entry textarea[name=syllabus]').fill('Evening only: shapes');
  await staffPage.locator('.exam-routine-entry input[name=fullMarks]').fill('50');
  await staffPage.locator('.exam-routine-entry input[name=passMarks]').fill('20');
  await staffPage.getByRole('button',{name:'Add to routine'}).click();
  await staffPage.getByRole('status').getByText('Routine updated').waitFor({timeout:30000});
  const evening=await CenterExamRoutine.findOne({classGroup:group._id,shift:'evening',month}).lean<{syllabus:string}|null>();
  assert.equal(evening?.syllabus,'Evening only: shapes');
  const adminPage=await login(admin,`/en/admin/students/${s2._id}?edit=1`);
  await adminPage.locator('select[name=examShift]').selectOption('evening');
  await adminPage.locator('form').filter({has:adminPage.locator('select[name=examShift]')}).locator('button.button-navy').click();
  await adminPage.getByRole('status').first().waitFor({timeout:30000});
  for(let i=0;i<60&&(await CenterStudent.findById(s2._id).lean<{examShift?:string}|null>())?.examShift!=='evening';i++)await new Promise(done=>setTimeout(done,500));
  await goto(adminPage,`/en/admin/students/${s2._id}`);
  assert.match(await adminPage.locator('[data-profile-overview]').innerText(),/Afternoon/,'the profile shows the shift as a plain fact');
  assert.equal(await adminPage.locator('main select[name=shift]').count(),0,'the shift has one editor, the edit form');
  // Historical batch exam rows remain stored, but no longer spawn a parallel marks/results UI.
  const oldBatch=await LegacyBatch.create({titleBn:'পুরোনো ব্যাচ',titleEn:'Legacy batch',grade:'9',teacher:teacher._id,active:true});
  const oldProfile=await LegacyStudent.create({user:child._id,parent:guardian._id,grade:'9',school:'',batches:[oldBatch._id]});
  const oldExam=await LegacyExam.create({titleBn:'পুরোনো পরীক্ষা',titleEn:'RETIRED BATCH EXAM',batch:oldBatch._id,maxMarks:100,published:true});
  await LegacyResult.create({student:oldProfile._id,exam:oldExam._id,marks:88,recordedBy:teacher._id});
  await goto(childPage,'/en/dashboard');
  assert.ok(!(await childPage.locator('body').innerText()).includes('RETIRED BATCH EXAM'),
    'student home never shows retired batch-exam results');
  await goto(parent,'/en/parent');
  assert.ok(!(await parent.locator('body').innerText()).includes('RETIRED BATCH EXAM'),
    'parent home never shows retired batch-exam results');
  await goto(adminPage,'/en/admin/batches?view=portal-exams');
  assert.equal(new URL(adminPage.url()).pathname,'/en/admin/batches','old batch-exam bookmarks go to batches');
  assert.equal(await adminPage.locator('.academics-exams, [name="maxMarks"]').count(),0,
    'batch management no longer offers a duplicate exam form or list');
  await goto(teacherPage,'/en/teacher');
  assert.equal(await teacherPage.locator('#results form').count(),0,'legacy batch marks entry is gone');
  assert.equal(await teacherPage.locator('#attendance form').count(),1,'batch attendance remains available');
  assert.equal(await teacherPage.locator('[data-door="marks"]').count(),1,
    'the main teacher Exams workspace remains available');
  await goto(childPage,'/en/dashboard/history?tab=results');
  assert.equal(new URL(childPage.url()).pathname,'/en/dashboard/results',
    'old batch-result history bookmarks use the main exam results');
  // The weekly choice connects to the existing dated notice, without publishing a second entry.
  const examDate=`${month}-10`,examWeekday=weekdayOf(examDate);
  await goto(adminPage,`/en/admin/routine/master?classId=${group._id}&shift=${encodeURIComponent('সকাল')}&examMonth=${month}`);
  const weekly=adminPage.locator(`[data-routine-day="${examWeekday}"]`);
  await weekly.locator('[data-day-type="exam"]').click();
  await weekly.locator('[data-master-linked-exam]').waitFor({timeout:30000});
  assert.ok((await weekly.locator('[data-master-linked-exam]').innerText()).includes('Algebra'));
  assert.ok((await weekly.locator('[data-master-linked-exam]').innerText()).includes('Chapter 4'));
  const monthAction=weekly.getByRole('link',{name:'Open monthly exam routine'});
  const actionBox=await monthAction.evaluate(link=>{
    const style=getComputedStyle(link),rect=link.getBoundingClientRect();
    return {height:rect.height,width:rect.width,background:style.backgroundColor,border:style.borderTopStyle,cursor:style.cursor};
  });
  assert.ok(actionBox.height>=44&&actionBox.width>180&&actionBox.background!=='rgba(0, 0, 0, 0)'&&
    actionBox.border==='solid'&&actionBox.cursor==='pointer',
    `monthly navigation must look and feel like a button: ${JSON.stringify(actionBox)}`);
  await adminPage.setViewportSize({width:390,height:844});
  const mobile=await monthAction.evaluate(link=>{
    const box=link.getBoundingClientRect(),parent=link.parentElement!.getBoundingClientRect();
    return {height:box.height,left:box.left,right:box.right,parentRight:parent.right,screen:innerWidth};
  });
  assert.ok(mobile.height>=44&&mobile.right<=mobile.parentRight+1&&mobile.right<=mobile.screen,
    `monthly button must stay tappable inside the exam card on phones: ${JSON.stringify(mobile)}`);
  await adminPage.setViewportSize({width:1280,height:900});
  await goto(adminPage,`/en/admin/routine/daily?classId=${group._id}&shift=${encodeURIComponent('সকাল')}&date=${examDate}`);
  assert.ok((await adminPage.locator('[data-daily-linked-exams]').innerText()).includes('Chapter 4'));
  assert.ok((await adminPage.locator('[data-dispatch-class-text]').innerText()).includes('Chapter 4'));
  assert.ok((await adminPage.locator('[data-notice-linked-exams]').textContent())?.includes('Chapter 4'));
  const linkedHref=await adminPage.locator('[data-linked-month-link]').getAttribute('href');
  assert.equal(new URL(linkedHref!,origin).searchParams.get('shift'),'morning');
  assert.equal(new URL(linkedHref!,origin).searchParams.get('class'),String(group._id));
  assert.equal(await CenterExamRoutine.countDocuments({classGroup:group._id,shift:'morning',month}),1,
    'linking the weekly board never duplicates the monthly published entry');
  await goto(noShift,'/en/dashboard/exam-routine');
  assert.equal(await noShift.locator('.exam-routine-syllabus').innerText(),'Evening only: shapes',
    'assigning the shift reveals only that shift’s notice');
  await goto(childPage,'/en/dashboard/exam-routine');
  assert.equal(await childPage.locator('.exam-routine-syllabus').innerText(),'Chapter 4\nExercise 2',
    'the morning child cannot see the evening syllabus');
  await goto(teacherPage,`/en/teacher/exams/${rows[0].exam}`);
  assert.equal(await teacherPage.getByText('Example ER-1').count(),1);
  assert.equal(await teacherPage.getByText('Example ER-2').count(),0,'marks grid is shift-isolated too');
  await goto(teacherPage,route);
  const managerPage=await login(manager,`/en/admin/students/exam-routine?class=${group._id}&shift=morning&month=${month}`);
  assert.equal(await managerPage.locator('.exam-routine-syllabus').innerText(),'Chapter 4\nExercise 2');
  // A correction is visible to families, without publishing the marks draft.
  await teacherPage.locator('.exam-routine-revisions details').first().locator('summary').click();
  await teacherPage.locator('.exam-routine-revisions textarea[name=syllabus]').fill('Chapter 5 only');
  await teacherPage.getByRole('button',{name:'Save changes'}).click();
  await teacherPage.getByRole('status').getByText('Routine updated').waitFor({timeout:30000});
  assert.equal((await CenterExamRoutine.findById(rows[0]._id).lean<{revision:number}|null>())?.revision,2);
  await goto(adminPage,`/en/admin/routine/daily?classId=${group._id}&shift=${encodeURIComponent('সকাল')}&date=${examDate}`);
  assert.ok((await adminPage.locator('[data-daily-linked-exams]').innerText()).includes('Chapter 5 only'),
    'editing the monthly source updates the weekly daily display without a second save');
  await goto(childPage,'/bn/dashboard/exam-routine');
  assert.equal(await childPage.locator('.exam-routine-syllabus').innerText(),'Chapter 5 only','syllabus is unchanged in either language');
  assert.equal((await CenterExam.findById(rows[0].exam).lean<{status:string;examShift:string;subjects:{passMarks:number}[]}|null>())?.status,'draft');
  // Role switches are checked live rather than trusted from the existing cookie.
  await CenterSettings.updateOne({key:'main'},{$set:{disabledRoles:['teacher']}},{upsert:true}); // the site may have made it already
  await goto(teacherPage,route);
  assert.equal(await teacherPage.locator('.exam-routine-entry').count(),0);
  console.log('Exam routine: dated teacher/staff publication, shift-isolated drafts, EN/BN, home, family privacy, correction and live role gate passed.');
 }finally{for(const context of sessions)await context.close().catch(()=>{});await browser?.close().catch(()=>{});server?.kill('SIGTERM');await mongoose.disconnect();await mongo.stop();if(logs)console.log('Server tail:',logs.slice(-1800))}
}
run().catch(error=>{console.error(error);process.exitCode=1});
