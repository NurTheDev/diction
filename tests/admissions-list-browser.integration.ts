/* The web-admission inbox at the phone widths in the supplied screenshot. The server and
   disposable MongoDB are supplied by test-mode; nothing touches a production admission. */
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import {chromium} from 'playwright';
import {preflight,testDbName} from './helpers/env-preflight';
import {Admission} from '../src/models/Intake';
import {User} from '../src/models/User';

async function run(){
  const origin=process.env.TEST_ORIGIN||'http://localhost:3000';
  await preflight({mongo:true,browser:true,origin,test:'admissions list browser — run against disposable test-mode'});
  if(!process.env.TEST_MONGO_URI||!process.env.TEST_ORIGIN)throw Error('This suite requires the disposable test-mode server and its TEST_ORIGIN / TEST_MONGO_URI');
  await mongoose.connect(process.env.TEST_MONGO_URI,{dbName:testDbName()});
  const prefix=`test-admission-${randomUUID()}`;
  const first=`${prefix}-1`,second=`${prefix}-2`;
  const email=`admissions-${randomUUID()}@example.test`,password=randomBytes(20).toString('base64url');
  await mongoose.connection.collection('ratelimits').deleteMany({}).catch(()=>{});
  await User.create({name:'Disposable admissions admin',email,passwordHash:await bcrypt.hash(password,12),role:'admin',active:true});
  await Admission.create([
    {reference:first,studentName:'তাসনিম আক্তার',dob:'2010-04-12',gender:'female',guardianName:'রফিক আহমেদ',phone:'01912512345',grade:'10',status:'pending',consent:true},
    {reference:second,studentName:'Nur Islam',dob:'2011-05-13',gender:'male',guardianName:'MD. Shahadad',phone:'01912512346',grade:'9',status:'contacted',consent:true},
  ]);
  const browser=await chromium.launch();
  try{
    const context=await browser.newContext({viewport:{width:360,height:780}});
    const csrf=await (await context.request.get(`${origin}/api/auth/csrf`)).json();
    await context.request.post(`${origin}/api/auth/callback/credentials`,{
      headers:{origin,'content-type':'application/x-www-form-urlencoded'},
      form:{csrfToken:csrf.csrfToken,identifier:email,password,callbackUrl:`${origin}/bn/admin`},
    });
    const session=await (await context.request.get(`${origin}/api/auth/session`)).json();
    assert.ok(session?.user,'disposable admin signs in');
    const page=await context.newPage();
    const errors:string[]=[];
    page.on('pageerror',error=>errors.push(error.message));
    page.setDefaultTimeout(60000);
    for(const width of [360,530,768,1440]){
      await page.setViewportSize({width,height:900});
      await page.goto(`${origin}/bn/admin/admissions?q=${encodeURIComponent(prefix)}`,{waitUntil:'domcontentloaded',timeout:180000});
      // The unique prefix finds only these two synthetic applications.
      const rows=page.locator('[data-admission-row]');
      await rows.first().waitFor();
      assert.equal(await rows.count(),2,`search finds both synthetic applications at ${width}px`);
      const layout=await page.evaluate(()=>({client:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));
      assert.ok(layout.scroll<=layout.client+1,`no document horizontal scroll at ${width}px: ${JSON.stringify(layout)}`);
      const firstRow=rows.filter({hasText:'তাসনিম আক্তার'});
      const person=await firstRow.locator('.admissions-person strong').boundingBox();
      const guardian=await firstRow.locator('.admissions-guardian strong').boundingBox();
      const card=await firstRow.boundingBox();
      assert.ok(person&&guardian&&card,'names and row paint in a real browser');
      if(width<=760){
        assert.ok(person.x-card.x<40&&guardian.x-card.x<40,`at ${width}px both names align to the leading edge instead of the far right`);
        assert.ok(card.height<320,`at ${width}px the application is a compact card (${card.height}px)`);
        const labels=await firstRow.locator('.admissions-mobile-label').evaluateAll(nodes=>nodes.map(node=>({text:node.textContent,display:getComputedStyle(node).display,rect:node.getBoundingClientRect().toJSON(),parent:(node.parentElement as HTMLElement).className})));
        assert.equal(await firstRow.locator('.admissions-mobile-label:visible').count(),3,`guardian, class and date labels stay visible at ${width}px: ${JSON.stringify(labels)}`);
        assert.equal(await firstRow.locator('.admissions-status .admin-badge:visible').count(),1,'application status is never hidden by the shared table rule');
        const buttons=await firstRow.locator('.admissions-action-buttons > button').evaluateAll(nodes=>nodes.map(node=>node.getBoundingClientRect().height));
        assert.ok(buttons.length===2&&buttons.every(height=>height>=44),`detail and delete have thumb-size targets at ${width}px`);
      }else{
        assert.equal(await firstRow.locator('.admissions-mobile-label:visible').count(),0,'desktop uses the table headings, not duplicate mobile labels');
      }
      await firstRow.locator('.admissions-action-buttons > button.admin-mini-button').click();
      await firstRow.locator('dialog.overview-drawer[open]').waitFor();
      assert.ok((await firstRow.locator('dialog.overview-drawer').innerText()).includes('তাসনিম আক্তার'),'details remain available');
      await firstRow.locator('dialog.overview-drawer header button').click();
    }
    await page.goto(`${origin}/bn/admin/admissions?q=${encodeURIComponent(first)}&status=pending`,{waitUntil:'domcontentloaded',timeout:180000});
    assert.equal(await page.locator('[data-admission-row]').count(),1,'search and status still compose');
    const exportLink=page.locator('.admissions-export a');
    assert.ok((await exportLink.getAttribute('href'))?.includes('status=pending'),'CSV download retains the active filter');
    assert.deepEqual(errors,[],'no client render errors');
    await context.close();
    console.log('Admissions list: compact left-aligned 360/530px cards, tablet/desktop table, detail drawer, thumb targets, filters and CSV link passed.');
  }finally{
    await browser.close();
    await Admission.deleteMany({reference:{$in:[first,second]}});
    await User.deleteOne({email});
    await mongoose.disconnect();
  }
}
run().catch(error=>{console.error(error);process.exitCode=1});
