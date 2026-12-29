/**
 * The box every add and edit form opens in (src/components/admin/form-box.tsx):
 *  1. `?new=1` opens it over the list, and the list stays there with its search;
 *  2. ×, Escape and a click outside all close it, but typed text is asked about first;
 *  3. a save closes it, says so in the corner, and the new row is in the list;
 *  4. a new student's box stays open, because the one-time password is read there;
 *  5. on a phone the box is the whole screen and nothing scrolls sideways.
 *
 * Needs a running test-mode app: TEST_ORIGIN and TEST_MONGO_URI (docs/STALE-TESTS.md).
 */
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import {chromium,type Route} from 'playwright';
import {User} from '../src/models/User';
import {FAQContent} from '../src/models/PublicContent';
import {CenterClassGroup,CenterStudent} from '../src/models/CenterRecords';
import {dhakaCalendar} from '../src/lib/center/month-status';

const origin=process.env.TEST_ORIGIN,uri=process.env.TEST_MONGO_URI;
if(!origin||!uri||!/127\.0\.0\.1|localhost/.test(uri))throw Error('Set TEST_ORIGIN and a local TEST_MONGO_URI');
const tag=randomBytes(4).toString('hex'),password='Form-Box-Only-2026!';

async function main(){
  await mongoose.connect(uri!,{dbName:process.env.TEST_MONGO_DB||'dictioncoaching_test'});
  const browser=await chromium.launch();
  const admin=await User.create({name:'Box admin',email:`box-${tag}@example.test`,passwordHash:await bcrypt.hash(password,12),role:'superadmin',active:true});
  const group=await CenterClassGroup.create({name:{bn:`বক্স ${tag}`,en:`Box ${tag}`},academicYear:dhakaCalendar(new Date()).year,monthlyFee:900,active:true});
  try{
    const context=await browser.newContext({viewport:{width:1280,height:860}});
    const {csrfToken}=await (await context.request.get(`${origin}/api/auth/csrf`)).json() as {csrfToken:string};
    await context.request.post(`${origin}/api/auth/callback/credentials`,{form:{csrfToken,identifier:admin.email!,password,callbackUrl:`${origin}/en`}});
    const page=await context.newPage();page.setDefaultTimeout(30000);
    const box=page.locator('dialog[data-form-box][open]'),ask=page.locator('.admin-unsaved-dialog[open]');
    const url=()=>new URL(page.url());

    for(const path of ['leads','teacher-cvs']){
      await page.goto(`${origin}/en/admin/${path}?new=1`,{waitUntil:'networkidle'});await box.waitFor();
      await box.locator('[data-form-box-close]').click();await box.waitFor({state:'detached'});
      await page.waitForURL(to=>!to.search.includes('new=1'));
    }

    await page.goto(`${origin}/en/admin/site-content?kind=faq`,{waitUntil:'networkidle'});
    await page.locator('.admin-heading a[href*="new=1"]').click();
    await box.waitFor();
    assert.equal(url().searchParams.get('kind'),'faq','the list keeps its search under the box');
    assert.equal(await page.locator('.admin-filter').count(),1,'the list is still there');
    await page.keyboard.press('Escape');await box.waitFor({state:'detached'});
    await page.waitForURL(to=>!to.search.includes('new=1'));
    assert.equal(url().search,'?kind=faq','an empty form closes without a question');

    // A slow server must not hold the box: it goes at once, and the same link opens it again afterwards.
    await page.locator('.admin-heading a[href*="new=1"]').click();await box.waitFor();
    let held=0;
    const slow=async(route:Route)=>{
      const request=route.request();
      if(request.headers().rsc&&!request.url().includes('new=1')){held++;await new Promise(done=>setTimeout(done,4000))}
      await route.continue().catch(()=>{});
    };
    await page.route('**/admin/site-content*',slow);
    await box.locator('[name="titleBn"]').fill('বাদ');
    await box.locator('[data-form-box-close]').click();await ask.waitFor();
    await ask.locator('button').last().click();await box.waitFor({state:'detached',timeout:1000});
    assert.equal(await page.evaluate(()=>window.dispatchEvent(new CustomEvent('admin:request-navigation',{cancelable:true,detail:{proceed(){}}}))),true,'a closed box is not asked about again');
    assert.equal(url().searchParams.get('new'),'1','the list was still on its way when the box closed');
    await page.waitForURL(to=>!to.search.includes('new=1'));
    assert.equal(held>0,true,'the list really was slow');
    assert.equal(await box.count(),0,'the box stays closed when the list arrives');
    await page.unroute('**/admin/site-content*',slow);

    await page.locator('.admin-heading a[href*="new=1"]').click();await box.waitFor();
    await box.locator('[name="titleBn"]').fill(`প্রশ্ন ${tag}`);
    for(const close of [()=>page.keyboard.press('Escape'),()=>box.locator('[data-form-box-close]').click(),()=>page.mouse.click(5,5)]){
      await close();await ask.waitFor();
      await ask.locator('button').first().click();await ask.waitFor({state:'hidden'});
      assert.equal(await box.locator('[name="titleBn"]').inputValue(),`প্রশ্ন ${tag}`,'staying keeps what was typed');
    }
    await box.locator('[name="titleEn"]').fill(`Question ${tag}`);
    await box.locator('[name="descriptionBn"]').fill('উত্তর এক');await box.locator('[name="descriptionEn"]').fill('Answer one');
    await box.locator('.form-box-foot button').click();
    await box.waitFor({state:'detached'});
    await page.locator('.admin-toast[role="status"]:visible').waitFor();
    await page.locator('table',{hasText:`Question ${tag}`}).waitFor();
    assert.equal(await FAQContent.countDocuments({'question.en':`Question ${tag}`}),1,'saved once');

    await page.goto(`${origin}/en/admin/students`,{waitUntil:'networkidle'});
    await page.locator('.center-student-actions a[href$="/admin/students?new=1"]').click();await box.waitFor();
    assert.equal(await box.locator('[data-more-details][open]').count(),0,'the rarely used boxes start folded');
    await box.locator('[name="nameBn"]').fill(`শিক্ষার্থী ${tag}`);
    await box.locator('[data-enroll-class-select]').selectOption(String(group._id));
    // In November and December the form asks which class the student is in next year.
    if(await box.locator('[name=newYearStays]').count())await box.locator('[name=newYearStays]').first().check();
    assert.equal(await box.locator('[data-enroll-fee]').inputValue(),'900');
    await box.locator('[name="guardianPhone"]').fill('01711000999');
    await box.locator('.csf-submit-row button').click();
    await box.locator('.csf-next').waitFor();
    assert.equal(await box.count(),1,'the box waits while the login is read');
    await box.locator('[data-form-box-close]').click();await box.waitFor({state:'detached'});
    await page.locator('.student-table',{hasText:tag}).waitFor();

    await page.setViewportSize({width:360,height:740});
    await page.goto(`${origin}/en/admin/leads?new=1`,{waitUntil:'networkidle'});await box.waitFor();
    const frame=await box.evaluate(node=>({width:node.getBoundingClientRect().width,over:node.querySelector('.form-box-body')!.scrollWidth-node.querySelector('.form-box-body')!.clientWidth}));
    assert.deepEqual(frame,{width:360,over:0});
    console.log('Form box: opens over the list, asks about typed text on ×, Escape and outside click, closes after a save with a corner message, waits for a new student login, and fills a phone.');
  }finally{
    await FAQContent.deleteMany({'question.en':`Question ${tag}`});
    await CenterStudent.collection.deleteMany({classGroup:group._id});await CenterClassGroup.collection.deleteOne({_id:group._id});
    await User.deleteOne({_id:admin._id});
    await browser.close();await mongoose.disconnect();
  }
}
main().catch(error=>{console.error(error);process.exit(1)});
