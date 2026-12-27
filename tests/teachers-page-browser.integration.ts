/**
 * One Teachers page (src/app/[locale]/admin/faculty/page.tsx):
 *  1. a new teacher with a login is one form, and the one-time password is read in the box;
 *  2. a website profile and a login of the same name are one row, and a wrong name is joined by hand;
 *  3. a teacher without a login gets one here, and a lost password is replaced here;
 *  4. the logins page holds students and parents only, and an old link to teacher logins lands here;
 *  5. somebody who only edits the website sees no login.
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

const origin=process.env.TEST_ORIGIN,uri=process.env.TEST_MONGO_URI;
if(!origin||!uri||!/127\.0\.0\.1|localhost/.test(uri))throw Error('Set TEST_ORIGIN and a local TEST_MONGO_URI');
const tag=randomBytes(4).toString('hex'),password='Teachers-Page-Only-2026!',phone=`019${String(parseInt(tag,16)).padStart(8,'0').slice(-8)}`;

async function main(){
  await mongoose.connect(uri!,{dbName:process.env.TEST_MONGO_DB||'dictioncoaching_test'});
  const browser=await chromium.launch(),passwordHash=await bcrypt.hash(password,12);
  const person=(name:string,role:'superadmin'|'content_editor'|'teacher'|'parent')=>User.create({name:`${name} ${tag}`,email:`${name.toLowerCase().replace(/ /g,'-')}-${tag}@example.test`,passwordHash,role,active:true,...(role==='parent'?{phone:`018${phone.slice(3)}`}:{})});
  const profile=(name:string)=>TeacherContent.create({slug:`${name.toLowerCase()}-${tag}`,name:{bn:`${name} ${tag}`,en:`${name} ${tag}`},qualification:{bn:'স্নাতক',en:'Graduate'},published:true});
  const [admin,editor,same,other]=await Promise.all([person('Page admin','superadmin'),person('Page editor','content_editor'),person('Samename','teacher'),person('Othername','teacher'),person('Page parent','parent')]);
  const [,apart,bare]=await Promise.all([profile('Samename'),profile('Apart'),profile('Bare')]);
  const signIn=async(email:string)=>{
    const context=await browser.newContext({viewport:{width:1280,height:860}});
    const {csrfToken}=await (await context.request.get(`${origin}/api/auth/csrf`)).json() as {csrfToken:string};
    await context.request.post(`${origin}/api/auth/callback/credentials`,{form:{csrfToken,identifier:email,password,callbackUrl:`${origin}/en`}});
    const page=await context.newPage();page.setDefaultTimeout(30000);page.on('dialog',dialog=>void dialog.accept());
    return page;
  };
  try{
    const page=await signIn(admin.email!),box=page.locator('dialog[data-form-box][open]'),row=(text:string)=>page.locator('[data-teacher-row]',{hasText:text});
    const list=`${origin}/en/admin/faculty?q=${tag}`;

    await page.goto(list,{waitUntil:'networkidle'});
    assert.equal(await row(`Samename ${tag}`).count(),1,'one name on one profile and one login is one teacher');
    await row(`Samename ${tag}`).getByText(same.email!,{exact:true}).waitFor();
    assert.equal(await page.locator('[data-teacher-row]').count(),4);

    await page.locator('.admin-heading a[href*="new=1"]').click();await box.waitFor();
    assert.equal(await box.locator('[data-more-details][open]').count(),0,'English and the long introduction start folded');
    await box.locator('[name="nameBn"]').fill(`নতুন শিক্ষক ${tag}`);
    await box.locator('[name="qualificationBn"]').fill('এমএসসি, গণিত');
    await box.locator('[data-with-login]').check();
    await box.locator('[name="phone"]').fill(phone);
    await box.locator('.form-box-foot button').click();
    const first=(await box.locator('[data-credential-password]').innerText()).trim();
    assert.equal((await box.locator('[data-credential-identifier]').innerText()).trim(),phone);
    const made=await User.findOne({phone}).select('+passwordHash').lean(),site=await TeacherContent.findOne({'name.bn':`নতুন শিক্ষক ${tag}`}).lean();
    assert.ok(made&&site&&String(site.user)===String(made._id),'the profile and the login are saved as one teacher');
    assert.ok(made.role==='teacher'&&made.mustChangePassword&&await bcrypt.compare(first,made.passwordHash),'the shown password works once and must be changed');
    assert.deepEqual([site.name.en,site.qualification.en],[`নতুন শিক্ষক ${tag}`,'এমএসসি, গণিত'],'an empty English field takes the Bangla words');
    await box.locator('[data-form-box-close]').click();await box.waitFor({state:'detached'});
    assert.equal(await row(`নতুন শিক্ষক ${tag}`).count(),1);

    await row(`Apart ${tag}`).locator('a[href*="login="]').click();await box.waitFor();
    await box.locator('[data-login-link] select').selectOption(String(other._id));
    await box.locator('[data-login-link] button[type="submit"]').click();
    await box.waitFor({state:'detached'});
    assert.equal(String((await TeacherContent.findById(apart._id).lean())?.user),String(other._id),'staff say whose login it is');
    await row(`Apart ${tag}`).getByText(other.email!,{exact:true}).waitFor();

    await row(`Bare ${tag}`).locator('a[href*="login="]').click();await box.waitFor();
    await box.locator('[data-login-form="teacher"] [name="phone"]').fill('');
    await box.locator('[data-login-form="teacher"] [name="email"]').fill(`bare-${tag}@example.test`);
    await box.locator('[data-login-form="teacher"] .form-box-foot button').click();
    await box.locator('[data-credential-password]').waitFor();
    const bareLogin=await User.findOne({email:`bare-${tag}@example.test`}).lean();
    assert.equal(String((await TeacherContent.findById(bare._id).lean())?.user),String(bareLogin?._id));
    await box.locator('[data-form-box-close]').click();await box.waitFor({state:'detached'});

    await row(`Bare ${tag}`).locator('.account-more > summary').click();
    await row(`Bare ${tag}`).locator('[data-new-password]').click();await box.waitFor();
    await box.locator('.form-box-foot button').click();
    const next=(await box.locator('[data-credential-password]').innerText()).trim();
    assert.ok(await bcrypt.compare(next,(await User.findById(bareLogin!._id).select('+passwordHash').lean())!.passwordHash),'the new password works at once');

    await page.goto(`${origin}/en/admin/accounts?role=teacher`,{waitUntil:'networkidle'});
    assert.equal(new URL(page.url()).pathname,'/en/admin/faculty');
    await page.goto(`${origin}/en/admin/accounts`,{waitUntil:'networkidle'});
    await page.getByText(`Page parent ${tag}`).first().waitFor();
    assert.equal(await page.getByText(`Othername ${tag}`).count(),0,'teachers are not in the student and parent list');

    await page.setViewportSize({width:360,height:740});
    await page.goto(`${origin}/en/admin/faculty?q=${tag}&new=1`,{waitUntil:'networkidle'});await box.waitFor();
    assert.equal(await box.locator('.form-box-body').evaluate(node=>node.scrollWidth-node.clientWidth),0);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),'nothing scrolls sideways on a phone');

    const plain=await signIn(editor.email!);
    await plain.goto(list,{waitUntil:'networkidle'});
    assert.ok(new URL(plain.url()).pathname!=='/en/admin/faculty'||!(await plain.content()).includes(same.email!),'a website editor gets no login details');
    console.log('Teachers page: one row per teacher, a login in the same form with its password shown once, names joined by hand when they differ, new passwords, and no logins for website editors.');
  }finally{
    await TeacherContent.collection.deleteMany({$or:[{slug:{$regex:tag}},{'name.bn':{$regex:tag}}]});
    await User.collection.deleteMany({$or:[{email:{$regex:tag}},{name:{$regex:tag}}]});
    await browser.close();await mongoose.disconnect();
  }
}
main().catch(error=>{console.error(error);process.exit(1)});
