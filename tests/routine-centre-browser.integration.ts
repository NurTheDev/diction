/**
 * The whole centre's routine in a real browser: choose the teachers of two classes, press one button, swap
 * two periods, save, and find the same week on the routine page, on paper and in the plan next time.
 *
 * Needs a running test-mode app: TEST_ORIGIN and TEST_MONGO_URI (docs/STALE-TESTS.md).
 */
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import {chromium} from 'playwright';
import {User} from '../src/models/User';
import {CenterClassGroup} from '../src/models/CenterRecords';
import {MasterRoutine} from '../src/models/Routine';
import {dhakaCalendar} from '../src/lib/center/month-status';

const origin=process.env.TEST_ORIGIN,uri=process.env.TEST_MONGO_URI,shots=process.env.SHOT_DIR;
if(!origin||!uri||!/127\.0\.0\.1|localhost/.test(uri))throw Error('Set TEST_ORIGIN and a local TEST_MONGO_URI');
const tag=randomBytes(3).toString('hex'),password='Routine-Centre-2026!';

async function main(){
  await mongoose.connect(uri!,{dbName:process.env.TEST_MONGO_DB||'dictioncoaching_test'});
  const browser=await chromium.launch(),hash=await bcrypt.hash(password,12),{year}=dhakaCalendar(new Date());
  const admin=await User.create({name:`admin ${tag}`,email:`rc-${tag}@example.test`,passwordHash:hash,role:'superadmin',active:true});
  const teachers=await User.create(Array.from({length:9},(_,index)=>({name:`Sir ${index+1} ${tag}`,email:`rc${index}-${tag}@example.test`,passwordHash:hash,role:'teacher',active:true})));
  const group=(bn:string,en:string)=>CenterClassGroup.create({name:{bn,en},level:en,academicYear:year,active:true,shift:'সকাল',shifts:['morning','day']}); // i18n-scan-allow
  const [six,ten]=[await group('ষষ্ঠ শ্রেণি','Class 6'),await group('দশম শ্রেণি','Class 10')]; // i18n-scan-allow
  const ids=[String(six._id),String(ten._id)];
  try{
    const login=async(viewport:{width:number;height:number})=>{
      const context=await browser.newContext({viewport});
      const {csrfToken}=await (await context.request.get(`${origin}/api/auth/csrf`)).json() as {csrfToken:string};
      await context.request.post(`${origin}/api/auth/callback/credentials`,{form:{csrfToken,identifier:admin.email!,password,callbackUrl:`${origin}/en`}});
      const page=await context.newPage();page.setDefaultTimeout(15000);return page;
    };
    const page=await login({width:1280,height:860});
    const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
    const shot=async(name:string,on=page)=>{if(shots)await on.screenshot({path:`${shots}/${name}.png`,fullPage:true})};
    const wide=(on=page)=>on.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
    await page.goto(`${origin}/en/admin/routine/auto?class=${ids[0]}`,{waitUntil:'networkidle'});
    const ticked=await page.locator('[data-centre-class][data-on]').evaluateAll(rows=>rows.map(row=>row.getAttribute('data-centre-class')!));
    for(const id of ticked)if(!ids.includes(id))await page.locator(`[data-centre-class="${id}"] .rcm-tick input`).uncheck();
    // The first box of a row fills the other shifts of that subject.
    let next=0;
    for(const id of ids){
      const card=page.locator(`[data-centre-class="${id}"]`),box=card.locator('details').first();
      if(await box.getAttribute('open')===null)await box.locator('summary').first().click();
      assert.ok(Number(await card.locator('summary em').first().getAttribute('data-left'))>0,'it says how many subjects have no teacher');
      const rows=card.locator('[data-centre-subject]'),count=await rows.count();assert.ok(count>=6);
      for(let at=0;at<count;at++){
        const empty=rows.nth(at).locator('select[data-empty]');
        if(await empty.count())await empty.first().selectOption(String(teachers[next++%teachers.length]._id));
        assert.equal(await rows.nth(at).locator('select[data-empty]').count(),0,'one choice fills every shift');
      }
      assert.equal(await card.locator('summary em[data-ready]').count(),1);
    }
    assert.ok(await wide()<=0);await shot('centre-plan');
    await page.locator('[data-centre-make]').click();
    const week=page.locator('[data-centre-week]');await week.waitFor();
    assert.ok(Number(await week.getAttribute('data-centre-week'))>=30);
    assert.deepEqual(await page.locator('[data-centre-made]').evaluateAll(rows=>rows.map(row=>row.getAttribute('data-centre-made'))),ids,'only the ticked classes');
    // Whoever is still missing gets somebody who is free.
    for(let turn=0;turn<20&&await page.locator('[data-centre-without]').count();turn++){
      const pick=page.locator('[data-centre-without] [data-centre-free]').first();
      const value=await pick.locator('option').nth(1).getAttribute('value');assert.ok(value,'somebody is free');await pick.selectOption(value!);
    }
    await page.locator('[data-centre-good]').waitFor();
    // Two taps change places.
    const table=page.locator(`[data-centre-made="${ids[0]}"] [data-centre-track]`).first(),cells=table.locator('tr:not([data-joint]) [data-centre-cell]:not([data-centre-cell="free"])');
    const words=await cells.locator('strong').allInnerTexts(),other=words.findIndex(word=>word!==words[0]);
    await cells.first().click();await page.locator('[data-centre-picked]').waitFor();await cells.nth(other).click();
    assert.equal(await cells.first().locator('strong').innerText(),words[other]);assert.equal(await cells.nth(other).locator('strong').innerText(),words[0]);
    if(!await page.locator('[data-centre-twice]').count())await shot('centre-week');
    else{await cells.first().click();await cells.nth(other).click();await shot('centre-week')}
    assert.ok(await wide()<=0);
    const shown=await table.locator('tbody tr').evaluateAll(rows=>rows.map(row=>[...row.querySelectorAll('strong')].map(node=>node.textContent)));
    await page.locator('[data-centre-save]').click();await page.locator('[data-centre-done]').waitFor({timeout:60000});
    // Saved: the same subjects, the exam day marked, nobody in two places (that is the database test's work).
    const stored=await MasterRoutine.find({classGroup:six._id,shift:'সকাল'}).lean<{weekday:number;dayType?:string;periods:{subject:{en?:string;bn:string};start:string;deletedAt?:Date|null}[]}[]>(); // i18n-scan-allow
    const day=(at:number)=>(stored.find(row=>row.weekday===at)?.periods||[]).filter(period=>!period.deletedAt).sort((a,b)=>a.start.localeCompare(b.start)).map(period=>period.subject.en||period.subject.bn);
    assert.deepEqual([6,0,1,2,3,4,5].map(day),shown,'what was on screen is what was saved');
    assert.equal(stored.filter(row=>row.dayType==='exam').length,1);
    assert.deepEqual(errors,[]);

    // The paper, and the plan is remembered.
    await page.goto(`${origin}/bn/admin/routine/print`,{waitUntil:'networkidle'});
    const sheets=await page.locator('[data-routine-sheet]').count();assert.ok(sheets>=4);
    assert.ok(await wide()<=0);await shot('centre-print');
    await page.emulateMedia({media:'print'});
    assert.ok(await page.locator('[data-routine-sheet] strong').first().evaluate(node=>getComputedStyle(node).visibility==='visible'),'the paper is not empty');
    if(shots){const {writeFile}=await import('node:fs/promises');await writeFile(`${shots}/centre-print.pdf`,await page.pdf({format:'A4',margin:{top:'10mm',bottom:'10mm',left:'10mm',right:'10mm'}}))}
    const phone=await login({width:390,height:844});
    await phone.goto(`${origin}/bn/admin/routine/auto?class=${ids[1]}`,{waitUntil:'networkidle'});
    assert.equal(await phone.locator(`[data-centre-class="${ids[1]}"] summary em[data-ready]`).count(),1,'the teachers were kept');
    assert.ok(await wide(phone)<=0);await shot('centre-phone',phone);
    await phone.locator(`[data-centre-class="${ids[1]}"] [data-centre-only]`).click();await phone.locator('[data-centre-week]').waitFor();
    assert.ok(await wide(phone)<=0);await shot('centre-phone-week',phone);
    await phone.goto(`${origin}/bn/admin/routine/master?class=${ids[0]}`,{waitUntil:'networkidle'});
    assert.equal(await phone.locator('[data-master-to-auto]').count(),1);assert.ok(await wide(phone)<=0);await shot('centre-master-phone',phone);
    if(shots){await phone.goto(`${origin}/bn/admin/portal-notices`,{waitUntil:'networkidle'});await shot('notices-phone',phone);
      await page.emulateMedia({media:'screen'});await page.goto(`${origin}/bn/admin/portal-notices`,{waitUntil:'networkidle'});await shot('notices');
      await page.goto(`${origin}/bn/admin/routine/master?class=${ids[0]}`,{waitUntil:'networkidle'});await shot('centre-master')}
    // The public front page reads the same routine: a class, its shifts, its hours, and no teacher.
    const seven=await group('সপ্তম শ্রেণি','Class 7');ids.push(String(seven._id)); // i18n-scan-allow
    await MasterRoutine.create({classGroup:seven._id,shift:'সকাল',weekday:1,periods:[{start:'07:00',end:'07:50',subject:{bn:'গণিত',en:'Mathematics'}},{start:'07:50',end:'08:40',subject:{bn:'বাংলা',en:'Bangla'}}]}); // i18n-scan-allow
    for(const [on,language,name] of [[phone,'bn','home-times-phone'],[page,'en','home-times']] as const){
      await on.goto(`${origin}/${language}`,{waitUntil:'networkidle'});
      const board=on.locator('[data-home-times]'),row=board.locator('tbody tr',{hasText:language==='bn'?'সপ্তম শ্রেণি':'Class 7'}); // i18n-scan-allow
      assert.match(await row.locator('strong').first().getAttribute('aria-label')||'',language==='bn'?/৭:০০ থেকে ৮:৪০/:/7:00 to 8:40/); // i18n-scan-allow
      assert.doesNotMatch(await board.innerText(),new RegExp(tag),'no teacher is named on a public page');
      assert.ok(await board.locator('.times-board').evaluate(node=>node.scrollWidth<=node.clientWidth),'the board fits');
      assert.ok(await wide(on)<=0);
      if(shots){await board.scrollIntoViewIfNeeded();await board.screenshot({path:`${shots}/${name}.png`})}
    }
    console.log('routine-centre-browser: ok');
  }finally{
    await Promise.all([MasterRoutine.deleteMany({classGroup:{$in:ids}}),CenterClassGroup.deleteMany({_id:{$in:ids}}),User.deleteMany({_id:{$in:[admin._id,...teachers.map(row=>row._id)]}})]);
    await browser.close();await mongoose.disconnect();
  }
}
main().catch(error=>{console.error(error);process.exit(1)});
