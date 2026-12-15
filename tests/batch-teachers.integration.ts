/** Focused, disposable browser proof for multi-teacher batches and legacy membership. */
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:net';
import {spawn,type ChildProcess} from 'node:child_process';
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import {chromium} from 'playwright';
import {User} from '../src/models/User';
import {Batch,Student,Attendance} from '../src/models/Academic';
import {LearningMaterial} from '../src/models/LearningMaterial';
import {PortalNotice} from '../src/models/PortalNotice';

function freePort():Promise<number>{return new Promise((resolve,reject)=>{const server=createServer();server.once('error',reject);server.listen(0,'127.0.0.1',()=>{const addr=server.address();if(!addr||typeof addr==='string')return reject(Error('No port'));server.close(()=>resolve(addr.port))})})}
class Session{
  cookies=new Map<string,string>();
  constructor(readonly origin:string){}
  async get(path:string,init:RequestInit={}){const headers=new Headers(init.headers);if(this.cookies.size)headers.set('cookie',[...this.cookies].map(([k,v])=>`${k}=${v}`).join('; '));const result=await fetch(this.origin+path,{...init,headers,redirect:'manual'});for(const cookie of result.headers.getSetCookie()){const pair=cookie.split(';')[0],at=pair.indexOf('=');if(at>0)this.cookies.set(pair.slice(0,at),pair.slice(at+1))}return result}
  async login(email:string,password:string){const csrf=await (await this.get('/api/auth/csrf')).json() as {csrfToken:string};const result=await this.get('/api/auth/callback/credentials',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',origin:this.origin},body:new URLSearchParams({csrfToken:csrf.csrfToken,identifier:email,password,callbackUrl:this.origin+'/en/portal'})});assert([200,302,303].includes(result.status),'Sign-in failed')}
}
async function main(){let mongo:MongoMemoryReplSet|undefined,server:ChildProcess|undefined;let logs='';const browser=await chromium.launch({headless:true});try{
  mongo=await MongoMemoryReplSet.create({replSet:{count:1}});
  const uri=mongo.getUri();await mongoose.connect(uri,{dbName:'dictioncoaching_test'});
  const password=randomBytes(24).toString('base64url'),hash=await bcrypt.hash(password,12),suffix=randomBytes(5).toString('hex');
  const admin=await User.create({name:'Batch admin',email:`batch-admin-${suffix}@example.test`,passwordHash:hash,role:'superadmin',active:true});
  const teachers=await Promise.all(['First teacher','Second teacher','Unassigned teacher'].map(async(name,i)=>User.create({name,email:`batch-teacher-${i}-${suffix}@example.test`,passwordHash:hash,role:'teacher',active:true})));
  const [first,second,outsider]=teachers;
  const studentUser=await User.create({name:'Batch student',email:`batch-student-${suffix}@example.test`,passwordHash:hash,role:'student',active:true});
  const legacy=await Batch.create({titleBn:'পুরনো ব্যাচ',titleEn:'Legacy batch',grade:'8',teacher:outsider._id,scheduleBn:'',scheduleEn:''});
  const origin=`http://127.0.0.1:${await freePort()}`;
  const env={...process.env,MONGODB_URI:uri,NEXTAUTH_SECRET:randomBytes(32).toString('base64'),NEXTAUTH_URL:origin,AUTH_URL:origin,AUTH_TRUST_HOST:'true',CENTER_DATA_MODE:'test',PREVIEW_WITHOUT_SERVICES:'0'};
  server=spawn('./node_modules/.bin/next',['start','-H','127.0.0.1','-p',new URL(origin).port],{env,stdio:['ignore','pipe','pipe']});
  server.stdout?.on('data',b=>logs=(logs+b.toString()).slice(-3000));server.stderr?.on('data',b=>logs=(logs+b.toString()).slice(-3000));
  await new Promise<void>((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Server startup timeout')),60000);const ready=(b:Buffer)=>{if(b.toString().includes('Ready in')){clearTimeout(timer);resolve()}};server!.stdout!.on('data',ready);server!.stderr!.on('data',ready);server!.once('exit',()=>reject(Error('Server exited')))});
  const adminSession=new Session(origin),firstSession=new Session(origin),secondSession=new Session(origin),outsiderSession=new Session(origin);
  await Promise.all([adminSession.login(admin.email!,password),firstSession.login(first.email!,password),secondSession.login(second.email!,password),outsiderSession.login(outsider.email!,password)]);
  const context=await browser.newContext();await context.addCookies([...adminSession.cookies].map(([name,value])=>({name,value,url:origin})));const page=await context.newPage();page.setDefaultTimeout(30000);
  await page.goto(origin+'/en/admin/batches?new=1',{waitUntil:'networkidle'});
  const form=page.locator('[data-create-panel=batch] form.admin-edit');
  await form.locator('[name=titleBn]').fill('সব বিষয়');await form.locator('[name=titleEn]').fill('All subjects');await form.locator('[name=grade]').selectOption('8');
  await form.locator(`[name=teachers][value="${first._id}"]`).check();await form.locator(`[name=teachers][value="${second._id}"]`).check();
  await form.getByRole('button',{name:'+ Add subject'}).click();
  const math=form.locator('[data-batch-subject-row]').nth(0);await math.locator('[data-subject-bn]').fill('গণিত');await math.locator('[data-subject-en]').fill('Mathematics');
  await math.locator(`[data-subject-teacher="${first._id}"]`).check();await math.locator(`[data-subject-teacher="${second._id}"]`).check();
  await form.getByRole('button',{name:'+ Add subject'}).click();
  const english=form.locator('[data-batch-subject-row]').nth(1);await english.locator('[data-subject-bn]').fill('ইংরেজি');await english.locator('[data-subject-en]').fill('English');await english.locator(`[data-subject-teacher="${second._id}"]`).check();
  await form.getByRole('button',{name:'Save',exact:true}).click();await form.getByText('Saved successfully.').waitFor({state:'visible'});
  const batch=await Batch.findOne({titleEn:'All subjects'});assert(batch);assert.deepEqual(batch.teachers?.map(String),[String(first._id),String(second._id)]);assert.deepEqual(batch.subjectAssignments?.map(subject=>[subject.subjectEn,...subject.teachers.map(String)]),[['Mathematics',String(first._id),String(second._id)],['English',String(second._id)]]);
  await page.goto(origin+'/en/admin/batches',{waitUntil:'networkidle'});
  const row=page.locator('tr').filter({hasText:'All subjects'});assert((await row.innerText()).includes('First teacher')&&(await row.innerText()).includes('Second teacher'));assert((await row.innerText()).includes('Mathematics')&&(await row.innerText()).includes('English'));
  for(const [session,name,allowed] of [[firstSession,'first',true],[secondSession,'second',true],[outsiderSession,'outsider',false]] as const){
    assert.equal((await (await session.get('/en/teacher')).text()).includes('All subjects'),allowed,`${name} teacher home membership`);
    assert.equal((await (await session.get('/en/teacher/materials')).text()).includes('All subjects'),allowed,`${name} material upload scope`);
  }
  const student=await Student.create({user:studentUser._id,grade:'8',school:'',batches:[batch._id]});
  const studentSession=new Session(origin);await studentSession.login(studentUser.email!,password);
  const studentHome=await (await studentSession.get('/en/dashboard')).text();assert(studentHome.includes('Mathematics')&&studentHome.includes('First teacher')&&studentHome.includes('Second teacher'),'Enrolled learner cannot see subject-teacher mapping');
  const pdf=Buffer.from('%PDF-1.4\nTEST\n%%EOF');
  const material=await LearningMaterial.create({batch:batch._id,title:{bn:'পাঠ',en:'Private lesson'},description:{bn:'',en:''},data:pdf,bytes:pdf.length,createdBy:admin._id,published:false});
  await PortalNotice.create({batch:batch._id,title:{bn:'গোপন নোটিশ',en:'Private batch notice'},body:{bn:'শুধু শিক্ষক',en:'For assigned teachers'},published:true,createdBy:admin._id,idempotencyKey:randomBytes(16).toString('hex')});
  const path=`/api/materials/${material._id}`;
  assert.equal((await firstSession.get(path)).status,200);assert.equal((await secondSession.get(path)).status,200);assert.equal((await outsiderSession.get(path)).status,404);
  assert((await (await secondSession.get('/en/teacher/notices')).text()).includes('Private batch notice'));
  assert(!(await (await outsiderSession.get('/en/teacher/notices')).text()).includes('Private batch notice'));
  await page.goto(origin+`/en/admin/batches/${batch._id}`,{waitUntil:'networkidle'});
  const edit=page.locator('form.admin-edit');assert(await edit.locator(`[name=teachers][value="${first._id}"]`).isChecked());assert(await edit.locator(`[name=teachers][value="${second._id}"]`).isChecked());
  assert((await page.locator('[data-batch-subjects]').innerText()).includes('Mathematics'));assert(await edit.locator('[data-batch-subject-row]').count()===2);
  // Forging a subject teacher outside this batch must fail without changing assignments.
  await edit.locator('[name=subjectAssignments]').evaluate((input,id)=>{(input as HTMLInputElement).value=JSON.stringify([{subjectBn:'গণিত',subjectEn:'Mathematics',teachers:[id]}])},String(outsider._id));
  await edit.getByRole('button',{name:'Save changes'}).click();await edit.getByText('Could not save.',{exact:false}).waitFor({state:'visible'});
  assert.deepEqual((await Batch.findById(batch._id).lean())?.subjectAssignments?.[0].teachers.map(String),[String(first._id),String(second._id)]);
  await page.reload({waitUntil:'networkidle'});
  const validEdit=page.locator('form.admin-edit');
  await validEdit.locator(`[name=teachers][value="${first._id}"]`).uncheck();await validEdit.getByRole('button',{name:'Save changes'}).click();await validEdit.getByText('Saved.').waitFor({state:'visible'});
  assert(await Batch.exists({_id:batch._id,teacher:second._id,teachers:[second._id]}));
  const updated=await Batch.findById(batch._id).lean();assert.deepEqual(updated?.subjectAssignments?.map(subject=>subject.teachers.map(String)),[[String(second._id)],[String(second._id)]],'Removing a batch teacher must prune each subject assignment');
  assert(!(await (await studentSession.get('/en/dashboard')).text()).includes('First teacher'),'Removed subject teacher still shown to enrolled learner');
  assert.equal((await firstSession.get(path)).status,404,'Former primary teacher retained private material access');assert.equal((await secondSession.get(path)).status,200);
  assert(!(await (await firstSession.get('/en/teacher/notices')).text()).includes('Private batch notice'));
  assert((await (await secondSession.get('/en/teacher/notices')).text()).includes('Private batch notice'));
  assert(!(await (await firstSession.get('/en/teacher')).text()).includes('All subjects'));
  assert((await (await secondSession.get('/en/teacher')).text()).includes('My subjects'));
  // A real teacher form write, not only list visibility: the second teacher records attendance.
  const teacherContext=await browser.newContext();await teacherContext.addCookies([...secondSession.cookies].map(([name,value])=>({name,value,url:origin})));const teacherPage=await teacherContext.newPage();teacherPage.setDefaultTimeout(30000);
  await teacherPage.goto(origin+'/en/teacher',{waitUntil:'networkidle'});const attendance=teacherPage.locator('#attendance form');
  await attendance.locator('select').first().selectOption(String(batch._id));await attendance.locator('[name=student]').selectOption(String(student._id));await attendance.locator('[name=day]').fill('2025-01-02');await attendance.locator('button').click();await attendance.getByText('Saved successfully.').waitFor({state:'visible'});
  assert(await Attendance.exists({student:student._id,batch:batch._id,day:'2025-01-02'}));
  assert((await (await outsiderSession.get('/en/teacher')).text()).includes('Legacy batch'),'Old single-teacher batch no longer visible');
  // A legacy scalar assignment still works and can be upgraded by editing it.
  assert(await Batch.exists({_id:legacy._id,teacher:outsider._id,teachers:{$exists:false}}));
  await page.goto(origin+`/en/admin/batches/${legacy._id}`,{waitUntil:'networkidle'});
  const oldEdit=page.locator('form.admin-edit');assert(await oldEdit.locator(`[name=teachers][value="${outsider._id}"]`).isChecked());
  await oldEdit.locator(`[name=teachers][value="${first._id}"]`).check();await oldEdit.getByRole('button',{name:'Save changes'}).click();await oldEdit.getByText('Saved.').waitFor({state:'visible'});
  assert(await Batch.exists({_id:legacy._id,teachers:{$all:[outsider._id,first._id]}}));
  await teacherContext.close();await context.close();
  console.log('Batch teacher integration passed: multi-assignment, secondary teacher attendance, removal, notices/materials isolation, and legacy batches.');
}catch(error){console.error('Batch integration failure:',error instanceof Error?error.message:error);console.error('Server tail:',logs);throw error}finally{await browser.close();if(server){server.kill('SIGTERM');await new Promise<void>(resolve=>{server!.once('exit',()=>resolve());setTimeout(resolve,3000).unref()})}await mongoose.disconnect();await mongo?.stop()}}
main().catch(()=>{process.exitCode=1});
