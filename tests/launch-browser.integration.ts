/**
 * Opening day, from the desk to each person's own screen:
 *  1. a student is added, and the guardian's login is made in the same box;
 *  2. a whole class gets its missing logins at once: brothers and sisters share one guardian, a missing number is named;
 *  3. a teacher is added with a login;
 *  4. all three sign in at the real door on a phone, choose their own password, and reach their own home.
 *
 * Needs a running test-mode app: TEST_ORIGIN and TEST_MONGO_URI (docs/STALE-TESTS.md).
 */
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import {chromium} from 'playwright';
import {User} from '../src/models/User';
import {TeacherContent} from '../src/models/PublicContent';
import {CenterClassGroup,CenterStudent} from '../src/models/CenterRecords';
import {dhakaCalendar} from '../src/lib/center/month-status';

const origin=process.env.TEST_ORIGIN,uri=process.env.TEST_MONGO_URI;
if(!origin||!uri||!/127\.0\.0\.1|localhost/.test(uri))throw Error('Set TEST_ORIGIN and a local TEST_MONGO_URI');
const tag=randomBytes(4).toString('hex'),password='Launch-Only-2026!',own='My-Own-Choice-2027!';
const phone=(n:number)=>`01${3+n}${String(parseInt(tag,16)).padStart(8,'0').slice(-8)}`;

async function main(){
  await mongoose.connect(uri!,{dbName:process.env.TEST_MONGO_DB||'dictioncoaching_test'});
  const browser=await chromium.launch(),year=dhakaCalendar(new Date()).year;
  const admin=await User.create({name:'Launch admin',email:`launch-${tag}@example.test`,passwordHash:await bcrypt.hash(password,12),role:'superadmin',active:true});
  const group=await CenterClassGroup.create({name:{bn:`লঞ্চ ${tag}`,en:`Launch ${tag}`},academicYear:year,monthlyFee:900,active:true});
  const seeded=(n:number,guardianPhone:string)=>({studentId:`DC-L${n}-${tag}`,name:{bn:`সন্তান ${n} ${tag}`,en:`Child ${n} ${tag}`},classGroup:group._id,guardianPhone,startMonth:{year,month:1},feeHistory:[{effectiveFrom:{year,month:1},amount:900}]});
  const errors:string[]=[];
  try{
    const desk=await browser.newContext({viewport:{width:1280,height:860}});
    const {csrfToken}=await (await desk.request.get(`${origin}/api/auth/csrf`)).json() as {csrfToken:string};
    await desk.request.post(`${origin}/api/auth/callback/credentials`,{form:{csrfToken,identifier:admin.email!,password,callbackUrl:`${origin}/en`}});
    const page=await desk.newPage();page.setDefaultTimeout(30000);page.on('pageerror',error=>errors.push(error.message));page.on('dialog',dialog=>void dialog.accept());
    const box=page.locator('dialog[data-form-box][open]'),text=async(selector:string,within=page.locator('body'))=>(await within.locator(selector).first().innerText()).trim();

    await page.goto(`${origin}/en/admin/students?new=1`,{waitUntil:'networkidle'});await box.waitFor();
    await box.locator('[name="nameBn"]').fill(`শিক্ষার্থী ${tag}`);
    await box.locator('[data-enroll-class-select]').selectOption(String(group._id));
    // In November and December the form asks which class the student is in next year.
    if(await box.locator('[name=newYearStays]').count())await box.locator('[name=newYearStays]').first().check();
    await box.locator('[name="guardianPhone"]').fill(phone(0));
    // Many families write the same number twice; it must stay free for the guardian's own login.
    if(!await box.locator('[name="studentPhone"]').isVisible())await box.locator('[data-more-details] > summary').first().click();
    await box.locator('[name="studentPhone"]').fill(phone(0));
    await box.locator('.csf-submit-row button').click();
    await box.locator('.csf-next').waitFor();
    const student={id:await text('[data-credential-identifier]',box),first:await text('[data-credential-password]',box),home:'/dashboard',see:tag};
    assert.match(student.id,/^DC-\d{8}$/,'the student signs in with the student ID');
    await box.locator('[data-guardian-login]').click();
    await box.locator('[data-login-slip="guardian"]').waitFor();
    const guardian={id:await text('[data-slip-id]',box),first:await text('[data-slip-password]',box),home:'/parent',see:`শিক্ষার্থী ${tag}`};
    assert.equal(guardian.id,phone(0));

    await CenterStudent.create([seeded(1,phone(1)),seeded(2,phone(1)),seeded(3,phone(2))]);
    await User.create({name:'Another desk',phone:phone(2),passwordHash:admin.passwordHash,role:'teacher',active:true});
    await page.goto(`${origin}/en/admin/accounts`,{waitUntil:'networkidle'});
    await page.locator('[data-family-logins-link]').click();
    await page.locator(`[data-family-class="${group._id}"]`).click();
    await page.locator('[data-make-logins="guardian"]').click();
    await page.locator('[data-logins-missed]').waitFor();
    assert.equal(await page.locator('[data-login-slip="guardian"]').count(),1,'two children of one guardian are one login');
    assert.match(await text('[data-logins-missed]'),new RegExp(`Child 3 ${tag}`));
    assert.match(decodeURIComponent(await page.locator('[data-login-slip] a').first().getAttribute('href')||''),new RegExp(`^https://wa\\.me/880${phone(1).slice(1)}\\?text=[^]*${phone(1)}`));
    if(process.env.SHOT_DIR)await page.screenshot({path:`${process.env.SHOT_DIR}/launch-class.png`,fullPage:true});
    await page.locator('[data-make-logins="student"]').click();
    await page.waitForFunction(()=>document.querySelectorAll('[data-login-slip="student"]').length===3);
    assert.equal(await User.countDocuments({role:'student',mustChangePassword:true,loginId:{$in:[1,2,3].map(n=>`dc-l${n}-${tag}`)}}),3);
    await page.waitForFunction(()=>(document.querySelector('[data-make-logins="student"]') as HTMLButtonElement|null)?.disabled);
    assert.equal(await page.locator('[data-login-slip]').count(),4,'the slips stay after the page has read itself again');

    await page.goto(`${origin}/en/admin/faculty?new=1`,{waitUntil:'networkidle'});await box.waitFor();
    await box.locator('[name="nameBn"]').fill(`শিক্ষক ${tag}`);
    await box.locator('[name="qualificationBn"]').fill('এমএ');
    await box.locator('[data-with-login]').check();
    await box.locator('[name="phone"]').fill(phone(3));
    await box.locator('.form-box-foot button').click();
    const teacher={id:await text('[data-credential-identifier]',box),first:await text('[data-credential-password]',box),home:'/teacher',see:tag};

    for(const person of [student,guardian,teacher]){
      const own_=await browser.newContext({viewport:{width:390,height:800}}),screen=await own_.newPage();
      screen.setDefaultTimeout(30000);screen.on('pageerror',error=>errors.push(`${person.home}: ${error.message}`));
      const signIn=async(secret:string)=>{
        await screen.locator('[name="identifier"]').fill(person.id);await screen.locator('[name="password"]').fill(secret);
        await screen.locator('form:has([name="password"]) button:not([type="button"])').click();
      };
      await screen.goto(`${origin}/bn/login`,{waitUntil:'networkidle'});
      await signIn(person.first);
      await screen.waitForURL('**/account/security**');
      await screen.locator('[name="current"]').fill(person.first);
      await screen.locator('[name="password"]').fill(own);await screen.locator('[name="confirm"]').fill(own);
      await screen.locator('form:has([name="confirm"]) button').click();
      await screen.locator('.notice-box a[href$="/login"]').click();
      await screen.locator('[name="identifier"]').waitFor();
      await signIn(own);
      await screen.waitForURL(`**/bn${person.home}**`);
      await screen.getByText(person.see).first().waitFor();// the home knows who signed in
      if(process.env.SHOT_DIR){await screen.waitForTimeout(900);await screen.screenshot({path:`${process.env.SHOT_DIR}/launch${person.home.replace('/','-')}.png`,fullPage:true});}
      assert.ok(await screen.evaluate(()=>document.documentElement.scrollWidth-innerWidth)<=0,`${person.home} fits a phone`);
      await own_.close();
    }
    assert.deepEqual(errors,[]);
    console.log('Opening day: a student, a guardian and a teacher are added and sign in on a phone; a whole class gets its logins at once.');
  }finally{
    const students=await CenterStudent.collection.find({classGroup:group._id}).project({_id:1}).toArray();
    await User.collection.deleteMany({$or:[{_id:admin._id},{centerStudent:{$in:students.map(row=>row._id)}},{phone:{$in:[0,1,2,3].map(phone)}}]});
    await CenterStudent.collection.deleteMany({classGroup:group._id});await CenterClassGroup.collection.deleteOne({_id:group._id});
    await TeacherContent.collection.deleteMany({'name.bn':`শিক্ষক ${tag}`});
    await browser.close();await mongoose.disconnect();
  }
}
main().catch(error=>{console.error(error);process.exit(1)});
