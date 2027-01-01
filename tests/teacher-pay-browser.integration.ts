/** Guest teachers in the real app: the office sets up, a teacher scans the wall, the office pays, the teacher signs. */
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import mongoose from 'mongoose';
import {chromium,type Page} from 'playwright';
import {hash} from 'bcryptjs';
import {dhakaDay} from '../src/lib/admin/today';
import {SAVED_SHIFT_WORDS} from '../src/lib/classes/class-shared';
import {weekdayOf} from '../src/lib/routine/time';
import {CenterClassGroup} from '../src/models/CenterRecords';
import {MasterRoutine} from '../src/models/Routine';
import {TeacherClass,TeacherPaySettings} from '../src/models/TeacherPay';
import {User} from '../src/models/User';

const origin=process.env.TEST_ORIGIN!,shots='verify-output/teacher-pay',centre={latitude:23.7806,longitude:90.407,accuracy:10};
const clock=(shift:number)=>new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Dhaka',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(Date.now()+shift*60000));
async function login(page:Page,email:string):Promise<void>{
  await page.goto(`${origin}/en/login`,{waitUntil:'networkidle'});
  await page.locator('[name=identifier]').fill(email);await page.locator('[name=password]').fill('DemoOnly-2026!');await page.locator('.lgn-btn').click();
  await page.waitForURL(url=>!url.pathname.endsWith('/login'));
}
const fits=async(page:Page,name:string)=>{
  const wide=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
  await page.screenshot({path:`${shots}/${name}.png`,fullPage:true});
  assert.ok(wide<=1,`${name} is ${wide}px wider than the screen`);
};
async function main():Promise<void>{
  mkdirSync(shots,{recursive:true});
  await mongoose.connect(process.env.TEST_MONGO_URI!,{dbName:process.env.TEST_MONGO_DB});
  const day=dhakaDay(),now=clock(0);
  // The class must lie inside one day of the clock: near midnight there is no such class.
  if(now<'00:10'||now>'23:00'){console.log('Skipped: too near midnight in Dhaka for a class of today.');await mongoose.disconnect();return}
  const teacher=await User.create({name:'Guest Browser',email:'guest-browser@example.test',passwordHash:await hash('DemoOnly-2026!',10),role:'teacher',active:true});
  const shift=SAVED_SHIFT_WORDS[1],group=await CenterClassGroup.create({name:{bn:'অতিথি শ্রেণি',en:'Guest class'},level:'8',academicYear:Number(day.slice(0,4)),shifts:['day'],shift,active:true});
  await MasterRoutine.create({classGroup:String(group._id),shift,weekday:weekdayOf(day),periods:[{start:clock(-5),end:clock(45),subject:{bn:'গণিত',en:'Mathematics'},teacher:String(teacher._id)}]});
  const browser=await chromium.launch();
  try{
    /* ── the office, once ── */
    const desk=await browser.newContext({viewport:{width:1440,height:900},geolocation:centre,permissions:['geolocation'],acceptDownloads:false}),office=await desk.newPage();office.setDefaultTimeout(15000);
    const errors:string[]=[];office.on('pageerror',error=>errors.push(error.message));
    await login(office,'demo-admin@example.test');
    await office.goto(`${origin}/en/admin/teacher-pay?tab=settings`,{waitUntil:'networkidle'});
    await office.locator('[data-new-code]').click();await office.locator('[data-qr-link]').waitFor();
    await office.locator('[data-add-device]').click();await office.locator('[data-devices] li').waitFor();
    await office.locator('[data-place-here]').click();await office.locator('[data-place]').waitFor();
    assert.deepEqual((await TeacherPaySettings.findOne().lean<{place:{lat:number}}>())!.place.lat,centre.latitude);
    await fits(office,'settings');
    await office.goto(`${origin}/en/admin/teacher-pay?tab=accounts`,{waitUntil:'networkidle'});
    const rate=office.locator('[data-rate-form]');
    await rate.locator('[name=teacher]').selectOption({label:'Guest Browser'});await rate.locator('[name=perClass]').fill('300');await rate.locator('button[type=submit]').click();
    await office.locator(`[data-account="${teacher._id}"]`).waitFor();
    await office.goto(`${origin}/en/admin/teacher-pay/qr`,{waitUntil:'networkidle'});
    const code=(await office.locator('[data-wall-qr]').getAttribute('data-wall-qr'))!;
    await fits(office,'wall-qr');

    /* ── the teacher scans: first away from the centre, then in it ── */
    const phone=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,geolocation:{...centre,latitude:23.9},permissions:['geolocation']}),hand=await phone.newPage();hand.setDefaultTimeout(15000);
    hand.on('pageerror',error=>errors.push(error.message));
    await hand.goto(`${origin}/en/teacher/class-time/${code}`);await hand.waitForURL(/\/login/);
    await hand.locator('[name=identifier]').fill('guest-browser@example.test');await hand.locator('[name=password]').fill('DemoOnly-2026!');await hand.locator('.lgn-btn').click();
    await hand.waitForURL(new RegExp(`/teacher/class-time/${code}`));
    await hand.locator('[data-class-tap=start]').click();await hand.locator('[data-tap-answer=check]').waitFor();
    await hand.locator('[data-flag=place]').waitFor();
    await phone.setGeolocation(centre);
    await hand.locator('[data-class-tap=start]').click();await hand.locator('[data-tap-answer=ok]').waitFor();
    await hand.locator('[data-flag=place]').waitFor({state:'detached'});
    await fits(hand,'teacher-phone');
    assert.equal(await hand.locator('[data-class-tap=end]').count(),0,'a second tap in the first minutes cannot end the class');
    await TeacherClass.updateOne({teacher:teacher._id},{$set:{startedAt:new Date(Date.now()-360000)}});
    await hand.reload({waitUntil:'networkidle'});
    await hand.locator('[data-class-tap=end]').click();await hand.locator('[data-tap-answer=ok]').waitFor();
    await hand.goto(`${origin}/en/teacher/class-time/0123456789ab`,{waitUntil:'networkidle'});
    assert.equal(await hand.locator('[data-class-tap]').count(),0,'a wrong code has no button');

    /* ── the office sees a short class, decides, pays; the teacher signs on the phone ── */
    await office.goto(`${origin}/en/admin/teacher-pay`,{waitUntil:'networkidle'});
    const line=office.locator(`[data-class-line^="${teacher._id}"]`);
    await line.locator('[data-flag=short]').waitFor();await fits(office,'today');
    await line.locator('[data-decide=half]').click();await line.locator('[data-pay="150"]').waitFor();
    await line.locator('[data-edit-class]').click();await line.locator('[name=pay]').fill('২০০');await line.locator('form').filter({has:office.locator('[name=note]')}).locator('button[type=submit]').click();
    await line.locator('[data-pay="200"]').waitFor();
    const account=`${origin}/en/admin/teacher-pay?tab=accounts&from=${day}&to=${day}&teacher=${teacher._id}`;
    await office.goto(account,{waitUntil:'networkidle'});assert.equal(await office.locator('[data-sum-amount]').getAttribute('data-sum-amount'),'200');
    await fits(office,'account');
    await office.locator('[data-pay-form] button[type=submit]').click();await office.locator('[data-done=paidNow]').waitFor();
    await office.locator('[data-payment][data-unsigned]').waitFor();
    await hand.goto(`${origin}/en/teacher/class-time`,{waitUntil:'networkidle'});
    const pad=hand.locator('[data-sign-pad]');await pad.scrollIntoViewIfNeeded();
    const box=(await pad.boundingBox())!;
    await hand.mouse.move(box.x+30,box.y+40);await hand.mouse.down();await hand.mouse.move(box.x+120,box.y+70,{steps:6});await hand.mouse.move(box.x+220,box.y+30,{steps:6});await hand.mouse.up();
    await fits(hand,'teacher-sign');
    await hand.locator('[data-sign-save]').click();await hand.locator('[data-sign-pad]').waitFor({state:'detached'});
    await office.goto(account,{waitUntil:'networkidle'});assert.equal(await office.locator('.tp-signed img').count(),1,'the drawing is on the office\'s page');
    assert.equal(await line.locator('[data-decide]').count(),0,'a paid class has nothing left to decide');

    /* ── its expense is cancelled only here ── */
    await office.goto(`${origin}/en/admin/reports/profit`,{waitUntil:'networkidle'});
    const expense=office.locator('[data-expense-table] tr').filter({hasText:'Guest Browser'});
    assert.equal(await expense.locator('form').count(),0);assert.equal(await expense.locator('a[href*="/admin/teacher-pay"]').count(),1);

    /* ── the month's sheet on one page ── */
    await office.goto(`${origin}/en/admin/teacher-pay/print?teacher=${teacher._id}&month=${day.slice(0,7)}`,{waitUntil:'networkidle'});
    assert.equal(await office.locator('[data-sheet-total]').getAttribute('data-sheet-total'),'1');
    await fits(office,'sheet');
    const pdf=await office.pdf({path:`${shots}/sheet.pdf`,preferCSSPageSize:true,printBackground:true});
    assert.equal(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)?.length,1,'the whole month prints on one page');

    /* ── Bangla, on a phone ── */
    await office.setViewportSize({width:390,height:844});
    for(const [path,name] of [['?tab=today','today'],['?tab=accounts','accounts'],[`?tab=accounts&from=${day}&to=${day}&teacher=${teacher._id}`,'account'],['?tab=settings','settings'],['?new=1','new']]){
      await office.goto(`${origin}/bn/admin/teacher-pay${path}`,{waitUntil:'networkidle'});
      assert.ok(!/teacherPay\./.test(await office.locator('body').innerText()),`${name} has a missing word`);
      await fits(office,`phone-${name}`);
    }
    /* ── who may not ── */
    const other=await browser.newPage();await login(other,'demo-staff@example.test');
    await other.goto(`${origin}/en/admin/teacher-pay`,{waitUntil:'networkidle'});assert.ok(!other.url().includes('teacher-pay'),'staff need the permission');
    assert.deepEqual(errors,[]);
    console.log('Teacher pay in the browser: setup, scan, decide, pay, sign, expense, sheet, phone and access passed.');
  }finally{await browser.close();await mongoose.disconnect()}
}
main().catch(error=>{console.error(error);process.exit(1)});
