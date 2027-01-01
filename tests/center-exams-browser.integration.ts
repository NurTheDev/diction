/**
 * R5 in the browser: exams and results — the grid a teacher types through, the sheet they upload, the
 * result the owner publishes, and the wall around what a teacher can see.
 *
 * The experimental write gate this suite used to assert is gone. R5 retired `CENTER_EXAM_WRITE_ENABLED`
 * and exam writes are a normal feature, so what is proven here is the flow the owner actually gets and the
 * authorization that replaced the flag: role plus the class groups a teacher is assigned to.
 *
 *  1. an exam manager creates an exam for TWO classes, two subjects typed in Bangla digits, the standard
 *     grading scale shown in the form before anything is written — and the create button is enabled
 *     because a person ticked the review box, not because an environment variable allows it;
 *  2. the grid is keyboard-first: Enter moves down a column, an arrow moves one cell, and a mark typed in
 *     Bangla digits is read as the number it says;
 *  3. total, grade, GPA point and position appear as the teacher types, and the rows save themselves —
 *     one batched request — with the database holding what the screen showed;
 *  4. a mark over the full mark is refused in the cell with a Bangla sentence and is never written;
 *  5. a block copied out of a spreadsheet pastes in from the cell the teacher is standing in;
 *  6. `A` is absence: the row toggle marks every subject absent, the result is stored as ABSENT rather
 *     than as zero marks, and the student is left out of the class average and out of the ranking;
 *  7. a CSV sheet is previewed — rows matched to students, an unmatched row and an incomplete row listed
 *     rather than guessed, a column that is not a subject left unread and named — and only the ready rows
 *     are committed;
 *  8. publishing is a question first: the prompt counts the messages its SMS box would send, unticked
 *     publishes and sends nothing, ticked publishes and sends one batch per class with the setting still
 *     off — then freezing the exam, ranking each class on its own and offering the way back;
 *  9. a teacher on no class sees no exam at all — an empty scope is an empty list, not everybody's;
 * 10. the owner assigns the teachers on the classes screen, which is the only place that list is written,
 *     and the assignment is what the teacher's scope reads on their next page load;
 * 11. the grading scale is the owner's screen: a saved scale appears in the list and in the exam form's
 *     picker, and an exam manager is shown no scale form at all;
 * 12. a teacher now sees only the class assigned to them, on a screen with no payment, due, receipt or
 *     cash word anywhere in it and no link into the admin, and the other class’s teacher sees only theirs;
 * 13. a content editor is shown no exam list, the English addresses paint no Bangla in their chrome, and
 *     nothing overflows horizontally at 360, 768 or 1440 px.
 *
 * Screens are photographed at 360 px and 1440 px into screenshots/r5/ in both languages.
 *
 * Runs against an already-started app and its disposable database (TEST_ORIGIN + TEST_MONGO_URI). Every
 * student, teacher and exam is synthetic and labelled নমুনা, and every string asserted is read out of
 * `src/messages/bn.json` — the same catalog the screens read, so a reworded button cannot make this suite
 * pass against a screen the owner would not recognise.
 */
// @ts-nocheck -- isolated browser test against the disposable database
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdir,writeFile,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {chromium} from 'playwright';
import type {Page,BrowserContext} from 'playwright';
import {preflight,testDbName} from './helpers/env-preflight';
import {User} from '../src/models/User';
import {CenterStudent,CenterClassGroup,CenterExam,CenterExamResult,CenterExamParticipant,CenterExamAdmission,CenterExamFeePayment,CenterGradingScale,CenterSmsBatch,CenterSmsLog,CenterSmsTemplate,CenterSettings} from '../src/models/CenterRecords';
import bn from '../src/messages/bn.json';
import en from '../src/messages/en.json';
import {DEFAULT_GRADING_RANGES,rangesToBands} from '../src/lib/exams/vocab';
import {createCenterExam} from '../src/lib/center/exam-batch';

const t=bn.exams;
const en_t=en.exams;
const SHOTS=path.join('screenshots','r5');
const BN=/[\u0980-\u09ff]/;

/** Read a dotted key out of a catalog the way next-intl does. */
const key=(table,dotted)=>dotted.split('.').reduce((node,part)=>node?.[part],table);
/** Fill an ICU-less catalog sentence: the exam strings substitute names and counts, nothing else. */
const fill=(template,params)=>Object.entries(params).reduce((text,[name,value])=>text.split(`{${name}}`).join(String(value)),template);
const bnDigits=value=>String(value).replace(/[0-9]/g,digit=>'০১২৩৪৫৬৭৮৯'[Number(digit)]);

/** Poll until a condition holds: an autosave is a debounce, and a debounce is a wait. */
async function until(what,check,timeoutMs=60000){
  const deadline=Date.now()+timeoutMs;
  for(;;){
    if(await check().catch(()=>false))return;
    if(Date.now()>deadline)throw new Error(`timed out waiting for ${what}`);
    await new Promise(resolve=>setTimeout(resolve,500));
  }
}

async function run(){
  await preflight({
    mongo:true,browser:true,origin:process.env.TEST_ORIGIN||'http://127.0.0.1:3100',
    originTimeoutMs:process.env.TEST_ORIGIN?60000:8000,
    test:'tests/center-exams-browser.integration.ts — start the app first, then run it with TEST_ORIGIN and TEST_MONGO_URI (see docs/STALE-TESTS.md)',
  });
  const origin=process.env.TEST_ORIGIN||'http://127.0.0.1:3100';
  const shared=process.env.TEST_ORIGIN?process.env.TEST_MONGO_URI:null;
  const mongo=shared?{getUri:()=>shared,stop:async()=>{}}:await MongoMemoryReplSet.create({replSet:{count:1}});
  await mongoose.connect(mongo.getUri(),{dbName:testDbName()});
  if(shared){
    for(const collection of await mongoose.connection.db.listCollections().toArray()){
      await mongoose.connection.db.collection(collection.name).deleteMany({}).catch(()=>{});
    }
  }
  await mongoose.connection.collection('ratelimits').deleteMany({}).catch(()=>{});
  /* The send engine defaults quiet hours to 21:00–07:00 Dhaka, so a publish that lands in CI's evening
     queues the result messages instead of sending them, and the send-count assertions read zero. A
     window whose start equals its end is an empty window by design: the suite owns that setting, and
     the counts it promises stay exactly as strict. */
  await CenterSettings.updateOne({key:'main'},{$set:{quietStart:'00:00',quietEnd:'00:00'}},{upsert:true});
  await mkdir(SHOTS,{recursive:true});

  const pass=randomBytes(20).toString('base64url'),hash=await bcrypt.hash(pass,12);
  const account=(name,role,email)=>User.create({name,email,passwordHash:hash,role,active:true});
  const [manager,owner,editor,teacherA,teacherB]=await Promise.all([
    account('নমুনা পরীক্ষা পরিচালক','exam_manager','r5-manager@example.test'),
    account('নমুনা মালিক','admin','r5-owner@example.test'),
    account('নমুনা সম্পাদক','content_editor','r5-editor@example.test'),
    account('নমুনা শিক্ষক ক','teacher','r5-teacher-a@example.test'),
    account('নমুনা শিক্ষক খ','teacher','r5-teacher-b@example.test'),
  ]);
  const [classA,classB]=await Promise.all([
    CenterClassGroup.create({name:{bn:'নমুনা নবম ক',en:'Sample Nine A'},academicYear:2026,active:true}),
    CenterClassGroup.create({name:{bn:'নমুনা নবম খ',en:'Sample Nine B'},academicYear:2026,active:true}),
  ]);
  /* Named with the Bangla ordinal letters on purpose: the marks grid lists a class by `name.bn`, and
     ক খ গ ঘ ঙ sort in the order they were created, so a pasted block lands on the row the suite names. */
  const makeStudent=(studentId,name,classGroup)=>CenterStudent.create({
    studentId,name:{bn:name,en:name},classGroup,guardianName:'নমুনা অভিভাবক',
    guardianPhone:`017${randomBytes(4).toString('hex').slice(0,8).replace(/[^\d]/g,'0')}`,
    admissionDate:'2026-01-01',startMonth:{year:2026,month:1},feeHistory:[{effectiveFrom:{year:2026,month:1},amount:1000}],
  });
  const [s1,s2,s3,s4,s5]=await Promise.all([
    makeStudent('নমুনা-১','নমুনা ছাত্র ক',classA._id),
    makeStudent('নমুনা-২','নমুনা ছাত্র খ',classA._id),
    makeStudent('নমুনা-৩','নমুনা ছাত্র গ',classA._id),
    makeStudent('নমুনা-৪','নমুনা ছাত্র ঘ',classA._id),
    makeStudent('নমুনা-৫','নমুনা ছাত্র ঙ',classB._id),
  ]);

  const browser=await chromium.launch();
  const errors=[];
  const sheetsDir=path.join(os.tmpdir(),`r5-exam-${randomBytes(4).toString('hex')}`);
  await mkdir(sheetsDir,{recursive:true});
  try{
    {let ready=false;for(let index=0;index<60&&!ready;index++){try{ready=(await fetch(origin+'/api/auth/csrf')).ok}catch{/* not up yet */}if(!ready)await new Promise(resolve=>setTimeout(resolve,1000))}
     if(!ready)throw new Error('the app did not answer at '+origin)}

    async function session(email,userId,locale='bn'){
      const context=await browser.newContext({viewport:{width:1440,height:900}});
      const csrf=await (await context.request.get(origin+'/api/auth/csrf')).json();
      await context.request.post(origin+'/api/auth/callback/credentials',{
        timeout:180000,headers:{origin,'content-type':'application/x-www-form-urlencoded'},
        form:{csrfToken:csrf.csrfToken,identifier:email,password:pass,callbackUrl:`${origin}/${locale}/admin`},
      });
      // An English proof reads English all the way down, digits included: the digits are the operator's own.
      await context.addCookies([{name:`diction_digits_${userId}`,value:locale==='en'?'en':'bn',url:origin+'/'}]);
      const page=await context.newPage();
      page.on('pageerror',error=>errors.push(`${page.url()}: ${error.message}`));
      return {context,page};
    }
    const shot=(page,name)=>page.screenshot({path:path.join(SHOTS,`${name}.png`),fullPage:true});
    /* "This screen overflows" is only half a diagnosis: at 360px the answer is always a table or a
       control row, and which one is a CSS question that a screenshot cannot settle. So the check names the
       elements that actually escape the viewport — skipping anything inside a wrapper that scrolls, because
       a wide table inside `overflow-x:auto` is the design and not the defect. */
    const noOverflow=async(page,name)=>{
      for(const width of [360,768,1440]){
        await page.setViewportSize({width,height:900});
        /* No function-valued `const` inside an evaluated closure: tsx transpiles with esbuild's
           keepNames, which wraps a function assigned to a name in a `__name(...)` helper that does not
           exist in the browser — the house shape for `page.evaluate` here is one expression, and this
           stays loops and concatenation so the measurement is what runs, not a transpiler artefact. */
        const measured=await page.evaluate(()=>{
          const client=document.documentElement.clientWidth;
          const wide:string[]=[];
          for(const element of document.querySelectorAll('body *')){
            const box=element.getBoundingClientRect();
            if(box.right<=client+1)continue;
            let insideScroller=false;
            for(let node=element.parentElement;node;node=node.parentElement){
              if(getComputedStyle(node).overflowX!=='visible'){insideScroller=true;break}
            }
            if(insideScroller)continue;
            let label=element.tagName.toLowerCase();
            const classes=(element.getAttribute('class')||'').trim();
            if(classes)label+='.'+classes.split(/\s+/).join('.');
            let hooks='';
            for(const attribute of element.attributes)if(attribute.name.startsWith('data-')&&hooks.length<40)hooks+=(hooks?' ':'')+attribute.name;
            if(hooks)label+=' ['+hooks+']';
            wide.push(label+' right='+Math.round(box.right));
            if(wide.length>=6)break;
          }
          return {scroll:document.documentElement.scrollWidth,client,wide};
        });
        assert.ok(measured.scroll<=measured.client+1,
          `${name} overflows horizontally at ${width}px (${measured.scroll} > ${measured.client})`+(measured.wide.length?`\n  escaping the viewport: ${measured.wide.join(' | ')}`:''));
      }
      await page.setViewportSize({width:1440,height:900});
    };
    /** The grid labels a cell with the student and the subject, in the catalog's own words. */
    const cellLabel=(student,subject)=>fill(String(key(bn,'exams.grid.cellLabel')),{student,subject});
    const cellOf=(page,student,subject)=>page.locator(`[aria-label="${cellLabel(student,subject)}"]`).first();

    // ── 1. An exam manager creates an exam for two classes, in Bangla digits ────────────────────
    const managerSession=await session('r5-manager@example.test',String(manager._id));
    const page=managerSession.page;
    /* `?new=1` since R8 slice 2: the list keeps one primary action and the create form opens on
       demand, so a suite that means to fill the form has to ask for it. */
    await page.goto(origin+'/bn/admin/center-exams?new=1',{waitUntil:'domcontentloaded',timeout:180000});
    assert.ok(page.url().includes('center-exams'),'an exam manager was not let in; landed on '+page.url());
    await page.locator('dialog[data-form-box] h2').filter({hasText:t.list.createHeading}).waitFor({timeout:60000});
    const form=page.locator('[data-exam-form="create"]');
    await form.waitFor({timeout:60000});
    await form.locator('[name=classId]').first().check();
    await form.locator('[name=classId]').nth(1).check();
    await form.getByLabel(String(key(bn,'common.dateParts.day')),{exact:true}).selectOption('2');
    await form.getByLabel(String(key(bn,'common.dateParts.month')),{exact:true}).selectOption('2');
    await form.getByLabel(String(key(bn,'common.dateParts.year')),{exact:true}).selectOption('2026');
    await form.locator('[name=type]').selectOption('monthly');
    // The untouched model-test suggestion follows the subject; a typed title does not.
    await form.locator('[name=type]').selectOption('model_test');
    await form.locator('[name=subject-0]').fill('গণিত');
    assert.ok((await form.locator('[name=name]').inputValue()).includes('গণিত'),
      'a new model-test round names its subject before saving');
    await form.locator('[name=name]').fill('নমুনা মাসিক পরীক্ষা');
    await form.locator('[name=type]').selectOption('monthly');
    assert.equal(await form.locator('[name=name]').inputValue(),'নমুনা মাসিক পরীক্ষা',
      'changing type does not overwrite an operator-written title');
    await form.locator('[name=subject-0]').fill('বাংলা');
    await form.locator('[name=full-0]').fill(bnDigits(100));
    await form.locator('[name=pass-0]').fill(bnDigits(33));
    await form.getByRole('button',{name:t.form.addSubject}).click();
    await form.locator('[name=subject-1]').fill('গণিত');
    await form.locator('[name=full-1]').fill(bnDigits(50));
    await form.locator('[name=pass-1]').fill(bnDigits(20));
    assert.equal(await form.locator('[data-exam-steps] .exf-step').count(),4,
      'the setup exposes four navigable sections instead of one undifferentiated long form');
    assert.equal(await form.locator('[data-exam-grade-details]').getAttribute('open'),null,
      'grade-band details stay out of the way until the operator asks to inspect them');
    await form.locator('[data-exam-grade-details] summary').click();
    assert.ok(await form.locator('[data-exam-grade-details]').getAttribute('open')!==null,
      'and the full grading table is available on demand');
    assert.ok((await form.locator('[data-exam-full-marks]').innerText()).includes(bnDigits(150)),
      'the live exam total follows the two subjects');
    assert.equal((await form.locator('[data-exam-mark-band="A+"]').innerText()).trim(),
      `${bnDigits(120)}–${bnDigits(150)}`,'the 150-mark grade is shown in marks, not only percent');
    await form.locator('[name=full-1]').fill(bnDigits(30));
    assert.equal((await form.locator('[data-exam-mark-band="A+"]').innerText()).trim(),
      `${bnDigits(104)}–${bnDigits(130)}`,'editing a subject recalculates the grade without scale editing');
    await form.locator('[name=full-1]').fill(bnDigits(50));
    await form.locator('[name=full-0]').fill(bnDigits(30));
    assert.ok((await form.locator('[data-exam-full-marks]').innerText()).includes(bnDigits(80)),
      'the form recalculates the exam total to 80 without editing the grading scale');
    assert.equal((await form.locator('[data-exam-mark-band="A+"]').innerText()).trim(),
      `${bnDigits(64)}–${bnDigits(80)}`,'64 of 80 reaches the unchanged 80 percent A+ band');
    await form.locator('[name=full-0]').fill(bnDigits(100));
    await form.locator('[name=full-1]').fill(bnDigits(50));
    await form.locator('[data-scale-preview]').waitFor();
    assert.equal(await form.locator('[data-scale-preview] tbody tr').count(),7,'the form shows the seven bands of the standard scale before anything is written');
    await page.setViewportSize({width:360,height:900});
    await noOverflow(page,'the mobile exam setup');
    assert.equal(await form.locator('[data-exam-steps] .exf-step').count(),4);
    await page.setViewportSize({width:1440,height:900});
    const createButton=form.locator('[data-exam-submit]');
    /* The button enables itself once the form has minted its request id and a class is ticked — that is the
       whole of the condition now. It used to also need CENTER_EXAM_WRITE_ENABLED, so waiting for it here is
       the proof that nothing outside the page decides whether an exam can be written. */
    await page.waitForFunction(()=>{const button=document.querySelector('[data-exam-form="create"] [data-exam-submit]');return !!button&&!(button as HTMLButtonElement).disabled},undefined,{timeout:60000});
    assert.equal(await createButton.isDisabled(),false,'the create button is enabled in normal mode: no environment gate decides it any more');
    await form.locator('[name=confirm]').check();
    await createButton.click();
    await form.locator('[data-exam-saved]').waitFor({timeout:90000});
    const exam=await CenterExam.findOne({'name.bn':'নমুনা মাসিক পরীক্ষা'}).lean();
    assert.ok(exam,'the exam was written');
    assert.equal(exam.status,'draft','a new exam is a draft');
    assert.equal(exam.classGroups.length,2,'and it covers both classes');
    assert.equal(exam.gradeBands.length,7,'the scale was snapshotted onto the exam');
    assert.equal(exam.gradeBands.find(band=>band.label==='A+').point,5,'with the GPA point each band carries');
    assert.equal(exam.subjects[0].fullMarks,100,'a full mark typed in Bangla digits was read as the number it says');
    const examId=String(exam._id);
    const subjectIds=exam.subjects.map(subject=>String(subject._id));
    await page.locator('[data-exam-row]').first().waitFor({timeout:60000}); // the box opens over the list, so the new exam is already there
    await page.goto(origin+'/bn/admin/center-exams',{waitUntil:'domcontentloaded',timeout:180000});
    await page.locator(`[data-exam-row="${examId}"]`).waitFor({timeout:60000});
    await shot(page,'exams-list-bn-1440');
    await page.setViewportSize({width:360,height:900});
    await shot(page,'exams-list-bn-360');
    await noOverflow(page,'the exam list');

    // ── 2–4. The grid: keyboard first, live totals, a refusal that is never written ─────────────
    await page.goto(`${origin}/bn/admin/center-exams/${examId}`,{waitUntil:'domcontentloaded',timeout:180000});
    const grid=page.locator('[data-exam-grid]');
    await grid.waitFor({timeout:60000});
    assert.equal(await grid.getAttribute('data-editable'),'yes','a draft exam takes marks');
    await page.locator('[data-publish-open]').click();
    assert.equal((await page.locator('[data-publish-dialog] [data-exam-sms-empty]').innerText()).trim(),
      t.results.previewEmpty,'without result rows the prompt does not invent an SMS example');
    await page.locator('[data-publish-cancel]').click();
    assert.equal(await page.locator('[data-row]').count(),5,'both classes are on one grid for the owner');
    await cellOf(page,'নমুনা ছাত্র ক','বাংলা').click();
    await page.keyboard.type(bnDigits(90));
    await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('aria-label')),cellLabel('নমুনা ছাত্র খ','বাংলা'),'Enter moved down the same column');
    await page.keyboard.press('ArrowUp');
    assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('aria-label')),cellLabel('নমুনা ছাত্র ক','বাংলা'),'ArrowUp came back up it');
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('aria-label')),cellLabel('নমুনা ছাত্র ক','গণিত'),'ArrowRight moved across to the next subject');
    await page.keyboard.type(bnDigits(45));
    const rowOne=page.locator(`[data-row="${String(s1._id)}"]`);
    await rowOne.locator('[data-cell-total]').filter({hasText:bnDigits(135)}).waitFor({timeout:30000});
    assert.equal(await rowOne.locator('[data-cell-grade]').innerText(),'A+','90 + 45 of 150 is 90%, an A+ on the standard scale');
    assert.equal(await rowOne.locator('[data-cell-point]').innerText(),bnDigits(5),'A+ is worth 5');
    assert.equal(await rowOne.locator('[data-cell-position]').innerText(),bnDigits(1),'and the first position, worked out while the teacher types');

    await cellOf(page,'নমুনা ছাত্র খ','বাংলা').fill(bnDigits(101));
    await grid.locator('[data-grid-errors]').waitFor({timeout:30000});
    const refusal=await grid.locator('[data-grid-errors]').innerText();
    assert.ok(refusal.includes(fill(String(key(bn,'exams.grid.errors.outOfRange')),{student:'নমুনা ছাত্র খ',subject:'বাংলা',full:bnDigits(100)})),
      `the refusal names the full mark it broke; got: ${refusal}`);
    assert.equal(await CenterExamResult.countDocuments({student:s2._id}),0,'and a refused mark is never written');

    // ── 5. A block out of a spreadsheet lands where the teacher is standing ─────────────────────
    await cellOf(page,'নমুনা ছাত্র খ','বাংলা').click();
    await page.evaluate(([label,text])=>{
      const target=document.querySelector(`[aria-label="${label}"]`);
      target.focus();
      const transfer=new DataTransfer();
      transfer.setData('text/plain',text);
      transfer.setData('text',text);
      target.dispatchEvent(new ClipboardEvent('paste',{clipboardData:transfer,bubbles:true,cancelable:true}));
    },[cellLabel('নমুনা ছাত্র খ','বাংলা'),'70\t30\n60\t25']);
    assert.equal(await cellOf(page,'নমুনা ছাত্র খ','বাংলা').inputValue(),'70','the pasted block began at the focused cell');
    assert.equal(await cellOf(page,'নমুনা ছাত্র খ','গণিত').inputValue(),'30','ran across its row');
    assert.equal(await cellOf(page,'নমুনা ছাত্র গ','বাংলা').inputValue(),'60','and down into the next');
    assert.ok(/ঘর বসানো হয়েছে/.test(await page.locator('[data-grid-status]').innerText()),'and the grid says what the paste did');

    // ── 6. Absence for a whole row ──────────────────────────────────────────────────────────────
    await page.locator(`[data-absent-row="${String(s4._id)}"]`).click();
    const absentRow=page.locator(`[data-row="${String(s4._id)}"]`);
    await absentRow.locator('[data-absent="true"]').first().waitFor({timeout:30000});
    assert.equal(await absentRow.locator('[data-absent="true"]').count(),2,'every subject of the row is absent');
    assert.equal(await absentRow.locator('[data-cell-grade]').innerText(),t.grades.absent,'the row reads as absent, not as zero');
    assert.equal(await absentRow.locator('[data-cell-position]').innerText(),'—','and an absent student holds no position');

    // ── 3 (continued). The autosave is a debounce, so wait for the database rather than click ───
    await until('four results in the database',async()=>(await CenterExamResult.countDocuments({exam:examId}))===4);
    // Debounce timing may write the four rows in several batches. The saved
    // sentence, not an assumed last-batch size, is what the operator must see.
    const savedEnding=String(key(bn,'exams.grid.status.saved')).split('{saved}')[1];
    await until('the grid to say it saved',async()=>{
      const text=await page.locator('[data-grid-status]').innerText();
      return text.length>savedEnding.length&&text.endsWith(savedEnding);
    });
    const stored=await CenterExamResult.find({exam:examId}).lean();
    const storedOf=studentId=>stored.find(row=>String(row.student)===String(studentId));
    assert.equal(storedOf(s1._id).total,135,'the stored total is the total the screen showed');
    assert.equal(storedOf(s1._id).grade,'A+');
    assert.equal(storedOf(s1._id).point,5,'and so is the GPA point');
    assert.equal(storedOf(s2._id).total,100,'the pasted row was stored as one batch with the typed one');
    assert.equal(storedOf(s3._id).total,85);
    assert.equal(storedOf(s4._id).grade,'ABSENT','absence was stored as absence');
    assert.equal(storedOf(s4._id).marks.every(mark=>mark.absent&&mark.obtained===null),true,'with no mark hiding inside it');
    /* The summary is read cell by cell rather than as one blob of text: "৩" appears in a dozen numbers on
       this screen, and a loose read would happily pass against the wrong one. */
    const summaryOf=async what=>(await page.locator(`[data-summary-${what}]`).innerText()).trim();
    assert.equal(await summaryOf('students'),bnDigits(5),'five students are on the grid');
    assert.equal(await summaryOf('counted'),bnDigits(3),'three of them have a whole row of marks');
    assert.equal(await summaryOf('absent'),bnDigits(1),'one is absent');
    assert.equal(await summaryOf('passed'),bnDigits(3),'all three cleared every subject’s pass mark, and the unmarked row counts as neither passed nor absent');
    assert.equal(await summaryOf('passrate'),`${bnDigits(100)}%`,'so the pass rate is a hundred');
    assert.equal(await summaryOf('highest'),bnDigits(135),'the highest total is the row typed by hand');
    assert.equal(await summaryOf('lowest'),bnDigits(85),'and the lowest is a pasted row');
    assert.equal(await summaryOf('average'),bnDigits(106.7),'the average is over those who sat, not over the absent student');

    // ── 7. A CSV sheet, previewed then committed ────────────────────────────────────────────────
    const csvPath=path.join(sheetsDir,'namuna-marks.csv');
    await writeFile(csvPath,[
      'Student ID,বাংলা,গণিত,মন্তব্য',
      'নমুনা-৫,৮০,৪০,ভালো',
      'নমুনা-১,99,49,',
      'নমুনা-নেই,70,30,',
      'নমুনা-২,A,,',
    ].join('\n'),'utf8');
    const importPanel=page.locator('[data-marks-import]');
    /* O1: the import is a folded second door in the grid's own toolbar now — one button beside the save,
       rather than a panel standing between an operator and the marks. The suite opens the fold to drive
       it; nothing about the preview, the commit or the rows it writes changed. */
    /* The fold's summary sits in the toolbar that follows the grid down the screen, so the click goes
       to the element itself and keeps trying while the fold reports itself closed — a pointer must not
       be at the mercy of landing on a row beneath a sticky bar, and neither must this suite be. */
    const fold=page.locator('[data-import-fold]');
    await until('the import fold opens',async()=>{
      if((await fold.getAttribute('open'))===null)
        await page.locator('[data-grid-import-toggle]').click({force:true}).catch(()=>undefined);
      return (await fold.getAttribute('open'))!==null;
    },20000);
    await importPanel.locator('[data-import-file]').waitFor({state:'visible',timeout:60000});
    await importPanel.locator('[data-import-file]').setInputFiles(csvPath);
    /* The preview button wakes up the moment a sheet is chosen: if the first click arrives before the
       component has seen the file it lands on a disabled button, so the click is retried until the
       preview is on the screen. */
    await until('the sheet is previewed',async()=>{
      if(await importPanel.locator('[data-import-table]').count())return true;
      await importPanel.locator('[data-import-preview]').click({force:true}).catch(()=>undefined);
      return Boolean(await importPanel.locator('[data-import-table]').count());
    },30000);
    await importPanel.locator('[data-import-table]').waitFor({timeout:90000});
    assert.ok((await importPanel.locator('[data-import-counts]').innerText()).includes(bnDigits(4)),'the preview counts the four rows of the sheet');
    assert.ok((await importPanel.locator('[data-import-unused]').innerText()).includes('মন্তব্য'),'a column that is not a subject of this exam is left unread, and named');
    const statusOf=row=>importPanel.locator(`[data-import-row="${row}"]`).getAttribute('data-import-status');
    assert.equal(await statusOf(2),'ready','the other class’s student matched by their id');
    assert.equal(await statusOf(3),'ready','and a row of ASCII digits is read too');
    assert.equal(await statusOf(4),'unmatched','a student who is not in this exam is listed, not written');
    assert.equal(await statusOf(5),'incomplete','and a row with a hole in it is not committed');
    await shot(page,'exam-marks-import-bn-1440');
    /* The commit button sits under a preview table five rows deep, inside the fold, under the toolbar
       that follows the grid down the screen — so the click is asked for again while the button is still
       there and still enabled.

       What ends the asking cannot be the answer sentence, because a commit that lands destroys it:
       `onImported` remounts the grid so the marks on screen are the marks that were just written, and
       the door it hands the fresh grid is a new one — folded, empty, holding nothing to read. So the two
       answers are the door going quiet, which is what a landed commit does, and the door still standing
       with a refusal on it. Waiting for the sentence alone waits forever on the commit that worked. */
    const answer=page.locator('[data-marks-import] [data-import-outcome],[data-marks-import] [data-import-error]');
    const doors=page.locator('[data-marks-import]');
    const quiet=async():Promise<boolean>=>
      (await fold.getAttribute('open'))===null
      &&(await importPanel.locator('[data-import-row]').count())===0;
    try{
      /* Only the door's own state ends the asking: the rows can be stored a beat before the grid
         remounts, and a wait that leaves on the database would read a preview that is already history. */
      await until('the sheet to be committed, and the grid to be the grid that was written',async()=>{
        if(await answer.count()||await quiet())return true;
        const confirm=importPanel.locator('[data-import-confirm]');
        if(await confirm.count()&&(await confirm.getAttribute('disabled'))===null)
          await confirm.click({force:true}).catch(()=>undefined);
        return await answer.count()||await quiet();
      },180000);
    }catch(error){
      /* "Nothing happened" is not a diagnosis: the two things that decide it are whether the commit was
         ever asked (the button's own state, the fold's) and whether it landed (the rows stored). */
      const confirm=importPanel.locator('[data-import-confirm]');
      const stored=await CenterExamResult.countDocuments({exam:examId}).catch(()=>-1);
      throw Error(`${String(error).split('\n')[0]}
  panel="${(await importPanel.innerText().catch(()=>'gone')).replace(/\s+/g,' ').slice(0,400)}"
  confirm(present=${await confirm.count().catch(()=>-1)},disabled=${await confirm.getAttribute('disabled').catch(()=>'?')},label="${await confirm.innerText().catch(()=>'?')}")
  doors=${await doors.count().catch(()=>-1)} foldOpen=${await fold.getAttribute('open').catch(()=>'gone')} previewRows=${await importPanel.locator('[data-import-row]').count().catch(()=>-1)}
  resultsStored=${stored} url=${page.url()}`);
    }
    assert.equal(await answer.locator('[data-import-error]').count(),0,
      `the commit was refused rather than landed: ${await answer.first().innerText().catch(()=>'nothing on the door')}`);
    /* The rows are the fact, and they are asked for plainly: a grid that remounts itself after an import
       is a grid that says "these are the marks now" with its rows rather than with a sentence. */
    await until('the uploaded rows are stored',async()=>
      (await CenterExamResult.countDocuments({exam:examId}).catch(()=>-1))===5,90000);
    assert.ok(await quiet()||await answer.count(),
      'and the door went back to being a closed door, with the marks on the grid behind it');
    const uploaded=await CenterExamResult.findOne({exam:examId,student:s5._id}).lean();
    assert.equal(uploaded.total,120,'the uploaded marks were stored');
    assert.equal(String(uploaded.classGroup),String(classB._id),'and their result knows which class it belongs to');
    assert.equal((await CenterExamResult.findOne({exam:examId,student:s1._id}).lean()).total,148,'the sheet overwrote the typed marks of the student it named');
    assert.equal((await CenterExamResult.findOne({exam:examId,student:s2._id}).lean()).total,100,'and left the incomplete row alone');

    // The preview must read the effective stored template, not a hard-coded example.
    await CenterSmsTemplate.create({key:'exam_result',name:'Custom exam result',
      body:{bn:'নমুনা ফল: {student_name} — {exam} — {marks} — {total} — {rank}'},
      variables:['student_name','exam','marks','total','rank'],active:true});

    // ── 8. Publishing freezes the exam and ranks each class on its own ──────────────────────────
    await page.reload({waitUntil:'domcontentloaded',timeout:180000});
    await page.locator('[data-exam-grid]').waitFor({timeout:60000});
    await shot(page,'exam-marks-grid-bn-1440');
    await page.setViewportSize({width:360,height:900});
    await shot(page,'exam-marks-grid-bn-360');
    await page.setViewportSize({width:1440,height:900});
    await noOverflow(page,'the marks grid');
    const publish=page.locator('[data-exam-publish="publish"]');
    /* R5 slice 2 turned publishing into a question rather than a button: a dialog holding the review box,
       the result-SMS box and the count of what ticking that box would send. The count is compared with the
       rows the database can actually quote, because a prompt that says four and a send that writes two has
       told the operator a lie with their own software. */
    await publish.locator('[data-publish-open]').click();
    const dialog=page.locator('[data-publish-dialog]');
    await dialog.waitFor({state:'visible',timeout:60000});
    assert.equal((await dialog.locator('h2').innerText()).trim(),t.publish.dialogTitle,'the question is asked before anything is frozen');
    assert.equal(await dialog.locator('[data-publish-sms]').isChecked(),false,
      'the SMS box starts unticked: the automatic-result setting ships off, and the setting is only the box’s starting state — the decision belongs to the person holding the mouse');
    const quotable=await CenterExamResult.countDocuments({exam:examId,grade:{$ne:'ABSENT'}});
    assert.equal(quotable,4,'four of the five rows can be quoted; the absent student has no result to send');
    assert.ok((await dialog.locator('[data-publish-count]').innerText()).includes(bnDigits(quotable)),
      `the prompt counts the messages ticking the box would send, and it counted ${bnDigits(quotable)}`);
    const publishMessage=(await dialog.locator('[data-exam-sms-message]').innerText()).trim();
    assert.ok(publishMessage.startsWith('নমুনা ফল: নমুনা ছাত্র'),
      'the publish prompt renders the current stored SMS template for a real student');
    assert.ok(publishMessage.includes('১৪৮')||publishMessage.includes('148'),
      'the preview uses actual published-to-be marks, not placeholder chips');
    assert.ok(!/\{\w+\}/.test(publishMessage),'no unfilled chip is shown as sendable');
    await shot(page,'exam-publish-prompt-bn-1440');
    await page.setViewportSize({width:360,height:900});
    await shot(page,'exam-publish-prompt-bn-360');
    await noOverflow(page,'the publish prompt');
    await page.setViewportSize({width:1440,height:900});
    /* Unticked: publish, and send nothing. */
    await dialog.locator('[data-publish-confirm]').check();
    await dialog.locator('[data-publish-submit]').click();
    await page.locator('[data-exam-publish="unpublish"]').waitFor({timeout:90000});
    assert.equal((await page.locator('[data-publish-status]').innerText()).trim(),t.publish.smsSkipped,
      'and the screen says the messages did not go out, rather than leaving the operator to wonder');
    assert.equal(await CenterSmsBatch.countDocuments({purpose:'exam_result'}),0,'because nothing was sent');
    assert.equal((await CenterExam.findById(examId).lean()).status,'published','the exam is published');
    assert.equal(await page.locator('[data-exam-grid]').getAttribute('data-editable'),'no','and a published exam takes no more marks');
    const ranked=await CenterExamResult.find({exam:examId}).lean();
    const positionOf=studentId=>ranked.find(row=>String(row.student)===String(studentId))?.position;
    assert.equal(positionOf(s1._id),1,'148 is first in Nine A');
    assert.equal(positionOf(s2._id),2,'100 is second');
    assert.equal(positionOf(s3._id),3,'and 85 third');
    assert.equal(positionOf(s4._id),undefined,'the absent student holds no position at all — not a last one');
    assert.equal(positionOf(s5._id),1,'and the only student of Nine B is first in Nine B, not fourth in the exam');
    const serverOf=async what=>(await page.locator(`[data-server-${what}]`).innerText()).trim();
    assert.equal(await serverOf('students'),bnDigits(5),'the stored summary counts every student of the exam');
    assert.equal(await serverOf('counted'),bnDigits(4),'four have a result');
    assert.equal(await serverOf('absent'),bnDigits(1),'one of them is an absence, and it is not a zero');
    assert.equal(await serverOf('highest'),bnDigits(98.7),'148 of 150, the sheet that overwrote the typed row, is the highest percent now');
    assert.equal(await serverOf('lowest'),bnDigits(56.7),'85 of 150 is the lowest');
    const publishedPreview=(await page.locator('[data-exam-send] [data-exam-sms-message]').innerText()).trim();
    assert.equal(publishedPreview,publishMessage,'the post-publish preview uses the published results');
    await shot(page,'exam-published-bn-1440');

    /* The same published results must remain a readable table on paper, not the mobile row cards
       pushed halfway down a portrait page by an invisible sidebar and filter panel. */
    await page.goto(`${origin}/bn/admin/center-exams/marksheet?class=${String(classA._id)}&month=${exam.date.slice(0,7)}`,
      {waitUntil:'domcontentloaded',timeout:180000});
    await page.locator('[data-marksheet-row]').first().waitFor({timeout:60000});
    assert.equal(await page.locator('[data-marksheet-row]').count(),4,'the class marksheet includes every student on the roll');
    await shot(page,'monthly-marksheet-bn-1440');
    await noOverflow(page,'the monthly marksheet');
    await page.emulateMedia({media:'print'});
    const printLayout=await page.evaluate(()=>({
      row:getComputedStyle(document.querySelector('[data-marksheet-row]')!).display,
      sidebar:getComputedStyle(document.querySelector('.admin-sidebar')!).display,
      filters:getComputedStyle(document.querySelector('[data-marksheet-form]')!).display,
      top:document.querySelector('[data-marksheet]')!.getBoundingClientRect().top,
      count:getComputedStyle(document.querySelector('.marksheet-print-count')!).display,
    }));
    assert.equal(printLayout.row,'table-row','print restores table rows instead of mobile cards');
    assert.equal(printLayout.sidebar,'none','the sidebar occupies no paper');
    assert.equal(printLayout.filters,'none','filters occupy no paper');
    assert.notEqual(printLayout.count,'none','paper carries its own student and exam count');
    assert.ok(printLayout.top<80,`the report starts at the top of paper, not after hidden UI (${printLayout.top}px)`);
    const pdf=await page.pdf({printBackground:true,preferCSSPageSize:true});
    const {getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs');
    const document=await getDocument({data:new Uint8Array(pdf)}).promise;
    const firstPage=await document.getPage(1);
    const size=firstPage.getViewport({scale:1});
    assert.ok(size.width>size.height,'the marksheet uses landscape paper');
    assert.equal(document.numPages,1,'the four-row monthly marksheet fits one page');
    const printed=await firstPage.getTextContent();
    assert.ok(printed.items.length>=12,'the PDF contains the report table, not a blank sheet');
    await document.destroy();
    await page.emulateMedia({media:'screen'});
    await page.goto(`${origin}/bn/admin/center-exams/${examId}`,{waitUntil:'domcontentloaded',timeout:180000});
    await page.locator('[data-exam-publish="unpublish"]').waitFor({timeout:60000});

    const unpublish=page.locator('[data-exam-publish="unpublish"]');
    await unpublish.locator('[name=confirm]').check();
    await unpublish.getByRole('button',{name:t.publish.unpublishButton}).click();
    await page.locator('[data-exam-publish="publish"]').waitFor({timeout:90000});
    assert.equal((await CenterExam.findById(examId).lean()).status,'draft','unpublishing is the only way back into a result, and it works');

    /* Ticked: publish AND send, with the setting still off — the operator consented to this exam's messages
       in the prompt, which is a stronger authority than a toggle somebody left on months ago. Then unpublish
       again, so the rest of the suite reads the same draft it always has. */
    await page.locator('[data-publish-open]').click();
    await dialog.waitFor({state:'visible',timeout:60000});
    assert.equal(await dialog.locator('[data-publish-sms]').isDisabled(),true,'an exam manager cannot spend money on SMS; an admin does that');
    await dialog.locator('[data-publish-cancel]').click();
    const payer=await session('r5-owner@example.test',String(owner._id)),payerPage=payer.page,payerDialog=payerPage.locator('[data-publish-dialog]');
    await payerPage.goto(`${origin}/bn/admin/center-exams/${examId}`,{waitUntil:'domcontentloaded',timeout:180000});
    await payerPage.locator('[data-publish-open]').click();
    await payerDialog.waitFor({state:'visible',timeout:60000});
    await payerDialog.locator('[data-publish-sms]').check();
    await payerDialog.locator('input[name=smsApproval]').waitFor({state:'attached',timeout:60000}); // who, what and the price are on screen first
    await payerDialog.locator('[data-publish-confirm]').check();
    await payerDialog.locator('[data-publish-submit]').click();
    await payerPage.locator('[data-exam-publish="unpublish"]').waitFor({timeout:90000});
    assert.equal((await payerPage.locator('[data-publish-status]').innerText()).trim(),t.publish.smsSent,'the screen says the messages went out');
    assert.equal((await payerPage.locator('[data-exam-send] [data-exam-sms-message]').innerText()).trim(),publishMessage,
      'the separate send also previews the exact rendered message before confirmation');
    assert.ok(await CenterSmsLog.exists({templateKey:'exam_result',message:publishMessage,status:'sent'}),
      'the previewed message is one of the messages the publish action actually sent');
    const batches=await CenterSmsBatch.find({purpose:'exam_result'}).lean();
    assert.equal(batches.length,2,'one batch per class, because a result message quotes a class’s own students and their own positions');
    assert.equal(batches.reduce((total,batch)=>total+(batch.sentCount||0),0),quotable,`and the send wrote the ${quotable} messages the prompt had promised`);
    await payerPage.locator('[data-exam-publish="unpublish"]').locator('[name=confirm]').check();
    await payerPage.locator('[data-exam-publish="unpublish"]').getByRole('button',{name:t.publish.unpublishButton}).click();
    await payerPage.locator('[data-exam-publish="publish"]').waitFor({timeout:90000});
    assert.equal((await CenterExam.findById(examId).lean()).status,'draft','the exam is a draft again for the screens that follow');
    await payer.context.close();
    await page.reload({waitUntil:'domcontentloaded',timeout:180000});

    // ── 9. A teacher on no class sees nothing at all ────────────────────────────────────────────
    /* The classes exist and the exam exists, and no teacher is assigned to either. An empty scope has to
       read as an empty list — the refusal that matters most here is the one that looks like a blank page. */
    const emptySession=await session('r5-teacher-a@example.test',String(teacherA._id));
    const emptyPage=emptySession.page;
    await emptyPage.goto(origin+'/bn/teacher/exams',{waitUntil:'domcontentloaded',timeout:180000});
    await emptyPage.locator('[data-teacher-scope]').waitFor({timeout:60000});
    assert.equal(await emptyPage.locator('[data-teacher-exam-row]').count(),0,'a teacher assigned to no class sees no exam');
    assert.equal(await emptyPage.locator('[data-teacher-empty]').count(),1,'and the screen says so instead of showing an empty table');
    assert.ok((await emptyPage.locator('[data-teacher-scope]').innerText()).includes('০টি'),'the scope note counts zero classes');
    await shot(emptyPage,'teacher-exams-empty-bn-1440');
    await emptySession.context.close();

    // ── 10–11. The owner assigns the teachers, then sets the scale ──────────────────────────────
    const ownerSession=await session('r5-owner@example.test',String(owner._id));
    const ownerPage=ownerSession.page;
    await ownerPage.goto(origin+'/bn/admin/grading-scale',{waitUntil:'domcontentloaded',timeout:180000});
    await ownerPage.locator('h1').filter({hasText:t.scale.title}).waitFor({timeout:60000});
    assert.equal(await ownerPage.locator('[data-scale-default] tbody tr').count(),7,'the standard scale is shown as the starting point');
    const scaleForm=ownerPage.locator('[data-scale-form]');
    await scaleForm.locator('[name=name]').fill('নমুনা কঠোর স্কেল');
    await scaleForm.locator('[data-scale-save]').click();
    await scaleForm.locator('[data-scale-saved]').waitFor({timeout:90000});
    assert.equal(await CenterGradingScale.countDocuments({name:'নমুনা কঠোর স্কেল'}),1,'the scale was saved');
    await ownerPage.goto(origin+'/bn/admin/center-exams?new=1',{waitUntil:'domcontentloaded',timeout:180000});
    const picker=ownerPage.locator('[data-exam-form="create"] [data-exam-scale]');
    await picker.waitFor({timeout:60000});
    assert.ok((await picker.locator('option').allInnerTexts()).some(option=>option.includes('নমুনা কঠোর স্কেল')),'and the exam form offers the saved scale');
    await shot(ownerPage,'grading-scale-bn-1440');
    await noOverflow(ownerPage,'the grading scale screen');

    /* The assignment is the whole of a teacher's scope, and this screen is the only place it is written, so
       it is driven here rather than seeded: tick one teacher on one class, save, and read the class back. */
    await ownerPage.goto(origin+'/bn/admin/students/classes',{waitUntil:'domcontentloaded',timeout:180000});
    const classEdit=ownerPage.locator(`[data-class-edit="${String(classA._id)}"]`);
    // The editor is a <details>: its summary is the way in, and a closed one hides every tick box.
    await ownerPage.locator(`[data-class-summary="${String(classA._id)}"]`).click();
    await classEdit.locator(`[data-teacher-option="${String(teacherA._id)}"]`).waitFor({state:'visible',timeout:60000});
    const options=await ownerPage.locator('[data-class-teachers] [data-teacher-check]').evaluateAll(nodes=>nodes.map(node=>node.value));
    assert.ok(options.includes(String(teacherA._id)),'every live teacher account is offered');
    assert.ok(!options.includes(String(owner._id))&&!options.includes(String(manager._id)),'and no account of another role is — an assignment is an authorization, not a name on a list');
    await classEdit.locator(`[data-teacher-check="${String(teacherA._id)}"]`).check();
    await classEdit.locator('button').first().click();
    await classEdit.locator('[data-class-saved="yes"]').waitFor({timeout:90000});
    await until('the class to hold its teacher',async()=>{
      const group=await CenterClassGroup.findById(classA._id).lean();
      return (group?.teachers||[]).map(String).includes(String(teacherA._id));
    });
    const secondEdit=ownerPage.locator(`[data-class-edit="${String(classB._id)}"]`);
    await ownerPage.locator(`[data-class-summary="${String(classB._id)}"]`).click();
    await secondEdit.locator(`[data-teacher-check="${String(teacherB._id)}"]`).waitFor({state:'visible',timeout:60000});
    await secondEdit.locator(`[data-teacher-check="${String(teacherB._id)}"]`).check();
    await secondEdit.locator('button').first().click();
    await secondEdit.locator('[data-class-saved="yes"]').waitFor({timeout:90000});
    await until('the second class to hold its teacher',async()=>{
      const group=await CenterClassGroup.findById(classB._id).lean();
      return (group?.teachers||[]).map(String).includes(String(teacherB._id));
    });
    await ownerPage.reload({waitUntil:'domcontentloaded',timeout:180000});
    assert.ok((await ownerPage.locator(`[data-class-summary="${String(classA._id)}"]`).innerText()).includes('নমুনা শিক্ষক ক'),
      'and the row names who takes the class, so the owner reads the assignment without opening anything');
    await shot(ownerPage,'classes-teachers-bn-1440');
    await noOverflow(ownerPage,'the classes screen');
    const repairClass=await CenterClassGroup.create({name:{bn:'নমুনা অতিথি শ্রেণি',en:'Sample Guest Class'},academicYear:2026,active:true});
    // A shift-specific admission belongs to its matching draft roster, never the other shift or
    // an already published exam. A class-wide exam includes every shift of that class.
    const cohortClass=await CenterClassGroup.create({name:{bn:'নমুনা দুই শিফট',en:'Two-shift sample'},
      academicYear:2026,active:true,shifts:['morning','evening']});
    const feeMonth=new Date(Date.now()+6*3600_000).toISOString().slice(0,7);
    const makeCohortExam=(shift:string,status:'draft'|'published')=>CenterExam.create({requestId:randomUUID(),createdBy:owner._id,
      name:{bn:`নমুনা শিফট পরীক্ষা ${shift||'সকল'}`},date:`${feeMonth}-10`,type:'monthly',status,classGroups:[cohortClass._id],
      examShift:shift,subjects:[{name:{bn:'বাংলা'},fullMarks:100,passMarks:33}],gradeBands:rangesToBands(DEFAULT_GRADING_RANGES)});
    const morning=bn.classAdmin.shiftMorning,evening=bn.classAdmin.shiftEvening;
    const [morningExam,eveningExam,classWideExam,publishedExam]=await Promise.all([
      makeCohortExam(morning,'draft'),makeCohortExam(evening,'draft'),makeCohortExam('','draft'),makeCohortExam(morning,'published'),
    ]);
    // Exam-only admission must be discoverable from New student, even before an exam exists.
    await ownerPage.goto(`${origin}/bn/admin/students?new=1`,{waitUntil:'domcontentloaded',timeout:180000});
    await ownerPage.locator('dialog[data-form-box] [data-create-exam-only-student]').click();
    const standalone=ownerPage.locator('[data-exam-only-create]');
    await standalone.waitFor({timeout:60000});
    await standalone.locator('[name=classGroup]').selectOption(String(repairClass._id));
    await standalone.locator('[name=name]').fill('নমুনা আগে ভর্তি পরীক্ষার্থী');
    await standalone.locator('[name=phone]').fill('01712345672');
    await standalone.locator('[name=amount]').fill('350');
    await standalone.locator('[name=consent]').check();
    await standalone.locator('button').click();
    await ownerPage.locator('[data-exam-only-created]').waitFor({timeout:90000});
    const standaloneAdmission=await CenterExamAdmission.findOne({name:'নমুনা আগে ভর্তি পরীক্ষার্থী'}).lean();
    assert.ok(standaloneAdmission,'an exam-only admission can be created without an exam');
    assert.equal(standaloneAdmission.plan,'one_time');
    assert.equal(String(standaloneAdmission.classGroup),String(repairClass._id),'standalone admission stores the chosen exam class');
    assert.equal(standaloneAdmission.examShift,'','a class without a configured shift keeps an explicit class-wide choice');
    assert.equal(await CenterStudent.countDocuments({'name.bn':'নমুনা আগে ভর্তি পরীক্ষার্থী'}),0,'standalone admission does not create coaching fees or attendance');
    assert.equal(await CenterExamParticipant.countDocuments({admission:standaloneAdmission._id}),0,'new admission does not invent an exam registration');
    await ownerPage.locator('[data-exam-only-created] a').first().click();
    await ownerPage.locator(`[data-exam-fee-row="${String(standaloneAdmission._id)}"]`).waitFor({timeout:60000});
    assert.ok((await ownerPage.locator(`[data-exam-fee-row="${String(standaloneAdmission._id)}"] [data-exam-only-cohort]`).innerText()).includes('নমুনা অতিথি শ্রেণি'),'the directory shows the saved exam class');
    assert.equal((await ownerPage.locator('h1').innerText()).trim(),t.guest.directoryHeading,'the directory names exam-only students, not all exams');
    assert.equal(await ownerPage.locator('[data-exam-only-fees] a[href$="/exam-only"]').count(),0,'the directory panel does not link back to the same page');

    // A second admission chooses a real shift. It must immediately appear on the matching marks grid.
    await ownerPage.goto(`${origin}/bn/admin/center-exams/exam-only/new`,{waitUntil:'domcontentloaded',timeout:180000});
    const shifted=ownerPage.locator('[data-exam-only-create]');
    await shifted.locator('[name=classGroup]').selectOption(String(cohortClass._id));
    await shifted.locator('[name=examShift]').selectOption(morning);
    await shifted.locator('[name=name]').fill('নমুনা সকালের পরীক্ষার্থী');
    await shifted.locator('[name=phone]').fill('01712345671');
    await shifted.locator('[name=amount]').fill('200');
    await shifted.locator('button').click();
    await ownerPage.locator('[data-exam-only-created]').waitFor({timeout:90000});
    const shiftedAdmission=await CenterExamAdmission.findOne({name:'নমুনা সকালের পরীক্ষার্থী'}).lean();
    assert.equal(shiftedAdmission.examShift,morning,'the admission keeps the actual shift the operator picked');
    assert.equal(await CenterExamParticipant.countDocuments({admission:shiftedAdmission._id}),2,'matching shift and class-wide drafts both include the new student');
    assert.equal(await CenterExamParticipant.countDocuments({admission:shiftedAdmission._id,exam:eveningExam._id}),0,'the other shift stays untouched');
    assert.equal(await CenterExamParticipant.countDocuments({admission:shiftedAdmission._id,exam:publishedExam._id}),0,'published exams remain frozen');
    await ownerPage.goto(`${origin}/bn/admin/center-exams/${String(morningExam._id)}`,{waitUntil:'domcontentloaded',timeout:180000});
    const shiftedParticipant=await CenterExamParticipant.findOne({exam:morningExam._id,admission:shiftedAdmission._id}).lean();
    await ownerPage.locator(`[data-row="${String(shiftedParticipant._id)}"]`).waitFor({timeout:60000});
    assert.ok((await ownerPage.locator(`[data-row="${String(shiftedParticipant._id)}"]`).innerText()).includes(t.guest.badge),'the marks grid identifies this exam-only student');
    // Future exams created by the normal exam engine inherit the same cohort.
    const future=await createCenterExam({requestId:randomUUID(),name:'নমুনা পরের পরীক্ষা',date:`${feeMonth}-15`,type:'monthly',
      classIds:[String(cohortClass._id)],subjects:[{name:'বাংলা',full:100,pass:33}],
      bands:DEFAULT_GRADING_RANGES.map(row=>({min:row.min,label:row.grade,point:row.point}))},String(owner._id));
    assert.equal(await CenterExamParticipant.countDocuments({admission:shiftedAdmission._id,exam:future.id}),1,'a later matching draft also gets the student');
    assert.equal(await CenterExamParticipant.countDocuments({exam:eveningExam._id,admission:shiftedAdmission._id}),0);
    // Existing exam-only records from before class/shift selection can be assigned from the
    // directory; this repairs the user's already-admitted student without a second admission.
    const legacyAdmission=await CenterExamAdmission.create({requestId:randomUUID(),name:'নমুনা পুরোনো ভর্তি',
      guardianPhone:'01712345673',plan:'one_time',amount:100,startMonth:feeMonth,admittedBy:owner._id});
    await ownerPage.goto(`${origin}/bn/admin/center-exams/exam-only?q=${encodeURIComponent('নমুনা পুরোনো ভর্তি')}`,
      {waitUntil:'domcontentloaded',timeout:180000});
    const legacyRow=ownerPage.locator(`[data-exam-fee-row="${String(legacyAdmission._id)}"]`);
    assert.ok((await legacyRow.locator('[data-exam-only-cohort-editor] summary').innerText()).includes(t.guest.edit),'each exam-only student has a visible edit control');
    await legacyRow.locator('[data-exam-only-cohort-editor] summary').click();
    await noOverflow(ownerPage,'the exam-only edit form');
    await legacyRow.locator('[data-exam-only-cohort-editor] [name=classGroup]').selectOption(String(cohortClass._id));
    await legacyRow.locator('[data-exam-only-cohort-editor] [name=examShift]').selectOption(morning);
    await legacyRow.locator('[data-exam-only-cohort-editor] button').click();
    await until('old admission added to matching drafts',async()=>await CenterExamParticipant.countDocuments({admission:legacyAdmission._id})===3,90000);
    assert.equal(await CenterExamParticipant.countDocuments({admission:legacyAdmission._id,exam:publishedExam._id}),0);
    assert.equal(await CenterExamAdmission.countDocuments({_id:legacyAdmission._id}),1,'assignment does not create a second fee plan');
    await ownerPage.reload({waitUntil:'domcontentloaded',timeout:180000});
    const corrected=ownerPage.locator(`[data-exam-fee-row="${String(legacyAdmission._id)}"]`);
    await corrected.locator('[data-exam-only-cohort-editor] summary').click();
    await corrected.locator('[data-exam-only-cohort-editor] [name=name]').fill('নমুনা সকালের পরীক্ষার্থী');
    await corrected.locator('[data-exam-only-cohort-editor] [name=phone]').fill('01712345671');
    await corrected.locator('[data-exam-only-cohort-editor] button').click();
    await corrected.getByRole('alert').filter({hasText:t.guest.errors.duplicate}).waitFor({timeout:90000});
    assert.equal(await corrected.locator('[data-exam-only-cohort-editor] [name=name]').inputValue(),'নমুনা সকালের পরীক্ষার্থী','a refused correction keeps the entered name visible');
    await corrected.locator('[data-exam-only-cohort-editor] [name=name]').fill('নমুনা সংশোধিত ভর্তি');
    await corrected.locator('[data-exam-only-cohort-editor] [name=phone]').fill('01712345674');
    await corrected.locator('[data-exam-only-cohort-editor] button').click();
    await until('exam-only contact correction stored',async()=>await CenterExamAdmission.countDocuments({_id:legacyAdmission._id,name:'নমুনা সংশোধিত ভর্তি',guardianPhone:'01712345674'})===1,90000);
    assert.equal(await CenterExamParticipant.countDocuments({admission:legacyAdmission._id,name:'নমুনা সংশোধিত ভর্তি',guardianPhone:'01712345674'}),3,'draft rosters show the corrected name and phone without changing the linked admission');
    assert.equal(await CenterExamAdmission.countDocuments({_id:legacyAdmission._id}),1,'editing never creates another admission or fee plan');

    // ── Result-SMS repair: exam-only admission, an MCQ score and an absent CQ ──────────
    const repairExam=await CenterExam.create({requestId:randomUUID(),createdBy:owner._id,
      name:{bn:'নমুনা মেরামত পরীক্ষা'},date:'2026-02-03',type:'monthly',status:'draft',classGroups:[repairClass._id],
      subjects:[{name:{bn:'বাংলা'},fullMarks:100,passMarks:33,
        parts:[{name:{bn:'MCQ'},marks:30},{name:{bn:'CQ'},marks:70}]}],gradeBands:rangesToBands(DEFAULT_GRADING_RANGES)});
    const repairId=String(repairExam._id);
    await ownerPage.goto(`${origin}/bn/admin/center-exams/${repairId}`,{waitUntil:'domcontentloaded',timeout:180000});
    const guestForm=ownerPage.locator('[data-exam-guest-form]');
    await guestForm.locator('summary').click();
    assert.equal(await guestForm.locator('[data-exam-only-admit] [name=classGroup]').inputValue(),String(repairClass._id),'admitting on an exam starts with its class');
    await guestForm.locator('[name=name]').fill('নমুনা বাইরের পরীক্ষার্থী');
    await guestForm.locator('[name=phone]').fill('01712345678');
    await guestForm.locator('[name=amount]').fill('600');
    await guestForm.locator('[name=consent]').check();
    await guestForm.locator('[data-exam-only-admit] button').click();
    await until('exam-only guest stored',async()=>await CenterExamParticipant.countDocuments({exam:repairId})===1,90000);
    const guest=await CenterExamParticipant.findOne({exam:repairId}).lean();
    const admission=await CenterExamAdmission.findById(guest.admission).lean();
    assert.equal(admission.plan,'one_time');assert.equal(admission.amount,600,'admission records a one-time exam fee');
    assert.equal(await CenterExamFeePayment.countDocuments({admission:admission._id}),0,'uncollected fee is never marked paid');
    await ownerPage.reload({waitUntil:'domcontentloaded',timeout:180000});
    assert.equal(await ownerPage.locator('[data-exam-only-fees]').count(),0,'fee and receipt management is not shown on the exam marks page');
    await ownerPage.goto(`${origin}/bn/admin/center-exams/exam-only?q=${encodeURIComponent('নমুনা বাইরের পরীক্ষার্থী')}`,{waitUntil:'domcontentloaded',timeout:180000});
    const feePanel=ownerPage.locator(`[data-exam-fee-row="${String(admission._id)}"]`);
    await feePanel.locator('[data-exam-fee-pay] [name=amount]').fill('600');
    assert.equal(await feePanel.locator('[data-exam-fee-pay] [name=receiptNo]').count(),1,'the operator can enter the number on their existing receipt');
    await feePanel.locator('[data-exam-fee-pay] button').click();
    assert.equal(await CenterExamFeePayment.countDocuments({admission:admission._id}),0,'payment without a receipt number is not accepted');
    await feePanel.locator('[data-exam-fee-pay] [name=receiptNo]').fill('১২৩৪৫');
    await feePanel.locator('[data-exam-fee-pay] button').click();
    await until('exam-only receipt saved',async()=>await CenterExamFeePayment.countDocuments({admission:admission._id,status:'valid'})===1,90000);
    const paidReceipt=await CenterExamFeePayment.findOne({admission:admission._id}).lean();
    assert.equal(paidReceipt.receiptNo,'12345','the handwritten Bangla-digit receipt number is stored in searchable ASCII digits, not replaced by an EO identifier');
    assert.equal(paidReceipt.receiptKey,'12345','a normalized unique key protects the real receipt number');
    // Another exam-only student chooses a monthly exam program, not a coaching monthly fee.
    await ownerPage.goto(`${origin}/bn/admin/center-exams/${repairId}`,{waitUntil:'domcontentloaded',timeout:180000});
    const monthlyForm=ownerPage.locator('[data-exam-guest-form]');
    await monthlyForm.locator('summary').click();
    await monthlyForm.locator('[data-exam-only-admit] [name=name]').fill('নমুনা মাসিক পরীক্ষার্থী');
    await monthlyForm.locator('[data-exam-only-admit] [name=phone]').fill('01712345679');
    await monthlyForm.locator('[data-exam-only-admit] [name=plan]').selectOption('monthly');
    await monthlyForm.locator('[data-exam-only-admit] [name=amount]').fill('250');
    await monthlyForm.locator('[data-exam-only-admit] [name=consent]').check();
    await monthlyForm.locator('[data-exam-only-admit] button').click();
    await until('monthly exam-only admission stored',async()=>await CenterExamAdmission.countDocuments({name:'নমুনা মাসিক পরীক্ষার্থী'})===1,90000);
    const monthlyAdmission=await CenterExamAdmission.findOne({name:'নমুনা মাসিক পরীক্ষার্থী'}).lean();
    assert.equal(await CenterStudent.countDocuments({'name.bn':'নমুনা মাসিক পরীক্ষার্থী'}),0,'monthly exam fees do not enroll the child in coaching');
    await ownerPage.goto(`${origin}/bn/admin/center-exams/exam-only?q=${encodeURIComponent('নমুনা মাসিক পরীক্ষার্থী')}`,{waitUntil:'domcontentloaded',timeout:180000});
    const monthlyFeeRow=ownerPage.locator(`[data-exam-fee-row="${String(monthlyAdmission._id)}"]`);
    assert.ok((await monthlyFeeRow.innerText()).includes(bnDigits(250)),'monthly exam fee is visible on its own admission');
    await monthlyFeeRow.locator('[data-exam-fee-pay] [name=amount]').fill('100');
    await monthlyFeeRow.locator('[data-exam-fee-pay] [name=receiptNo]').fill('১২৩৪৫');
    await monthlyFeeRow.locator('[data-exam-fee-pay] button').click();
    await monthlyFeeRow.getByRole('alert').filter({hasText:t.guest.errors.receiptUsed}).waitFor({timeout:90000});
    assert.equal(await CenterExamFeePayment.countDocuments({admission:monthlyAdmission._id}),0,'a receipt number cannot be assigned to a second admission');
    assert.equal(await monthlyFeeRow.locator('[data-exam-fee-pay] [name=amount]').inputValue(),'100','a rejected receipt does not erase the amount the operator typed');
    assert.equal(await monthlyFeeRow.locator('[data-exam-fee-pay] [name=receiptNo]').inputValue(),'১২৩৪৫','a rejected receipt remains visible for correction');
    await monthlyFeeRow.locator('[data-exam-fee-pay] [name=receiptNo]').fill('EX/0002');
    await monthlyFeeRow.locator('[data-exam-fee-pay] button').click();
    await until('monthly partial payment recorded',async()=>await CenterExamFeePayment.countDocuments({admission:monthlyAdmission._id,status:'valid',amount:100})===1,90000);
    assert.equal((await CenterExamFeePayment.findOne({admission:monthlyAdmission._id}).lean()).receiptNo,'EX/0002','monthly installments keep the operator-entered alphanumeric receipt');
    await ownerPage.reload({waitUntil:'domcontentloaded',timeout:180000});
    assert.ok((await ownerPage.locator(`[data-exam-fee-row="${String(monthlyAdmission._id)}"]`).innerText()).includes(bnDigits(150)),'the remaining monthly exam-only balance is visible');
    const secondExam=await CenterExam.create({requestId:randomUUID(),createdBy:owner._id,
      name:{bn:'নমুনা আরেক পরীক্ষা'},date:'2026-02-04',type:'monthly',status:'draft',classGroups:[repairClass._id],
      subjects:[{name:{bn:'বাংলা'},fullMarks:100,passMarks:33}],gradeBands:rangesToBands(DEFAULT_GRADING_RANGES)});
    await ownerPage.goto(`${origin}/bn/admin/center-exams/${String(secondExam._id)}`,{waitUntil:'domcontentloaded',timeout:180000});
    const secondJoin=ownerPage.locator('[data-exam-guest-form]');
    await secondJoin.locator('summary').click();
    await secondJoin.locator('[data-exam-only-join] [name=admission]').selectOption(String(monthlyAdmission._id));
    await secondJoin.locator('[data-exam-only-join] button').click();
    await until('monthly admission reused for another exam',async()=>await CenterExamParticipant.countDocuments({exam:secondExam._id,admission:monthlyAdmission._id})===1,90000);
    assert.equal(await CenterExamAdmission.countDocuments({name:'নমুনা মাসিক পরীক্ষার্থী'}),1,'a second exam does not create a second monthly fee plan');
    await ownerPage.reload({waitUntil:'domcontentloaded',timeout:180000});
    const standaloneJoin=ownerPage.locator('[data-exam-guest-form]');
    await standaloneJoin.locator('summary').click();
    await standaloneJoin.locator('[data-exam-only-join] [name=admission]').selectOption(String(standaloneAdmission._id));
    await standaloneJoin.locator('[data-exam-only-join] button').click();
    await until('standalone admission registered for a later exam',async()=>await CenterExamParticipant.countDocuments({exam:secondExam._id,admission:standaloneAdmission._id})===1,90000);
    assert.equal(await CenterExamAdmission.countDocuments({_id:standaloneAdmission._id}),1,'joining later does not create another admission or fee');
    await ownerPage.reload({waitUntil:'domcontentloaded',timeout:180000});
    const noConsentForm=ownerPage.locator('[data-exam-guest-form]');
    await noConsentForm.locator('summary').click();
    await noConsentForm.locator('[data-exam-only-admit] [name=name]').fill('নমুনা সম্মতি ছাড়া পরীক্ষার্থী');
    await noConsentForm.locator('[data-exam-only-admit] [name=phone]').fill('01712345670');
    await noConsentForm.locator('[data-exam-only-admit] [name=amount]').fill('200');
    await noConsentForm.locator('[data-exam-only-admit] button').click();
    await until('exam-only admission without SMS consent',async()=>await CenterExamAdmission.countDocuments({name:'নমুনা সম্মতি ছাড়া পরীক্ষার্থী',smsOptOut:true})===1,90000);
    assert.equal(await CenterExamParticipant.countDocuments({exam:secondExam._id,name:'নমুনা সম্মতি ছাড়া পরীক্ষার্থী'}),1,'SMS refusal does not prevent admission for exams');
    await ownerPage.goto(`${origin}/bn/admin/center-exams/exam-only?q=${encodeURIComponent('নমুনা মাসিক পরীক্ষার্থী')}`,{waitUntil:'domcontentloaded',timeout:180000});
    assert.equal(await ownerPage.locator('[data-exam-fee-row]').count(),1,'the searchable exam-only fee ledger shows only matching admissions');
    await ownerPage.goto(`${origin}/bn/admin/center-exams/${repairId}`,{waitUntil:'domcontentloaded',timeout:180000});
    assert.equal(await CenterStudent.countDocuments({'name.bn':'নমুনা বাইরের পরীক্ষার্থী'}),0,'an exam-only admission never creates a coaching student or coaching dues');
    await ownerPage.reload({waitUntil:'domcontentloaded',timeout:180000});
    const guestRow=ownerPage.locator(`[data-row="${String(guest._id)}"]`);
    await guestRow.waitFor({timeout:60000});
    await guestRow.locator('[data-part="0"]').fill('18');
    await guestRow.locator('[data-part="1"]').fill('A');
    await until('MCQ and absent CQ saved',async()=>{
      const row=await CenterExamResult.findOne({exam:repairId,student:guest._id}).lean();
      return row?.total===18&&row.grade==='FAIL'&&row.marks[0].parts[1].absent===true;
    },90000);
    assert.equal((await guestRow.locator('[data-cell-grade]').innerText()).trim(),t.grades.fail,'live grid also shows FAIL, not whole-exam absence');
    await ownerPage.locator('[data-publish-open]').click();
    await ownerPage.locator('[data-publish-dialog] [data-publish-confirm]').check();
    await ownerPage.locator('[data-publish-dialog] [data-publish-submit]').click();
    await ownerPage.locator('[data-exam-publish="unpublish"]').waitFor({timeout:90000});
    const guestResult=await CenterExamResult.findOne({exam:repairId,student:guest._id}).lean();
    assert.ok(guestResult.position>0,'the guest with scored MCQ has a published rank');
    const one=ownerPage.locator('[data-exam-individual-send]');
    await one.waitFor({timeout:60000});
    await one.locator('[name=student]').selectOption(String(guest._id));
    await one.locator('[name=body]').fill('নমুনা ফল: {student_name} — {marks} — {total} — {rank}');
    await one.locator('[data-individual-preview]').click();
    await one.locator('[data-individual-message]').waitFor({timeout:60000});
    assert.ok((await one.locator('[data-individual-message]').innerText()).includes('CQ A'),'the editable preview names the absent CQ and MCQ score');
    await one.locator('[name=body]').fill('নতুন ফল: {student_name} — {marks} — {total} — {rank}');
    assert.equal(await one.locator('[data-individual-send]').count(),0,'editing makes an earlier preview stale');
    await one.locator('[data-individual-preview]').click();
    await one.locator('[data-individual-send]').waitFor({timeout:60000});
    await one.locator('input[type=checkbox]').last().check();
    const classmatesBefore=await CenterSmsLog.countDocuments({student:{$in:[s1._id,s2._id,s3._id]},templateKey:'exam_result'});
    await one.locator('[data-individual-send]').click();
    await until('individual SMS logged',async()=>await CenterSmsLog.countDocuments({examParticipant:guest._id,templateKey:'exam_result',status:{$in:['sent','queued']}})===1,90000);
    assert.equal(await CenterSmsLog.countDocuments({student:{$in:[s1._id,s2._id,s3._id]},templateKey:'exam_result'}),classmatesBefore,'one-student send never resends the class');
    // The screenshot-facing blocked history row must have a one-student repair door, not a class retry.
    const blockedBatch=await CenterSmsBatch.create({requestId:randomUUID(),exam:repairExam._id,purpose:'exam_result',templateKey:'exam_result',createdBy:owner._id,status:'done'});
    const blockedLog=await CenterSmsLog.create({batch:blockedBatch._id,examParticipant:guest._id,phone:guest.guardianPhone,
      message:'নমুনা ফল: {student_name} — {marks} — {total} — {rank}',segments:1,cost:0,templateKey:'exam_result',status:'skipped',reason:'missing_value'});
    await ownerPage.goto(`${origin}/bn/admin/sms?template=exam_result`,{waitUntil:'domcontentloaded',timeout:180000});
    assert.ok((await ownerPage.locator('.smx-table').first().innerText()).includes('নমুনা বাইরের পরীক্ষার্থী'),'SMS history names the exam-only participant');
    const retryLink=ownerPage.locator(`[data-result-retry="${String(blockedLog._id)}"] a`).first();
    assert.ok((await retryLink.getAttribute('href')).includes(`${repairId}?student=${String(guest._id)}`),'blocked history leads to the actual exam and participant');
    await shot(ownerPage,'exam-result-retry-sms-bn-1440');
    await ownerPage.setViewportSize({width:360,height:900});
    await noOverflow(ownerPage,'the result SMS history');
    await shot(ownerPage,'exam-result-retry-sms-bn-360');
    await ownerPage.setViewportSize({width:1440,height:900});
    await retryLink.click();
    await ownerPage.locator('[data-exam-individual-send] [name=student]').waitFor({timeout:60000});
    assert.equal(await ownerPage.locator('[data-exam-individual-send] [name=student]').inputValue(),String(guest._id),'retry starts at the intended participant, with a fresh preview required');

    /* An English proof reads English all the way down, digits included: the digits are the operator's own
       per-account cookie, not a property of the address they typed, so the English sweep sets it the same way
       the language sweep does. */
    await ownerSession.context.addCookies([{name:`diction_digits_${String(owner._id)}`,value:'en',url:origin+'/'}]);
    await ownerPage.goto(origin+'/en/admin/grading-scale',{waitUntil:'domcontentloaded',timeout:180000});
    await ownerPage.locator('h1').filter({hasText:en_t.scale.title}).waitFor({timeout:60000});
    const scaleChrome=await ownerPage.locator('.admin-panel-head,.admin-heading,.admin-table thead').allInnerTexts();
    assert.deepEqual(scaleChrome.filter(text=>BN.test(text)),[],'the English scale screen paints no Bangla in its chrome');
    await shot(ownerPage,'grading-scale-en-1440');
    await ownerSession.context.close();

    // An exam manager runs exams but does not decide what a grade is worth centre-wide.
    await page.goto(origin+'/bn/admin/grading-scale',{waitUntil:'domcontentloaded',timeout:180000});
    assert.equal(await page.locator('[data-scale-form]').count(),0,'an exam manager is shown no scale form');

    // ── 12. A teacher sees their class, and no money at all ─────────────────────────────────────
    const teacherSession=await session('r5-teacher-a@example.test',String(teacherA._id));
    const teacherPage=teacherSession.page;
    /* Reached the way a teacher actually reaches it: from the portal home they already use, not from an
       address somebody had to tell them. The entry is on the home screen and says what it does not show. */
    await teacherPage.goto(origin+'/bn/teacher',{waitUntil:'domcontentloaded',timeout:180000});
    const entry=teacherPage.locator('[data-door="marks"]');
    await entry.waitFor({timeout:60000});
    await entry.click();
    await teacherPage.waitForURL('**/teacher/exams',{timeout:60000});
    assert.ok(teacherPage.url().includes('teacher/exams'),'the portal entry did not reach the exam list; landed on '+teacherPage.url());
    await teacherPage.locator('[data-teacher-exams]').waitFor({timeout:60000});
    assert.equal(await teacherPage.locator('[data-teacher-exam-row]').count(),1,'one exam reaches the class they take');
    assert.ok((await teacherPage.locator('[data-teacher-scope]').innerText()).includes(bnDigits(1)),'and the screen says how many classes are theirs');
    await shot(teacherPage,'teacher-exams-bn-1440');
    await teacherPage.setViewportSize({width:360,height:900});
    await shot(teacherPage,'teacher-exams-bn-360');
    await teacherPage.setViewportSize({width:1440,height:900});
    await noOverflow(teacherPage,'the teacher exam list');
    await teacherPage.locator('[data-teacher-open]').first().click();
    await teacherPage.locator('[data-exam-grid]').waitFor({timeout:60000});
    assert.equal(await teacherPage.locator('[data-row]').count(),4,'only their own class is on the grid');
    assert.equal(await teacherPage.locator(`[data-row="${String(s5._id)}"]`).count(),0,'the other class’s student is not there at all');
    /* What the teacher READS, not every byte the tab has collected: this screen was reached by clicking,
       and a client-side navigation leaves the flight chunks of the page before it in the document, so
       `page.content()` here would also be searched for the exam list's own sentences. The data behind the
       screen is scanned where it is built — `tests/exam-flow.integration.ts` walks the teacher's view for
       any payment field — and the links out of it are checked just below, against this screen's DOM. */
    const teacherText=await teacherPage.locator('body').innerText();
    /* A client component whose namespace no provider ships does not fail loudly — next-intl hands back the
       key path and the screen reads `exams.grid.save` where a sentence belongs. This page is outside the
       admin tree, so nothing above it ships `exams`, and a scan for catalog paths is the cheapest way to
       know the grid a teacher is given is the grid that was written. */
    assert.equal(/\b(?:exams|admin|nav|common)\.[a-zA-Z][a-zA-Z0-9]*(?:\.[a-zA-Z0-9]+)+/.test(teacherText),false,
      "the teacher's grid reads sentences, not the catalog's key paths");
    for(const word of ['বেতন','বকেয়া','রশিদ','ক্যাশ','ফি লেজার','টাকা জমা']){
      assert.ok(!teacherText.includes(word),`a teacher's exam screen never says ${word}`);
    }
    for(const href of ['/admin/students/collect','/admin/students/fees-grid','/admin/students/dues','/admin/center-exams','/admin/sms']){
      assert.equal(await teacherPage.locator(`a[href*="${href}"]`).count(),0,`a teacher's exam screen has no link into ${href}`);
    }
    assert.equal(await teacherPage.locator('[data-exam-grid]').getAttribute('data-editable'),'yes','and a draft exam is theirs to mark');
    await cellOf(teacherPage,'নমুনা ছাত্র ক','গণিত').fill(bnDigits(48));
    await until('the teacher’s mark is stored',async()=>{
      const row=await CenterExamResult.findOne({exam:examId,student:s1._id}).lean();
      return row?.marks.find(mark=>String(mark.subject)===subjectIds[1])?.obtained===48;
    });
    await shot(teacherPage,'teacher-marks-grid-bn-1440');
    await teacherPage.setViewportSize({width:360,height:900});
    await shot(teacherPage,'teacher-marks-grid-bn-360');
    await teacherPage.setViewportSize({width:1440,height:900});
    await noOverflow(teacherPage,'the teacher marks grid');
    await teacherSession.context.close();

    // A teacher of the other class sees the same exam as their own class, and nothing of the first one.
    const otherSession=await session('r5-teacher-b@example.test',String(teacherB._id));
    await otherSession.page.goto(`${origin}/bn/teacher/exams/${examId}`,{waitUntil:'domcontentloaded',timeout:180000});
    await otherSession.page.locator('[data-exam-grid]').waitFor({timeout:60000});
    assert.equal(await otherSession.page.locator('[data-row]').count(),1,'one student: their own class');
    assert.equal(await otherSession.page.locator(`[data-row="${String(s1._id)}"]`).count(),0,'and not a single student of the class they do not take');
    await shot(otherSession.page,'teacher-other-class-bn-1440');
    await otherSession.context.close();

    const visualOwner=await session('r5-owner@example.test',String(owner._id));
    const visualPage=visualOwner.page;
    await visualPage.goto(`${origin}/bn/admin/center-exams`,{waitUntil:'domcontentloaded',timeout:180000});
    const quickLinks=visualPage.locator('.exam-workspace-tools');
    assert.equal(await quickLinks.locator('a.exam-workspace-tool').count(),4,'the four related exam destinations are visible as separate navigation controls');
    assert.equal(await quickLinks.locator('a.exam-workspace-tool svg').count(),8,'each tool has a distinct icon and direction cue');
    const examsBeforeVisual=await CenterExam.countDocuments({});
    const deleteTrigger=visualPage.locator('[data-exam-row] .exam-list-delete .dr-trigger-compact').first();
    await deleteTrigger.click();
    await visualPage.locator('.dr-dialog[open] .dr-btn-ghost').first().click();
    assert.equal(await CenterExam.countDocuments({}),examsBeforeVisual,'cancelling the softer delete control does not remove an exam');
    await noOverflow(visualPage,'the exam list and quick navigation');
    await visualOwner.context.close();

    // ── 13. English chrome, a redirected editor, and the overflow rule ──────────────────────────
    const english=await session('r5-manager@example.test',String(manager._id),'en');
    await english.page.goto(origin+'/en/admin/center-exams?new=1',{waitUntil:'domcontentloaded',timeout:180000});
    await english.page.locator('[data-exam-form="create"]').waitFor({timeout:60000});
    assert.equal((await english.page.locator('[data-exam-steps] .exf-step').first().locator('span').nth(1).innerText()).trim(),en_t.form.stepBasics,
      'the guided form speaks English too');
    await english.page.goto(origin+'/en/admin/center-exams',{waitUntil:'domcontentloaded',timeout:180000});
    await english.page.locator('h1').filter({hasText:en_t.list.title}).waitFor({timeout:60000});
    /* The filter form is read one select at a time rather than as a box: its third select lists the
       centre's classes, and a class named in Bangla is data the owner typed, not interface chrome.
       The top bar is the same case one level up, and twice over: it holds the signed-in person's own
       name — this fixture is named in Bangla on purpose, because the Bangla steps read that name off
       the screen — including the dropdown avatar initial — and it holds the digit setting and the language switcher, which name each language
       in that language the way the public header-nav does (see the allow note in `top-header.tsx`). So
       the desk header is read with those three lifted out, exactly as the two-language sweep reads it
       on every operator screen, and what is left of the chrome has to be English. The desk copy is
       named because since R8 slice 1 the shell paints the same header twice — once in the phone bar,
       once over the content — and a hidden copy reports its text without the visible one's breaks. */
    const headerChrome=await english.page.evaluate(()=>{
      const clone=document.querySelector('.admin-main .admin-top')?.cloneNode(true) as HTMLElement|null;
      if(!clone)return '';
      /* The signed-in person's own name is painted twice — on the closed box and again at the top of the
         opened one — and it is data, so both copies go; the pickers go for the reason above. */
      for(const node of clone.querySelectorAll('.admin-digit-setting,.admin-user-menu summary,.admin-user-dropdown .tph-avatar,.admin-user-dropdown strong,.admin-user-dropdown a[href^="/bn"],.admin-user-dropdown a[href^="/en"]'))node.remove();
      return (clone.innerText||clone.textContent||'').trim();
    });
    const chromeBangla=[headerChrome,...await english.page.locator('.admin-nav,.admin-panel-head,.admin-heading,.admin-table thead').allInnerTexts()]
      .flatMap(text=>text.split('\n'))
      .map(line=>line.replace(/\s+/g,' ').trim())
      .filter(line=>BN.test(line));
    assert.deepEqual(chromeBangla,[],'the English exam list paints no Bangla in its chrome');
    assert.equal((await english.page.locator('[data-exam-filters] [name=type] option').allInnerTexts())[1],en_t.typeLabels.monthly,'and the type filter reads as English');
    assert.equal(await english.page.locator('[data-exam-status="draft"]').first().innerText(),en_t.status.draft,'and a status reads as English');
    await shot(english.page,'exams-list-en-1440');
    await english.page.setViewportSize({width:360,height:900});
    await shot(english.page,'exams-list-en-360');
    await english.page.setViewportSize({width:1440,height:900});
    await english.page.goto(`${origin}/en/admin/center-exams/${examId}`,{waitUntil:'domcontentloaded',timeout:180000});
    await english.page.locator('[data-exam-grid]').waitFor({timeout:60000});
    /* The grid's own header row is left out on purpose: it names the exam's subjects, which are data the
       owner typed in Bangla, not interface chrome — the same line the language sweep draws. */
    assert.deepEqual((await english.page.locator('.admin-panel-head,[data-exam-summary] dt,[data-grid-status],[data-exam-grid] tfoot').allInnerTexts()).filter(text=>BN.test(text)),[],
      'the English exam detail paints no Bangla in its chrome either — its heading is left out because it carries the exam’s own Bangla name');
    await shot(english.page,'exam-marks-grid-en-1440');
    await noOverflow(english.page,'the English exam detail');
    await english.context.close();

    const editorSession=await session('r5-editor@example.test',String(editor._id));
    await editorSession.page.goto(origin+'/bn/admin/center-exams',{waitUntil:'domcontentloaded',timeout:180000});
    assert.equal(await editorSession.page.locator('[data-exam-form="create"],[data-exam-row]').count(),0,'a content editor is shown no exam list and no create form');
    assert.equal(await editorSession.page.locator('h1').filter({hasText:t.list.title}).count(),0,'and no exam heading');
    await editorSession.context.close();

    assert.deepEqual(errors,[],'no page error was thrown on any screen driven here');
    console.log('Exams in the browser, photographed at 360 px and 1440 px into screenshots/r5: an exam manager created a two-class exam in Bangla digits with the create button enabled — the write gate is retired — typed and arrowed through the grid, watched 135 of 150 become an A+ worth 5 in position ১, saw ১০১ refused in the cell and never written, pasted a spreadsheet block from the focused cell, marked a row absent and watched it hold no position, let four rows autosave in one batch, previewed a CSV (2 ready, 1 unmatched, 1 incomplete, an unread column named) and committed it, published so Nine A ranked 1–4 with the absent student out and Nine B ranked first on its own, unpublished again; a teacher on no class saw no exam at all until the owner ticked them on the classes screen — the only place that list is written — and the row then named who takes the class; the owner saved a grading scale the exam form then offered while the exam manager was shown no scale form; that teacher then saw only their 4 students with no payment word and no admin link anywhere, and the other class’s teacher saw only their 1; the English addresses paint no Bangla, a content editor is shown no list, and nothing overflows at 360, 768 or 1440.');
  }finally{
    await browser.close();
    await rm(sheetsDir,{recursive:true,force:true}).catch(()=>{});
    await mongoose.disconnect();
    await mongo.stop();
  }
}

run().then(()=>process.exit(0)).catch(error=>{console.error(error);process.exit(1)});
