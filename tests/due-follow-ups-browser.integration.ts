import {HOME_CARDS} from '../src/lib/admin/home-layout';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {mkdir} from 'node:fs/promises';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import {chromium,type Page} from 'playwright';
import {preflight,testDbName} from './helpers/env-preflight';
import {User} from '../src/models/User';
import {CenterClassGroup,CenterPayment,CenterSettings,CenterStudent} from '../src/models/CenterRecords';
import {CenterDueFollowUp} from '../src/models/CenterDueFollowUp';
import {CenterDueCallClaim} from '../src/models/CenterDueCallClaim';
import {takeDueCallClaim,renewDueCallClaim,releaseDueCallClaim,claimsForFamilies} from '../src/lib/center/due-call-claims';
import {dhakaDay} from '../src/lib/admin/today';
import {formatDigits} from '../src/lib/admin/format';
import {liveClassDues} from '../src/lib/center/dues-query';
import {dueFollowUpBoard,saveDueContact,saveDueFamilyContact} from '../src/lib/center/due-follow-ups';
import {purgeRemovedStudents} from '../src/lib/center/student-purge';
import bn from '../src/messages/bn.json';

/** On a phone the Overview keeps this board folded; open it the way a person does. */
async function openBoard(page:Page){
  const fold=page.locator('details[data-phone-fold][data-ready]:has([data-due-followup-board])');
  await fold.waitFor({state:'attached',timeout:90000});
  if(await fold.getAttribute('open')===null)await fold.locator('> summary').click();
}

async function run(){
  const origin=process.env.TEST_ORIGIN||'http://127.0.0.1:3100';
  await preflight({mongo:true,browser:true,origin,originTimeoutMs:process.env.TEST_ORIGIN?60000:8000,
    test:'due-follow-ups browser — start test-mode first and set TEST_ORIGIN and TEST_MONGO_URI'});
  const shared=process.env.TEST_MONGO_URI;
  const mongo=shared?null:await MongoMemoryReplSet.create({replSet:{count:1}});
  await mongoose.connect(shared||mongo!.getUri(),{dbName:testDbName()});
  const browser=await chromium.launch();
  try{
    await CenterDueFollowUp.deleteMany({});
    await CenterDueCallClaim.deleteMany({});
    await CenterPayment.deleteMany({});
    await CenterStudent.deleteMany({});
    await CenterClassGroup.deleteMany({});
    await mongoose.connection.collection('ratelimits').deleteMany({}).catch(()=>{});
    const now=new Date(),today=dhakaDay(now);
    const past=new Date(Date.parse(`${today}T00:00:00Z`)-35*86400000);
    const start={year:past.getUTCFullYear(),month:past.getUTCMonth()+1};
    const dayAfter=new Date(Date.parse(`${today}T00:00:00Z`)+86400000).toISOString().slice(0,10);
    await CenterSettings.updateOne({key:'main'},{$set:{dueDay:1}},{upsert:true});
    const group=await CenterClassGroup.create({name:{bn:'ফলো-আপ ক্লাস',en:'Follow-up class'},academicYear:start.year,active:true});
    const password=randomBytes(20).toString('base64url'),hash=await bcrypt.hash(password,12);
    const actor=await User.create({name:'বকেয়া অ্যাডমিন',email:'due-work-admin@example.test',passwordHash:hash,role:'admin',active:true,homeLayout:[...HOME_CARDS]});
    const readOnly=await User.create({name:'পড়ার স্টাফ',email:'due-work-read@example.test',passwordHash:hash,role:'staff',active:true,
      featurePermissions:{payments:'read'}});
    const studentViewer=await User.create({name:'শিক্ষার্থী পাঠক',email:'due-work-students-read@example.test',passwordHash:hash,role:'staff',active:true,
      featurePermissions:{payments:'read',students:'read'}});
    const staff=await User.create({name:'বকেয়া স্টাফ',email:'due-work-staff@example.test',passwordHash:hash,role:'staff',active:true,
      featurePermissions:{payments:'write'}});
    const denied=await User.create({name:'কনটেন্ট লেখক',email:'due-work-editor@example.test',passwordHash:hash,role:'content_editor',active:true});
    const pauseFrom=new Date(Date.UTC(start.year,start.month,1));
    const make=async(code:string,name:string,status:'active'|'on_hold'|'removed'='active')=>CenterStudent.create({
      studentId:`DUE-${code}`,name:{bn:name,en:name},classGroup:group._id,startMonth:start,
      feeHistory:[{effectiveFrom:start,amount:1000}],status,
      holds:status==='on_hold'?[{start:{year:pauseFrom.getUTCFullYear(),month:pauseFrom.getUTCMonth()+1},
        reason:'paused',recordedBy:actor._id}]:[],
      guardianPhone:`017${String(10000000+Number(code)*1111111).slice(0,8)}`,
    });
    const owing=await make('1','বকেয়া শিক্ষার্থী');
    const held=await make('2','হোল্ড শিক্ষার্থী','on_hold');
    const cleared=await make('3','পরিশোধিত শিক্ষার্থী');
    await make('4','সরানো শিক্ষার্থী','removed');
    const pay=async(student:typeof owing)=>{
      const due=await liveClassDues(String(group._id));
      for(const month of due.rows.find(row=>String(row.student._id)===String(student._id))?.months||[])
        await CenterPayment.create({student:student._id,classGroupAtPayment:group._id,type:'monthly',
          academicYear:month.year,month:month.month,amount:month.due,receiptNo:`TEST-${student.studentId}-${month.year}-${month.month}`,
          paidOn:today,receivedBy:actor._id,groupId:`test-${student.studentId}-${month.year}-${month.month}`});
    };
    await pay(cleared);
    assert.ok((await liveClassDues(String(group._id))).rows.some(row=>String(row.student._id)===String(held._id)),
      'pre-hold arrears remain in the staff worklist');
    assert.equal((await dueFollowUpBoard()).newCount,2,'uncontacted students enter today\'s queue');

    async function signIn(user:typeof actor,width=1440){
      const context=await browser.newContext({viewport:{width,height:900}});
      const csrf=await (await context.request.get(`${origin}/api/auth/csrf`)).json();
      await context.request.post(`${origin}/api/auth/callback/credentials`,{timeout:180000,maxRedirects:0,
        headers:{origin,'content-type':'application/x-www-form-urlencoded'},
        form:{csrfToken:csrf.csrfToken,identifier:user.email||'',password,callbackUrl:`${origin}/bn/admin`}});
      assert.ok((await (await context.request.get(`${origin}/api/auth/session`)).json()).user,`sign-in for ${user.role}`);
      const page=await context.newPage();
      page.setDefaultTimeout(60000);
      return {context,page};
    }
    const simultaneous=await Promise.all([takeDueCallClaim(String(held._id),String(actor._id)),
      takeDueCallClaim(String(held._id),String(staff._id))]);
    assert.deepEqual([...simultaneous].sort(),['busy','ok'],'concurrent attempts have exactly one owner');
    const winner=simultaneous[0]==='ok'?String(actor._id):String(staff._id);
    assert.equal(await releaseDueCallClaim(String(held._id),winner),'ok');
    assert.equal(await CenterDueCallClaim.countDocuments(),0);
    const boss=await signIn(actor,360);
    const claimCard=async(card:import('playwright').Locator)=>{
      await card.locator('[data-due-claim-take]').click();
      await card.locator('[data-due-claim="mine"]').waitFor({timeout:90000});
    };
    const list=`${origin}/bn/admin/students/dues`;
    await boss.page.goto(list,{waitUntil:'domcontentloaded',timeout:180000});
    const row=boss.page.locator(`[data-dues-row="${owing._id}"]`);
    await row.waitFor({timeout:90000});
    assert.equal(await boss.page.locator(`[data-dues-row="${held._id}"]`).count(),1,'held arrears remain visible to staff');
    assert.equal(await boss.page.locator(`[data-dues-row="${cleared._id}"]`).count(),0,'paid student is not owed');
    assert.equal(await boss.page.locator('[data-dues-row]').count(),2,'the list contains only the two who owe');
    await boss.page.goto(`${list}?followUp=due`,{waitUntil:'domcontentloaded',timeout:180000});
    assert.equal(await boss.page.locator('[data-dues-followup-worklist] [data-due-followup-person]').count(),2,
      'all uncontacted debts are actionable on the filtered calling worklist');
    assert.equal(await boss.page.locator('[data-dues-table]').count(),0,'the financial table stays in the unfiltered view');
    await boss.page.goto(list,{waitUntil:'domcontentloaded',timeout:180000});
    await row.locator('[data-due-contact] button').first().click();
    const dialog=boss.page.locator('.due-contact-dialog[open]');
    await dialog.waitFor({state:'visible'});
    const mobile=await boss.page.evaluate(()=>{
      const box=document.querySelector('.due-contact-dialog[open]')!.getBoundingClientRect();
      return {left:box.left,right:box.right,viewport:window.innerWidth,scroll:document.documentElement.scrollWidth};
    });
    assert.ok(mobile.left>=0&&mobile.right<=mobile.viewport+1,'contact dialog fits a 360px screen');
    assert.ok(mobile.scroll<=mobile.viewport+1,'the page does not overflow horizontally on a 360px screen');
    await dialog.locator('select[name="outcome"]').selectOption('promised');
    await dialog.locator('textarea[name="note"]').fill('আগামীকাল বেতন দেবেন');
    assert.equal(await dialog.locator('input[name="nextDay"]').inputValue(),dayAfter,'tomorrow is offered in Dhaka time');
    await dialog.locator('button[type="submit"]').click();
    await dialog.locator('p[role="status"]',{hasText:bn.dues.followUp.saved}).waitFor({timeout:90000});
    const saved=await CenterDueFollowUp.findOne({student:owing._id}).lean();
    assert.equal(saved?.history.length,1,'one contact is logged once');
    assert.equal(saved?.latest.outcome,'promised');
    assert.equal(saved?.latest.note,'আগামীকাল বেতন দেবেন');
    assert.equal(await CenterPayment.countDocuments({student:owing._id}),0,'a promise never creates a receipt');
    await boss.page.goto(list,{waitUntil:'domcontentloaded',timeout:180000});
    await row.locator('[data-due-contact-last]').waitFor({timeout:90000});
    assert.ok((await row.locator('[data-due-contact-last]').innerText()).includes(bn.dues.followUp.outcomes.promised));
    assert.deepEqual((await dueFollowUpBoard()).rows.map(row=>row.id),[String(held._id)],'a future promise leaves only the uncontacted held student');
    await boss.page.goto(`${list}?followUp=due`,{waitUntil:'domcontentloaded',timeout:180000});
    assert.equal(await boss.page.locator('[data-dues-followup-worklist] [data-due-followup-person]').count(),1,
      'scheduled promises are removed from the daily worklist');
    // Advance the saved follow-up into today's work without changing the system clock.
    await CenterDueFollowUp.updateOne({student:owing._id},{$set:{nextDay:today,'latest.nextDay':today}});
    await boss.page.goto(`${origin}/bn/admin`,{waitUntil:'domcontentloaded',timeout:180000});
    await openBoard(boss.page);
    const board=boss.page.locator('[data-due-followup-board]');
    await board.waitFor({timeout:90000});
    assert.ok((await board.locator('[data-due-followup-count]').innerText()).includes('১'),'one promise is due today');
    const boardCard=board.locator(`[data-due-followup-card="${owing._id}"]`);
    assert.ok((await boardCard.locator('[data-due-followup-last]').innerText()).includes(bn.dues.followUp.outcomes.promised),
      'the Overview card shows the last recorded outcome to prevent duplicate calls');
    assert.ok((await boardCard.locator('[data-due-followup-last]').innerText()).includes(bn.dues.followUp.lastContact.split(':')[0]),
      'the Overview card identifies when the last contact happened');
    const phone=String(owing.guardianPhone);
    assert.ok((await boardCard.locator('[data-due-followup-phone]').innerText()).includes(formatDigits(phone,'bn')),
      'Overview displays the current guardian number, not just a call history status');
    assert.equal(await boardCard.locator('[data-due-followup-call]').count(),0,'manual call links require a claim');
    await claimCard(boardCard);
    assert.equal(await boardCard.locator('[data-due-followup-call]').getAttribute('href'),`tel:${phone}`);
    assert.equal(await boardCard.locator('[data-due-followup-wa]').getAttribute('href'),`https://wa.me/880${phone.slice(1)}`);
    assert.ok(!(await boardCard.locator('.due-followup-item').getAttribute('href'))?.includes(phone),
      'phone stays out of internal worklist URLs');
    assert.ok(!(await boardCard.locator('[data-due-followup-wa]').getAttribute('href'))?.includes('?text='),
      'manual WhatsApp does not prefill a fee demand');
    const screenshots='.integration-test-due-ui';
    await mkdir(screenshots,{recursive:true});
    const mobileBoard=await boss.page.evaluate(()=>({width:window.innerWidth,scroll:document.documentElement.scrollWidth,
      card:document.querySelector('[data-due-followup-board]')!.getBoundingClientRect().toJSON()}));
    assert.ok(mobileBoard.scroll<=mobileBoard.width+1,'Overview fits the mobile viewport');
    assert.ok(mobileBoard.card.left>=0&&mobileBoard.card.right<=mobileBoard.width+1,'queue card fits the mobile viewport');
    await board.screenshot({path:`${screenshots}/mobile.png`});
    for(const width of [768,1024]){
      await boss.page.setViewportSize({width,height:900});
      const layout=await boss.page.evaluate(()=>({viewport:window.innerWidth,scroll:document.documentElement.scrollWidth,
        contact:document.querySelector('[data-due-followup-card] .due-followup-contact')!.getBoundingClientRect().toJSON()}));
      assert.ok(layout.scroll<=layout.viewport+1,`Overview does not overflow at ${width}px`);
      assert.ok(layout.contact.left>=0&&layout.contact.right<=layout.viewport+1,`contact controls stay on screen at ${width}px`);
    }
    await boss.page.setViewportSize({width:1440,height:900});
    const desktopBoard=await boss.page.evaluate(()=>{
      const [a,b]=[...document.querySelectorAll('.due-followup-item')].map(node=>node.getBoundingClientRect());
      const summary=document.querySelector('.due-followup-summary')!.getBoundingClientRect();
      return {a:a?.toJSON(),b:b?.toJSON(),summary:summary.toJSON(),width:window.innerWidth,
        scroll:document.documentElement.scrollWidth};
    });
    assert.ok(desktopBoard.scroll<=desktopBoard.width+1,'Overview fits the desktop viewport');
    assert.ok(desktopBoard.a.left>desktopBoard.summary.right-1,'action cards sit beside, not below, the summary');
    assert.ok(desktopBoard.b.left>desktopBoard.a.right-1,'worklist cards form two columns on desktop');
    await board.screenshot({path:`${screenshots}/desktop.png`});
    await board.locator('a[href*="followUp=due"]').last().click();
    await boss.page.locator(`[data-dues-followup-worklist] [data-due-followup-person="${owing._id}"]`).waitFor({timeout:90000});
    assert.equal(await boss.page.locator('[data-dues-followup-worklist] [data-due-followup-person]').count(),2,
      'today\'s count and complete calling worklist include a promise and an uncontacted student');
    assert.equal(await boss.page.locator('button[data-sms-open], [data-sms-dialog]').count(),0,
      'filtering contacts must not turn into a class-wide SMS send');
    await pay(owing);
    await boss.page.reload({waitUntil:'domcontentloaded',timeout:180000});
    await boss.page.locator('h1').first().waitFor({timeout:90000});
    assert.equal(await boss.page.locator('[data-dues-followup-worklist] [data-due-followup-person]').count(),1,
      'a recorded payment clears its reminder but not the unrelated held arrears');
    assert.equal((await dueFollowUpBoard()).rows.length,1,'and clears its Overview reminder without deleting contact history');
    assert.equal((await CenterDueFollowUp.findOne({student:owing._id}).lean())?.history.length,1);
    assert.equal(await saveDueContact({studentId:String(owing._id),actorId:String(actor._id),outcome:'later',nextDay:dayAfter,note:''}),
      'not_due','the server refuses to schedule a paid student');
    // Work the remaining student directly from Overview, without opening the dues list.
    await boss.page.goto(`${origin}/bn/admin`,{waitUntil:'domcontentloaded',timeout:180000});
    await openBoard(boss.page);
    const heldCard=boss.page.locator(`[data-due-followup-card="${held._id}"]`);
    await heldCard.waitFor({timeout:90000});
    assert.equal(await heldCard.locator('[data-due-followup-last]').count(),0,'an uncontacted student has no invented history');
    // A second staff member cannot claim this phone while the first is calling.
    const contender=await signIn(staff);
    await contender.page.goto(`${origin}/bn/admin`,{waitUntil:'domcontentloaded',timeout:180000});
    const contenderCard=contender.page.locator(`[data-due-followup-card="${held._id}"]`);
    await claimCard(heldCard);
    assert.equal((await renewDueCallClaim(String(held._id),String(staff._id))).status,'not_owned',
      'another staff member cannot renew a claim they do not own');
    // Put the holder close to expiry so the countdown and renewal can be exercised in a browser.
    const heldLease=await CenterDueCallClaim.findOne({owner:actor._id}).sort({startedAt:-1});
    assert.ok(heldLease);
    const shortExpiry=new Date(Date.now()+90000);
    await CenterDueCallClaim.updateOne({_id:heldLease._id},{$set:{expiresAt:shortExpiry}});
    await boss.page.reload({waitUntil:'domcontentloaded',timeout:180000});
    await boss.page.waitForFunction(id=>/[০-৯]{2}:[০-৯]{2}/.test(
      document.querySelector(`[data-due-followup-card="${id}"] [data-due-claim-remaining]`)?.textContent||''),String(held._id));
    assert.ok((await heldCard.locator('[data-due-claim-remaining]').innerText()).includes('০১:'),
      'the Bangla countdown shows the short remaining lease');
    await heldCard.locator('[data-due-claim-renew]').click();
    await boss.page.waitForFunction(id=>/১[৪৫]:/.test(
      document.querySelector(`[data-due-followup-card="${id}"] [data-due-claim-remaining]`)?.textContent||''),String(held._id));
    const extended=await CenterDueCallClaim.findById(heldLease._id).lean();
    assert.ok(extended&&extended.expiresAt.getTime()>Date.now()+14*60000&&
      extended.expiresAt.getTime()>shortExpiry.getTime(),'renewal extends only the existing lease');
    assert.equal(await CenterDueCallClaim.countDocuments({_id:heldLease._id}),1,'renewal does not create another claim');
    assert.equal(await CenterDueFollowUp.countDocuments({student:held._id}),0,'renewal is not a logged contact');
    assert.equal(await CenterPayment.countDocuments({student:held._id}),0,'renewal does not change balances or payments');
    await contenderCard.locator('[data-due-claim-take]').click();
    await contender.page.reload({waitUntil:'domcontentloaded',timeout:180000});
    assert.ok((await contenderCard.locator('[data-due-claim-owner]').innerText()).includes(actor.name));
    assert.equal(await contenderCard.locator('[data-due-followup-call], [data-due-contact-open]').count(),0);
    assert.equal(await takeDueCallClaim(String(held._id),String(staff._id)),'busy');
    assert.equal(await CenterDueCallClaim.countDocuments(),2,'one lease per distinct guardian phone');
    // Expiry is checked at acquisition; no TTL monitor needs to run.
    await CenterDueCallClaim.updateMany({owner:actor._id},{$set:{expiresAt:new Date(Date.now()-1000)}});
    assert.equal((await renewDueCallClaim(String(held._id),String(actor._id))).status,'not_owned',
      'renewal cannot revive an expired lease');
    assert.equal(await takeDueCallClaim(String(held._id),String(staff._id)),'ok','expired claim can be reclaimed');
    // Both tabs were open before this takeover. Returning to each tab picks up the new holder
    // without waiting for 30 seconds or manually reloading every calling card.
    await contender.page.evaluate(()=>{window.dispatchEvent(new Event('blur'));window.dispatchEvent(new Event('focus'))});
    await contenderCard.locator('[data-due-claim="mine"]').waitFor({timeout:90000});
    await boss.page.evaluate(()=>{window.dispatchEvent(new Event('blur'));window.dispatchEvent(new Event('focus'))});
    await heldCard.locator('[data-due-claim="busy"]').waitFor({timeout:90000});
    assert.equal(await heldCard.locator('[data-due-followup-call], [data-due-contact-open]').count(),0,
      'a returned tab hides call controls when another staff member owns the number');
    assert.equal((await renewDueCallClaim(String(held._id),String(actor._id))).status,'not_owned',
      'the previous owner cannot extend a reclaimed lease');
    assert.equal(await releaseDueCallClaim(String(held._id),String(actor._id)),'not_owned');
    assert.equal(await releaseDueCallClaim(String(held._id),String(staff._id)),'ok');
    await boss.page.reload({waitUntil:'domcontentloaded',timeout:180000});
    await claimCard(heldCard);
    await heldCard.locator('[data-due-contact-open]').click();
    const overviewDialog=boss.page.locator('.due-contact-dialog[open]');
    await overviewDialog.waitFor({state:'visible'});
    assert.equal(await overviewDialog.locator('form').count(),1);
    assert.equal(await overviewDialog.locator('input[name="nextDay"]').inputValue(),dayAfter);
    await overviewDialog.locator('select[name="outcome"]').selectOption('later');
    await overviewDialog.locator('textarea[name="note"]').fill('ফোনে কথা হয়েছে');
    await overviewDialog.locator('button[type="submit"]').click();
    await boss.page.locator('.admin-toast[role="status"]',{hasText:bn.dues.followUp.saved}).waitFor({timeout:90000});
    await heldCard.waitFor({state:'detached',timeout:90000});
    const direct=await CenterDueFollowUp.findOne({student:held._id}).lean();
    assert.equal(direct?.latest.outcome,'later');
    assert.equal(direct?.latest.note,'ফোনে কথা হয়েছে');
    assert.equal(direct?.history.length,1,'the direct action logs exactly one contact');
    assert.equal(await CenterPayment.countDocuments({student:held._id}),0,'direct follow-up never records money');
    assert.equal((await dueFollowUpBoard()).rows.length,0,'the next-day follow-up leaves today\'s Overview queue');
    await CenterDueFollowUp.updateOne({student:held._id},{$set:{nextDay:today,'latest.nextDay':today}});
    // A read-only permission may review contacts but never write them; a write grant may work the queue.
    const reader=await signIn(readOnly);
    await reader.page.goto(list,{waitUntil:'domcontentloaded',timeout:180000});
    await reader.page.locator(`[data-dues-row="${held._id}"] [data-due-contact] button`).first().click();
    assert.equal(await reader.page.locator('.due-contact-dialog[open] form').count(),0);
    assert.ok((await reader.page.locator('.due-contact-dialog[open]').innerText()).includes(bn.dues.followUp.readOnly));
    await reader.page.goto(`${origin}/bn/admin`,{waitUntil:'domcontentloaded',timeout:180000});
    const readCard=reader.page.locator(`[data-due-followup-card="${held._id}"]`);
    await readCard.waitFor({timeout:90000});
    assert.ok((await readCard.locator('[data-due-followup-last]').innerText()).includes(bn.dues.followUp.outcomes.later));
    assert.equal(await readCard.locator('[data-due-claim-take], [data-due-claim-renew], [data-due-followup-call]').count(),0,
      'payment-read staff cannot acquire or renew a call claim');
    assert.equal(await readCard.locator('[data-due-contact-open], .due-followup-record-button').count(),0,
      'payment-read staff can see prior contact but cannot write from Overview');
    const worker=await signIn(staff);
    await worker.page.goto(list,{waitUntil:'domcontentloaded',timeout:180000});
    await worker.page.locator(`[data-dues-row="${held._id}"] [data-due-contact] button`).first().click();
    assert.equal(await worker.page.locator('.due-contact-dialog[open] form').count(),1);
    await worker.page.goto(`${origin}/bn/admin`,{waitUntil:'domcontentloaded',timeout:180000});
    const workCard=worker.page.locator(`[data-due-followup-card="${held._id}"]`);
    await claimCard(workCard);
    await workCard.locator('[data-due-contact-open]').click();
    assert.equal(await worker.page.locator('.due-contact-dialog[open] form').count(),1,
      'payment-write staff can record an outcome from Overview');
    await worker.page.locator('.due-contact-dialog[open] .due-contact-head button').click();
    await workCard.locator('[data-due-claim-release]').click();
    await workCard.locator('[data-due-claim-take]').waitFor({timeout:90000});
    const outsider=await signIn(denied);
    await outsider.page.goto(list,{waitUntil:'domcontentloaded',timeout:180000});
    await outsider.page.waitForURL(url=>!url.pathname.includes('/students/dues'),{timeout:90000});
    assert.equal(await outsider.page.locator('[data-due-contact]').count(),0);
    // An older, cleared month must not defer a different live debt, yet its last call remains visible.
    await CenterDueFollowUp.updateOne({student:held._id},{$set:{nextDay:dayAfter,'latest.nextDay':dayAfter,
      'latest.months':['1900-01']}});
    assert.equal((await dueFollowUpBoard()).rows.find(entry=>entry.id===String(held._id))?.state,'new');
    await boss.page.goto(`${list}?followUp=due`,{waitUntil:'domcontentloaded',timeout:180000});
    const stale=boss.page.locator(`[data-dues-followup-worklist] [data-due-followup-person="${held._id}"]`);
    await stale.locator('[data-due-followup-last]').waitFor({timeout:90000});
    assert.ok((await stale.innerText()).includes(bn.dues.followUp.states.new));
    const noNumber=await make('5','ফোন নেই');
    await CenterStudent.updateOne({_id:noNumber._id},{$set:{guardianPhone:''}});
    assert.equal(await takeDueCallClaim(String(noNumber._id),String(actor._id)),'not_due',
      'a missing-number correction task cannot be claimed through a direct action');
    await boss.page.goto(`${origin}/bn/admin`,{waitUntil:'domcontentloaded',timeout:180000});
    await openBoard(boss.page);
    const correctionLink=boss.page.locator('[data-due-followup-board] [data-due-phone-correction-link]');
    assert.ok((await correctionLink.innerText()).includes('১'),'Overview points to the uncallable debtor');
    assert.equal(await boss.page.locator(`[data-due-followup-card="${noNumber._id}"]`).count(),0,
      'an uncallable student cannot displace a callable Overview preview card');
    await correctionLink.click();
    const correction=boss.page.locator('[data-due-phone-correction]');
    await correction.locator(`[data-due-phone-fix="${noNumber._id}"]`).waitFor({timeout:90000});
    assert.equal(await boss.page.locator(`[data-due-followup-card="${noNumber._id}"]`).count(),0);
    assert.equal(await correction.locator('[data-due-followup-call], [data-due-followup-wa], [data-due-claim-take]').count(),0,
      'an unusable number has no call, chat or claim actions');
    const correctionEdit=correction.locator(`[data-due-phone-fix="${noNumber._id}"] [data-due-phone-edit]`);
    assert.equal(await correctionEdit.getAttribute('href'),`/bn/admin/students/${noNumber._id}?edit=1`,
      'the edit link contains only a student id, never a guardian number');
    await correctionEdit.click();
    await boss.page.waitForURL(url=>url.pathname.endsWith(`/students/${noNumber._id}`)&&url.searchParams.get('edit')==='1');
    assert.equal(await boss.page.locator('input[name="guardianPhone"]').count(),1,
      'the correction link opens the guarded student edit form');
    await boss.page.goto(`${list}?followUp=due`,{waitUntil:'domcontentloaded',timeout:180000});
    await worker.page.goto(`${list}?followUp=due`,{waitUntil:'domcontentloaded',timeout:180000});
    assert.equal(await worker.page.locator('[data-due-phone-correction] [data-due-phone-edit], [data-due-phone-correction] [data-due-phone-view]').count(),0,
      'Payments: write alone does not grant Students: read/write');
    assert.ok((await worker.page.locator('[data-due-phone-correction]').innerText()).includes(bn.dues.followUp.askStudentEditor));
    const viewer=await signIn(studentViewer);
    await viewer.page.goto(`${list}?followUp=due`,{waitUntil:'domcontentloaded',timeout:180000});
    const viewerCorrection=viewer.page.locator(`[data-due-phone-fix="${noNumber._id}"]`);
    assert.equal(await viewerCorrection.locator('[data-due-phone-view]').count(),1,
      'Students: read can open the record but cannot edit it');
    assert.equal(await viewerCorrection.locator('[data-due-phone-edit], [data-due-claim-take]').count(),0);
    await reader.page.goto(`${list}?followUp=due`,{waitUntil:'domcontentloaded',timeout:180000});
    assert.equal(await reader.page.locator('[data-due-phone-correction] [data-due-phone-edit], [data-due-phone-correction] [data-due-phone-view]').count(),0,
      'Payments: read alone does not expose a student profile link');
    const invalidNumber=await make('11','ভুল নম্বর');
    const correctedNumber=invalidNumber.guardianPhone;
    await CenterStudent.updateOne({_id:invalidNumber._id},{$set:{guardianPhone:'not-a-number'}});
    assert.equal(await takeDueCallClaim(String(invalidNumber._id),String(actor._id)),'not_due',
      'an unusable saved number cannot be claimed through a direct action');
    await boss.page.reload({waitUntil:'domcontentloaded',timeout:180000});
    assert.equal(await correction.locator('[data-due-phone-fix]').count(),2,
      'two unusable numbers remain separate student correction tasks');
    assert.ok((await correction.locator(`[data-due-phone-fix="${invalidNumber._id}"]`).innerText()).includes(bn.dues.followUp.invalidPhone));
    await CenterStudent.updateOne({_id:invalidNumber._id},{$set:{guardianPhone:correctedNumber}});
    await boss.page.reload({waitUntil:'domcontentloaded',timeout:180000});
    assert.equal(await correction.locator('[data-due-phone-fix]').count(),1,'a corrected number leaves the correction section');
    await boss.page.locator(`[data-due-followup-card="${invalidNumber._id}"]`).waitFor({timeout:90000});
    assert.equal(await CenterDueFollowUp.countDocuments({student:invalidNumber._id}),0,'editing a number records no contact');
    assert.equal(await CenterPayment.countDocuments({student:invalidNumber._id}),0,'editing a number changes no balance');
    await pay(invalidNumber);
    // Two students sharing a real guardian number must be ONE call card, with separate amounts.
    const sibling=await make('6','একই নম্বরের শিক্ষার্থী');
    await CenterStudent.updateOne({_id:sibling._id},{$set:{guardianPhone:held.guardianPhone}});
    const together=(await dueFollowUpBoard()).families.find(family=>family.members.some(member=>member.id===String(held._id)));
    assert.equal(together?.members.length,2);
    assert.equal(together?.dueCount,2);
    assert.equal(together?.total,together!.members.reduce((sum,member)=>sum+member.total,0));
    const historyBefore=(await CenterDueFollowUp.findOne({student:held._id}).lean())?.history.length;
    assert.equal(await saveDueFamilyContact({studentIds:[String(held._id),String(noNumber._id)],actorId:String(actor._id),
      outcome:'later',nextDay:dayAfter,note:'not the same phone'}),'invalid',
      'an invented cross-family selection cannot be saved');
    assert.equal((await CenterDueFollowUp.findOne({student:held._id}).lean())?.history.length,historyBefore,
      'a failed group write changes no contact history');
    await boss.page.goto(`${list}?followUp=due`,{waitUntil:'domcontentloaded',timeout:180000});
    const fullList=boss.page.locator('[data-dues-followup-worklist]');
    await fullList.waitFor({timeout:90000});
    assert.equal(await fullList.locator('.due-followup-list > li').count(),1,
      'the calling list includes the shared number but not the uncallable debtor');
    assert.equal(await fullList.locator('[data-due-phone-correction] [data-due-phone-fix]').count(),1,
      'the same worklist keeps the uncallable debtor visible for correction');
    const groupedList=fullList.locator('.due-followup-family');
    assert.equal(await groupedList.locator('[data-due-followup-person]').count(),2,
      'the complete calling worklist shows separate balances for both students');
    await claimCard(groupedList);
    assert.equal((await renewDueCallClaim(String(sibling._id),String(actor._id))).status,'ok',
      'the shared guardian lease also renews through a due sibling without a second claim');
    assert.equal(await groupedList.locator('[data-due-followup-call]').count(),1,
      'the full worklist offers just one call for the shared guardian number');
    await boss.page.setViewportSize({width:360,height:900});
    const fullMobile=await boss.page.evaluate(()=>({width:window.innerWidth,scroll:document.documentElement.scrollWidth,
      box:document.querySelector('[data-dues-followup-worklist]')!.getBoundingClientRect().toJSON()}));
    assert.ok(fullMobile.scroll<=fullMobile.width+1&&fullMobile.box.right<=fullMobile.width+1,
      'the complete shared-number worklist fits a 360px screen');
    await boss.page.goto(`${origin}/bn/admin`,{waitUntil:'domcontentloaded',timeout:180000});
    await openBoard(boss.page);
    const familyCard=boss.page.locator('.due-followup-family').filter({has:boss.page.locator(`[data-due-followup-person="${held._id}"]`)});
    await familyCard.waitFor({timeout:90000});
    await boss.page.setViewportSize({width:360,height:900});
    const groupedMobile=await boss.page.evaluate(()=>({width:window.innerWidth,scroll:document.documentElement.scrollWidth,
      card:document.querySelector('.due-followup-family')!.getBoundingClientRect().toJSON()}));
    assert.ok(groupedMobile.scroll<=groupedMobile.width+1&&groupedMobile.card.right<=groupedMobile.width+1,
      'a shared-number card fits a 360px Overview');
    assert.equal(await familyCard.locator('[data-due-followup-person]').count(),2,'one card holds both owed students');
    assert.equal(await familyCard.locator('[data-due-followup-call]').count(),1,'one manual call link for the shared phone');
    assert.equal(await familyCard.locator('[data-due-followup-wa]').count(),1,'one manual WhatsApp link with no message sent');
    assert.equal(await familyCard.locator('[data-due-followup-person] .due-followup-amount').count(),2,
      'each student keeps a separate balance');
    await reader.page.goto(`${origin}/bn/admin`,{waitUntil:'domcontentloaded',timeout:180000});
    assert.equal(await reader.page.locator('.due-followup-family [data-due-family-open]').count(),0,
      'payment-read staff cannot bulk-log a shared call');
    await familyCard.locator('[data-due-family-open]').click();
    const familyDialog=boss.page.locator('.due-family-dialog[open]');
    await familyDialog.waitFor({state:'visible'});
    const groupedDialog=await familyDialog.evaluate(dialog=>dialog.getBoundingClientRect().toJSON());
    assert.ok(groupedDialog.left>=0&&groupedDialog.right<=360+1,'shared outcome dialog fits a 360px screen');
    assert.equal(await familyDialog.locator('input[name="students"]:checked').count(),0,
      'a shared outcome never silently applies to everyone at this number');
    await familyDialog.locator('button[type="submit"]').click();
    await familyDialog.locator('[role="alert"]',{hasText:bn.dues.followUp.familyInvalid}).waitFor({timeout:90000});
    assert.equal((await CenterDueFollowUp.findOne({student:held._id}).lean())?.history.length,historyBefore);
    await familyDialog.locator(`input[value="${held._id}"]`).check();
    await familyDialog.locator('textarea[name="note"]').fill('only first student discussed');
    await familyDialog.locator('button[type="submit"]').click();
    await boss.page.locator('.admin-toast[role="status"]',{hasText:bn.dues.followUp.saved}).waitFor({timeout:90000});
    await familyCard.locator(`[data-due-followup-person="${sibling._id}"]`).waitFor({timeout:90000});
    assert.equal((await CenterDueFollowUp.findOne({student:held._id}).lean())?.history.length,(historyBefore||0)+1);
    assert.equal((await claimsForFamilies((await dueFollowUpBoard()).families)).size,0,'saved outcome releases the claimant lease');
    assert.equal(await CenterDueFollowUp.countDocuments({student:sibling._id}),0,
      'the unselected sibling is not given a contact outcome');
    assert.equal((await dueFollowUpBoard()).families.find(family=>family.members.some(member=>member.id===String(sibling._id)))?.dueCount,1,
      'unselected sibling remains in the queue, with the scheduled sibling shown for context');
    await boss.page.goto(`${list}?followUp=due`,{waitUntil:'domcontentloaded',timeout:180000});
    const groupAgain=boss.page.locator('[data-dues-followup-worklist] .due-followup-family')
      .filter({has:boss.page.locator(`[data-due-followup-person="${sibling._id}"]`)});
    await claimCard(groupAgain);
    await groupAgain.locator('[data-due-family-open]').click();
    const again=boss.page.locator('.due-family-dialog[open]');
    await again.locator(`input[value="${held._id}"]`).check();
    await again.locator(`input[value="${sibling._id}"]`).check();
    await again.locator('textarea[name="note"]').fill('both students discussed');
    await again.locator('button[type="submit"]').click();
    await groupAgain.waitFor({state:'detached',timeout:90000});
    assert.equal((await CenterDueFollowUp.findOne({student:held._id}).lean())?.history.length,(historyBefore||0)+2);
    assert.equal((await CenterDueFollowUp.findOne({student:sibling._id}).lean())?.history.length,1,
      'both explicitly checked students received this outcome');
    assert.equal(await CenterPayment.countDocuments({student:{$in:[held._id,sibling._id]}}),0,
      'a group contact never writes a payment');
    await pay(sibling);
    assert.equal(await saveDueFamilyContact({studentIds:[String(held._id),String(sibling._id)],actorId:String(actor._id),
      outcome:'later',nextDay:dayAfter,note:'one is now paid'}),'not_due',
      'a newly paid sibling prevents the entire group write');
    assert.equal((await CenterDueFollowUp.findOne({student:held._id}).lean())?.history.length,(historyBefore||0)+2,
      'a failed group write never partially logs the still-owing sibling');
    assert.equal((await dueFollowUpBoard()).rows.length,1,'only the unrelated no-number student remains due');
    for(const code of ['7','8','9','10'])await make(code,`আরও শিক্ষার্থী ${code}`);
    // Instrument only the 30-second queue timer in fresh documents. Countdown timers
    // (one second, only on held cards) are deliberately not included.
    await boss.context.addInitScript({content:`(() => {
      const set = window.setInterval.bind(window), clear = window.clearInterval.bind(window);
      const active = new Set();
      window.setInterval = (handler, delay, ...args) => {
        const id = set(handler, delay, ...args);
        if (delay === 30000) active.add(id);
        return id;
      };
      window.clearInterval = id => { active.delete(id); clear(id); };
      Object.defineProperty(window, '__dueQueueTimerCount', {get: () => active.size});
    })();`});
    await boss.page.goto(`${origin}/bn/admin`,{waitUntil:'domcontentloaded',timeout:180000});
    await openBoard(boss.page);
    assert.equal(await boss.page.locator('[data-due-followup-board] .due-followup-list > li').count(),4,
      'Overview intentionally previews only four calling cards');
    await boss.page.goto(`${list}?followUp=due`,{waitUntil:'domcontentloaded',timeout:180000});
    assert.equal(await boss.page.locator('[data-dues-followup-worklist] .due-followup-list > li').count(),4,
      'the view-all worklist shows all callable cards, not just the Overview preview');
    assert.equal(await boss.page.locator('[data-dues-followup-worklist] [data-due-followup-person]').count(),4);
    assert.equal(await boss.page.locator('[data-dues-followup-worklist] [data-due-phone-fix]').count(),1,
      'the fifth debtor stays in the phone-correction section rather than disappearing');
    await boss.page.waitForFunction(()=>document.readyState==='complete'&&
      typeof (window as Window&{__dueQueueTimerCount?:number}).__dueQueueTimerCount==='number');
    await boss.page.waitForTimeout(500);
    assert.equal(await boss.page.evaluate(()=>(window as Window&{__dueQueueTimerCount?:number}).__dueQueueTimerCount),1,
      'the full worklist keeps exactly one live 30-second refresh timer');
    const correctionClass=await CenterClassGroup.create({name:{bn:'সংশোধন ক্লাস',en:'Correction class'},academicYear:start.year,active:true});
    await CenterStudent.updateOne({_id:noNumber._id},{$set:{classGroup:correctionClass._id}});
    await boss.page.goto(`${list}?followUp=due&class=${correctionClass._id}`,{waitUntil:'domcontentloaded',timeout:180000});
    assert.equal(await boss.page.locator('[data-dues-followup-worklist] [data-due-phone-fix]').count(),1,
      'a class with only an uncallable debtor still shows its correction task');
    assert.equal(await boss.page.locator('[data-dues-followup-worklist] .due-followup-list, [data-dues-followup-worklist] [data-due-claim-take]').count(),0,
      'an uncallable-only class has neither empty calling cards nor claim actions');
    // Contact notes are personal; unlike cashbook receipts, they leave with a purged student.
    await CenterStudent.updateOne({_id:owing._id},{$set:{status:'removed',removal:{removedAt:new Date(Date.now()-86400000),
      removedBy:actor._id,reason:'test purge',leaveDate:`${start.year}-${String(start.month).padStart(2,'0')}`,
      purgeAt:new Date(Date.now()-1000)}}});
    const purged=await purgeRemovedStudents();
    assert.equal(purged.failed,0);
    assert.equal(await CenterDueFollowUp.countDocuments({student:owing._id}),0);
    assert.ok(await CenterPayment.countDocuments({student:owing._id})>0,'receipts still exist after contact-note purge');
    console.log('Due follow-ups: real browser includes uncontacted dues, permits explicit shared-number outcomes without duplicate calls or receipts, preserves unselected siblings, enforces role boundaries, and purges private notes while retaining receipts.');
    await Promise.all([boss.context.close(),reader.context.close(),worker.context.close(),outsider.context.close()]);
  }finally{await browser.close();await mongoose.disconnect();await mongo?.stop()}
}
run().catch(error=>{console.error(error);process.exitCode=1});
