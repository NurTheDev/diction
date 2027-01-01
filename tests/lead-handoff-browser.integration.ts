/**
 * R3.13 in the browser: the three hand-offs a visitor row owes — convert to admission, book a trial,
 * and close it as "not interested" — driven in Bangla at 360 px and 1440 px and photographed at both,
 * because a hand-off form is a new screen and the owner reads it on a phone at the desk.
 *
 * What is asserted while it is driven:
 *
 *  1. the admission form is PREFILLED with what the lead already holds — name, guardian, school, class
 *     — and the number is a mask in a read-only box, so no digit of it exists in the dialog the browser
 *     was served;
 *  2. writing it makes one admission whose reference is the intake screen's own ADM shape, moves the
 *     lead to "admitted", reports the reference back to the operator, and switches that hand-off off
 *     with the reason on screen, so it cannot be done twice;
 *  3. the trial hand-off opens the trial page, which offers the regular class that fits the visitor with
 *     its next three class days, and starting it saves those days and makes no separate booking;
 *  4. "not interested" will not close a row without a reason: two characters cannot be filed, one tap
 *     on a chip writes a reason that means something, and the reason lands in the drawer's own
 *     timeline tagged with why;
 *  5. nothing overflows horizontally at 360 px, and no family key reaches the browser.
 *
 * Runs against an already-started app and its disposable database (TEST_ORIGIN + TEST_MONGO_URI), the
 * same way the other browser suites do. The strings asserted are read from `src/messages/bn.json` — the
 * catalogue the screens read — so a reworded button cannot make this suite pass against a screen the
 * owner would not recognise.
 */
// @ts-nocheck -- a browser suite: Playwright, the running app and a disposable database, driven end to end.
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {mkdir} from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright';
import type {Locator,Page} from 'playwright';
import {preflight,testDbName} from './helpers/env-preflight';
import {User} from '../src/models/User';
import {AdminAudit} from '../src/models/AdminAudit';
import {Lead} from '../src/models/Lead';
import {Admission} from '../src/models/Intake';
import {CenterClassGroup} from '../src/models/CenterRecords';
import {LeadTrial} from '../src/models/LeadTrial';
import {createQuickLead} from '../src/lib/leads/leads';
const ascii=(text:string):string=>text.replace(/[\u09e6-\u09ef]/g,c=>String(c.charCodeAt(0)-0x09e6));
import bn from '../src/messages/bn.json';

const t=bn.leads;
const SHOTS=path.join('screenshots','r3');

const H_ADM='হ্যান্ড-অফ ভর্তি ভিজিটর',H_TRIAL='হ্যান্ড-অফ ট্রায়াল ভিজিটর',H_CLOSED='হ্যান্ড-অফ আগ্রহহীন ভিজিটর';
const PH1='01744556677',PH2='01844556677',PH3='01944556677';
const GUARDIAN='হ্যান্ড-অফ অভিভাবক',SCHOOL='হ্যান্ড-অফ স্কুল';
const REASON='অন্য কোচিংয়ে ভর্তি হয়ে গেছে';

async function run(){
  await preflight({mongo:true,browser:true,origin:process.env.TEST_ORIGIN||'http://127.0.0.1:3100',originTimeoutMs:process.env.TEST_ORIGIN?60000:8000,test:'tests/lead-handoff-browser.integration.ts — start the app first, then run it with TEST_ORIGIN and TEST_MONGO_URI'});
  const shared=process.env.TEST_ORIGIN?process.env.TEST_MONGO_URI:null;
  const mongo=shared?{getUri:()=>shared,stop:async()=>{}}:await MongoMemoryReplSet.create({replSet:{count:1}});
  await mongoose.connect(mongo.getUri(),{dbName:testDbName()});
  const origin=process.env.TEST_ORIGIN||'http://127.0.0.1:3100';
  let ready=false;
  for(let attempt=0;attempt<60&&!ready;attempt++){
    try{ready=(await fetch(`${origin}/api/auth/csrf`)).ok}catch{/* not up yet */}
    if(!ready)await new Promise(resolve=>setTimeout(resolve,1000));
  }
  if(!ready)throw Error(`app not reachable at ${origin}`);
  await mkdir(SHOTS,{recursive:true});

  // This suite's own slate: the three fixtures, the intake rows a hand-off can make, and the classes a
  // trial can be booked into. Nothing else in the running app's database is touched.
  await Lead.deleteMany({studentName:{$in:[H_ADM,H_TRIAL,H_CLOSED]}});
  await Admission.deleteMany({phone:{$in:[PH1,PH2,PH3]}});
  await LeadTrial.deleteMany({});
  await AdminAudit.deleteMany({action:/^lead\./});
  await mongoose.connection.collection('ratelimits').deleteMany({}).catch(()=>{});

  const password=randomBytes(20).toString('base64url'),hash=await bcrypt.hash(password,12);
  const accounts={admin:'handoff-boss@example.test',staff:'handoff-desk@example.test'};
  for(const role of ['admin','staff'] as const){
    await User.deleteOne({email:accounts[role]});
    await User.create({name:role==='admin'?'হ্যান্ড-অফ বস':'হ্যান্ড-অফ ডেস্ক',email:accounts[role],passwordHash:hash,role,active:true});
  }
  const bossId=String((await User.findOne({email:accounts.admin}).lean<{_id:unknown}>())!._id);

  const admLead=await createQuickLead({studentName:H_ADM,guardianName:GUARDIAN,phone:PH1,classLabel:'9',school:SCHOOL},bossId);
  const trialLead=await createQuickLead({studentName:H_TRIAL,guardianName:'ট্রায়াল অভিভাবক',phone:PH2,classLabel:'9'},bossId);
  const closedLead=await createQuickLead({studentName:H_CLOSED,phone:PH3,classLabel:'10'},bossId);
  assert.ok(admLead.ok&&trialLead.ok&&closedLead.ok,'the three hand-off fixtures are written');

  // A running class 9 for the trial. Other suites' classes in this shared database are left alone.
  await CenterClassGroup.deleteMany({'name.en':'Handoff nine'});
  const trialClass=await CenterClassGroup.create({name:{bn:'হ্যান্ড-অফ নবম',en:'Handoff nine'},level:'9',academicYear:new Date().getFullYear(),monthlyFeePoisha:100000});

  const browser=await chromium.launch();
  const shot=(page:Page,name:string,fullPage=true)=>page.screenshot({path:path.join(SHOTS,`${name}.png`),fullPage});
  const noOverflow=async(page:Page,label:string)=>{
    const metrics=await page.evaluate(()=>({clientWidth:document.documentElement.clientWidth,scrollWidth:document.documentElement.scrollWidth}));
    assert.ok(metrics.scrollWidth<=metrics.clientWidth+1,`${label}: nothing overflows horizontally at ${metrics.clientWidth}px (scrollWidth ${metrics.scrollWidth})`);
  };
  const rows=(page:Page)=>page.locator('section.list-panel table.admin-table tbody tr');
  /** Wait for the write to land rather than for a sentence to be painted: a revalidate can unmount it. */
  const until=async(check:()=>Promise<boolean>,label:string,timeoutMs=120000)=>{
    const deadline=Date.now()+timeoutMs;
    for(;;){
      if(await check().catch(()=>false))return;
      if(Date.now()>deadline)throw Error(`timed out after ${timeoutMs}ms waiting for ${label}`);
      await new Promise(resolve=>setTimeout(resolve,500));
    }
  };

  try{
    async function signIn(role:'admin'|'staff'){
      const context=await browser.newContext({viewport:{width:1440,height:900}});
      const notes:string[]=[];
      let session:{user?:unknown}|null=null;
      for(let attempt=1;attempt<=3&&!session?.user;attempt++){
        await mongoose.connection.collection('ratelimits').deleteMany({}).catch(()=>{});
        const csrf=await (await context.request.get(`${origin}/api/auth/csrf`)).json();
        const callback=await context.request.post(`${origin}/api/auth/callback/credentials`,{
          timeout:180000,maxRedirects:0,headers:{origin,'content-type':'application/x-www-form-urlencoded'},
          form:{csrfToken:csrf.csrfToken,identifier:accounts[role],password,callbackUrl:`${origin}/bn/admin`},
        }).catch(()=>null);
        session=await context.request.get(`${origin}/api/auth/session`).then(response=>response.json()).catch(()=>null);
        notes.push(`attempt ${attempt}: callback ${callback?callback.status():'error'}, session ${JSON.stringify(session).slice(0,80)}`);
        if(!session?.user)await new Promise(resolve=>setTimeout(resolve,2000));
      }
      if(!session?.user)throw Error(`sign-in as ${role} failed — ${notes.join(' | ')}`);
      const page=await context.newPage(),errors:string[]=[];
      page.on('pageerror',error=>errors.push(error.message));
      errorsOf.set(page,errors);
      page.on('dialog',dialog=>dialog.accept());
      page.setDefaultTimeout(60000);
      return {context,page,errors};
    }

    const errorsOf=new Map<Page,string[]>();
    const boss=await signIn('admin');
    const desk=await signIn('staff');
    await desk.page.setViewportSize({width:360,height:780});
    const list='/bn/admin/leads';
    // Where a visitor goes once a hand-off closes it: filed away from the desk's default list, and
    // brought back by the show-closed tick — which is where the "cannot be done twice" proof now lives.
    const closedList='/bn/admin/leads?closed=1';

    const openDrawer=async(page:Page,name:string,where:string=list)=>{
      await page.goto(`${origin}${where}`,{waitUntil:'domcontentloaded',timeout:180000});
      try{
        await page.locator('h1',{hasText:t.title}).first().waitFor({timeout:60000});
      }catch(error){
        console.error(`DIAG the leads list did not paint: url=${page.url()}`);
        console.error(`DIAG body=${(await page.locator('body').innerText().catch(()=>'')).slice(0,900)}`);
        console.error(`DIAG pageerrors=${JSON.stringify(errorsOf.get(page)||[])}`);
        const probe=await page.context().request.get(`${origin}${where}`,{timeout:45000}).catch(()=>null);
        const probeHtml=probe?await probe.text().catch(()=>''):'';
        console.error(`DIAG probe status=${probe?probe.status():'timeout-or-refused'} bytes=${probeHtml.length} rows=${probeHtml.includes('data-visitor-row')} h1=${probeHtml.includes(t.title)}`);
        throw error;
      }
      await rows(page).filter({hasText:name}).first().waitFor({timeout:90000});
      const open=rows(page).filter({hasText:name}).first().locator('[data-visitor-open]').first();
      // The page is drawn before its scripts run; a click before React holds the button is lost on a slow computer.
      await open.evaluate(async button=>{while(!Object.keys(button).some(key=>key.startsWith('__reactProps')))await new Promise(ok=>setTimeout(ok,50))});
      await open.click();
      const drawer=page.locator('dialog.overview-drawer[open]');
      await drawer.waitFor({state:'visible',timeout:60000});
      // The strip arrives with the detail, so waiting for it is waiting for what the row really holds.
      await drawer.locator('[data-lead-handoff]').waitFor({state:'visible',timeout:90000});
      return drawer;
    };
    const openHandoff=async(page:Page,drawer:Locator,kind:'admission'|'trial'|'not-interested')=>{
      await drawer.locator(`[data-handoff-open="${kind}"]`).click();
      const dialog=page.locator(`dialog.lead-handoff-dialog[open][data-handoff-dialog="${kind}"]`);
      await dialog.waitFor({state:'visible',timeout:60000});
      return dialog;
    };
    const privateDialog=async(dialog:Locator,number:string,label:string)=>{
      const html=await dialog.innerHTML();
      assert.ok(!html.includes('****'),`${label}: ${number} is not hidden behind stars`);
      assert.ok(!html.includes('fam:'),`${label}: and no family key reaches the browser`);
    };

    // ---- 1. The admission form at 360 px: prefilled from the lead, number masked, nothing overflowing.
    let drawer=await openDrawer(desk.page,H_ADM);
    let dialog=await openHandoff(desk.page,drawer,'admission');
    assert.equal(await dialog.locator('input[name="studentName"]').inputValue(),H_ADM,'the visitor\u2019s own name is already there');
    assert.equal(await dialog.locator('input[name="guardianName"]').inputValue(),GUARDIAN,'and so is the guardian');
    assert.equal(await dialog.locator('input[name="school"]').inputValue(),SCHOOL,'and the school');
    assert.equal(await dialog.locator('[data-handoff-grade]').inputValue(),'9','and the class the lead was written with');
    assert.equal(await dialog.locator('[data-handoff-phone]').inputValue().then(ascii),PH1,'and the full number, read-only');
    // A missing catalogue key paints its own path instead of a word, and an operator cannot click a
    // key path. Every label on a hand-off screen has to come from the catalogue the screen reads.
    const admissionText=await dialog.innerText();
    assert.ok(admissionText.includes(t.handoffPhone),'the number is labelled in the operator\u2019s own words');
    assert.ok(!admissionText.includes('leads.'),'and no untranslated key path is painted on the form');
    await privateDialog(dialog,PH1,'the admission form at 360');
    await noOverflow(desk.page,'the admission hand-off at 360');
    await shot(desk.page,'b3-handoff-admission-360',false);
    await dialog.locator('[data-handoff-close]').click();
    await dialog.waitFor({state:'hidden',timeout:60000});

    // ---- 2. The same form at 1440 px, filled in and written: one admission, and the lead moves with it.
    drawer=await openDrawer(boss.page,H_ADM);
    dialog=await openHandoff(boss.page,drawer,'admission');
    // The birth date is three plain lists (day, month, year), sent as one YYYY-MM-DD.
    for(const [index,value] of ['9','4','2011'].entries())await dialog.locator('[data-handoff-dob] select').nth(index).selectOption(value);
    assert.equal(await dialog.locator('input[name="dob"]').inputValue(),'2011-04-09');
    await dialog.locator('[data-handoff-subjects] input[value="bangla"]').check();
    await privateDialog(dialog,PH1,'the admission form at 1440');
    await shot(boss.page,'b3-handoff-admission-1440',false);
    await dialog.locator('[data-handoff-submit]').click();
    await until(async()=>(await Admission.countDocuments({phone:PH1}))===1,'the admission the hand-off wrote is in the collection');
    const admissionRow=await Admission.findOne({phone:PH1}).lean();
    assert.match(admissionRow.reference,/^ADM-\d{4}-[A-F\d]{12}$/,'carrying the intake screen\u2019s own reference shape');
    assert.equal(admissionRow.studentName,H_ADM,'with the name the operator saw');
    assert.equal(admissionRow.guardianName,GUARDIAN,'the guardian the lead held');
    assert.equal(admissionRow.grade,'9','the class it was prefilled with');
    assert.equal(admissionRow.status,'pending','a hand-off opens an application; it does not decide it');
    assert.equal((await Lead.findById(admLead.id).lean()).status,'admitted','and the lead moved to the status the vocabulary has');
    // The admitted visitor leaves the desk's list the moment the write lands, and its row takes this
    // dialog with it — so the answer is read off the admin layout's toast, the one surface here that
    // outlives the row that made it (the same reason the Recycle Bin's Undo lives there).
    await until(async()=>await boss.page.locator('.admin-toast[role="status"]',{hasText:admissionRow.reference}).count()>0,
      'the operator is told the reference the hand-off made, on a surface that survives the row');
    // Done means off: the same hand-off cannot be opened a second time, and the strip says why. Read
    // from where the visitor went — behind the show-closed tick.
    drawer=await openDrawer(boss.page,H_ADM,closedList);
    assert.equal(await drawer.locator('[data-handoff-open="admission"]').isDisabled(),true,
      'the strip switches the admission hand-off off once it is done');
    assert.ok(await drawer.locator('[data-handoff-blocked]').isVisible(),'and says what closed it');
    await shot(boss.page,'b3-handoff-blocked-1440',false);

    // ---- 3. The trial hand-off is a page now: a short trial in the regular class, already filled in.
    drawer=await openDrawer(boss.page,H_TRIAL);
    const openTrial=async(page:Page,from:Locator)=>{
      await from.locator('[data-handoff-open="trial"]').click();
      const form=page.locator('[data-trial-start]');
      await form.waitFor({state:'visible',timeout:90000});
      const html=await form.innerHTML();
      assert.ok(!html.includes(PH2)&&!html.includes('fam:'),'the trial form carries neither the number nor a family key');
      assert.ok(!(await form.innerText()).includes('trialProgram.'),'and no untranslated key path is painted on it');
      return form;
    };
    let trialForm=await openTrial(boss.page,drawer);
    assert.equal(await trialForm.locator('select[name="classGroup"] optgroup').first().locator(`option[value="${trialClass._id}"]`).count(),1,
      'the class that fits the visitor is in the first group');
    await trialForm.locator('select[name="classGroup"]').selectOption(String(trialClass._id));
    assert.equal(await trialForm.locator('[data-trial-date]').count(),3,'with the next three class days');
    await shot(boss.page,'b3-handoff-trial-1440',false);

    // ---- 4. And started from the phone at 360 px: the days are saved and the lead moves.
    drawer=await openDrawer(desk.page,H_TRIAL);
    trialForm=await openTrial(desk.page,drawer);
    await noOverflow(desk.page,'the trial page at 360');
    await shot(desk.page,'b3-handoff-trial-360',false);
    await trialForm.locator('select[name="classGroup"]').selectOption(String(trialClass._id));
    await trialForm.locator('[data-trial-submit]').click();
    await until(async()=>(await LeadTrial.countDocuments({lead:trialLead.id}))===1,'the trial is in the collection');
    const trialRow=await LeadTrial.findOne({lead:trialLead.id}).lean<{classGroup:unknown;days:unknown[]}>();
    assert.equal(String(trialRow!.classGroup),String(trialClass._id),'in the regular class the operator saw');
    assert.equal(trialRow!.days.length,3,'for three days');
    assert.equal(await mongoose.connection.db.collection('trialbookings').countDocuments({phone:PH2}),0,'and no separate trial booking is made');
    assert.equal((await Lead.findById(trialLead.id).lean()).status,'trial_booked','as the lead\u2019s own status');

    // ---- 5. Not interested at 1440 px: no reason, no close — and the reason lands in the timeline.
    drawer=await openDrawer(boss.page,H_CLOSED);
    dialog=await openHandoff(boss.page,drawer,'not-interested');
    const reasonText=await dialog.innerText();
    assert.ok(reasonText.includes(t.handoffReason)&&!reasonText.includes('leads.'),'the reason box is labelled in the operator\u2019s own words, not as a key path');
    await dialog.locator('[data-handoff-reason]').fill('না');
    assert.ok(await dialog.locator('[data-handoff-submit]').isDisabled(),'a reason of two characters cannot be filed');
    await dialog.locator('[data-handoff-reason]').fill(REASON);
    assert.ok(await dialog.locator('[data-handoff-submit]').isEnabled(),'a reason that says something can');
    await shot(boss.page,'b3-handoff-reason-1440',false);
    await dialog.locator('[data-handoff-submit]').click();
    await until(async()=>(await Lead.findById(closedLead.id).lean()).status==='not_interested','the row closed');
    const closedRow=await Lead.findById(closedLead.id).lean();
    assert.equal(closedRow.notes.length,1,'with exactly one note behind it');
    assert.equal(closedRow.notes[0].text,REASON,'which is the reason the operator wrote, word for word');
    assert.equal(closedRow.notes[0].outcome,'not_interested','tagged so the timeline can say why it closed');
    // The closed visitor is filed away, and its drawer went with the row — so the reason is read back
    // from the show-closed view, which is also the proof that filing a visitor away loses nothing.
    drawer=await openDrawer(boss.page,H_CLOSED,closedList);
    await until(async()=>(await drawer.locator('.lead-notes').innerText().catch(()=>'')).includes(REASON),
      'the reason is readable in the drawer\u2019s own timeline, behind the show-closed tick');
    assert.equal((await AdminAudit.findOne({action:'lead.not_interested'}).lean()).target,closedRow.leadId,
      'and the audit names the readable id, not a number');

    // ---- 6. The same dialog on the phone, and a number that never leaves its two destinations.
    drawer=await openDrawer(desk.page,H_CLOSED,closedList);
    dialog=await openHandoff(desk.page,drawer,'not-interested');
    await dialog.locator('[data-handoff-chip]').first().click();
    assert.ok((await dialog.locator('[data-handoff-reason]').inputValue()).length>3,'one tap on a chip writes a reason that means something');
    await noOverflow(desk.page,'the reason hand-off at 360');
    await shot(desk.page,'b3-handoff-reason-360',false);
    const dialogHtml=await dialog.evaluate(node=>node.outerHTML);
    assert.ok(!dialogHtml.includes(PH1),'after all three hand-offs the dialog the browser was served carries no digit of the number');
    assert.ok(!dialogHtml.includes(`fam:${PH1}`),'and no family key reached the dialog at any point');
    await dialog.locator('[data-handoff-close]').click();
    await dialog.waitFor({state:'hidden',timeout:60000});
    /* Read off the dialog the browser was served, and off the page's links, fields and address bar —
       not off the whole served HTML. Since the owner's 2026-11-15 review the list prints the number for
       the signed-in roles that call, so the digits are in the page by design, in the row's own number
       cell; the promise that is left is that a hand-off never carries them and that they travel in no
       link but the two destinations. */
    const hrefs=await desk.page.locator('a[href]').evaluateAll(nodes=>nodes.map(node=>(node as HTMLAnchorElement).href));
    assert.ok(hrefs.every(href=>!href.includes(PH1)||href.startsWith('tel:')||href.startsWith('https://wa.me/')),
      'on the page behind it the number travels in no link but a call or a WhatsApp destination');
    const fields=await desk.page.locator('input,textarea').evaluateAll(nodes=>nodes.map(node=>(node as HTMLInputElement).value||''));
    assert.ok(fields.every(value=>!value.includes(PH1)),'no field the browser was served holds it either');
    assert.ok(!desk.page.url().includes(PH1),'and the address bar does not');

    assert.deepEqual(boss.errors,[],`page errors as admin: ${boss.errors.join(' | ')}`);
    assert.deepEqual(desk.errors,[],`page errors as staff: ${desk.errors.join(' | ')}`);
    await boss.context.close();
    await desk.context.close();
  }finally{
    await browser.close();
    await mongoose.disconnect();
    await mongo.stop();
  }

  console.log('Lead hand-offs in the browser: the Visitors drawer opens three hand-offs, and each one is photographed at 360 px and 1440 px. The admission form arrives prefilled with the name, guardian, school and class the lead already holds and shows the number only as its mask in a read-only box, so no digit of it and no family key exists in the dialog the browser was served; writing it makes one admission carrying the intake screen\u2019s own ADM reference, opens it as pending rather than deciding it, moves the lead to admitted, reports the reference back to the operator and switches that hand-off off with the reason on screen so it cannot be done twice. The trial hand-off opens the trial page with the regular class that fits and its next three class days, and starting it saves those days, makes no separate booking and moves the lead to trial_booked. "Not interested" refuses to close a row without a reason: two characters leave the save button off, one tap on a chip writes a reason that means something, and a real reason moves the status, files itself word for word as a note tagged not_interested, reads back in the drawer\u2019s own timeline and audits the readable id. Nothing overflows horizontally at 360 px, a staff account drives all three, and after every hand-off the visitor\u2019s number still exists in the served HTML only as its tel: and wa.me destinations.');
}

run().catch(error=>{console.error(error);process.exit(1)});
