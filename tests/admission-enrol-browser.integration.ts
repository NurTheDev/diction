import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:net';
import {spawn,type ChildProcess} from 'node:child_process';
import {mkdir} from 'node:fs/promises';
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import {chromium,type Page} from 'playwright';
import {User} from '../src/models/User';
import {Admission} from '../src/models/Intake';
import {CenterClassGroup,CenterStudent} from '../src/models/CenterRecords';
import {dhakaCalendar} from '../src/lib/center/month-status';
async function port(){return new Promise<number>((resolve,reject)=>{const s=createServer();s.once('error',reject);s.listen(0,'127.0.0.1',()=>{const a=s.address();if(!a||typeof a==='string')return reject(Error('NO_PORT'));s.close(()=>resolve(a.port))})})}
async function main(){const browser=await chromium.launch();let mongo:MongoMemoryReplSet|undefined,server:ChildProcess|undefined,logs='',activePage:Page|undefined;
 try{mongo=await MongoMemoryReplSet.create({replSet:{count:1}});const uri=mongo.getUri();await mongoose.connect(uri,{dbName:'dictioncoaching_test'});
 const d=dhakaCalendar(new Date()),password='Test-Only-Admission-2026!';
 const admin=await User.create({name:'Admission admin',email:`admission-${randomBytes(4).toString('hex')}@example.test`,passwordHash:await bcrypt.hash(password,12),role:'superadmin',active:true});
 const preferred=await CenterClassGroup.create({name:{bn:'নবম শ্রেণি',en:'Class 9'},level:'Class 9',academicYear:d.year,active:true,monthlyFee:1400});
 const other=await CenterClassGroup.create({name:{bn:'নবম অন্য বছর',en:'Class 9'},level:'Class 9',academicYear:d.year+1,active:true,monthlyFee:1600});
 await CenterClassGroup.create({name:{bn:'দশম শ্রেণি',en:'Class Ten'},level:'Class 10',academicYear:d.year,active:true,monthlyFee:1700});
 const admission=await Admission.create({reference:`AP-${randomBytes(5).toString('hex')}`,studentName:'ভর্তির শিক্ষার্থী',dob:'2013-04-12',gender:'female',guardianName:'অভিভাবক',phone:'01711111111',grade:'9',school:'Test school',status:'pending',consent:true});
 const origin=`http://127.0.0.1:${await port()}`;
 server=spawn('./node_modules/.bin/next',['start','-H','127.0.0.1','-p',new URL(origin).port],{env:{...process.env,MONGODB_URI:uri,NEXTAUTH_SECRET:randomBytes(32).toString('base64'),NEXTAUTH_URL:origin,AUTH_URL:origin,AUTH_TRUST_HOST:'true',CENTER_DATA_MODE:'test',PREVIEW_WITHOUT_SERVICES:'0'},stdio:['ignore','pipe','pipe']});
 server.stdout?.on('data',data=>logs=(logs+data.toString()).slice(-4000));server.stderr?.on('data',data=>logs=(logs+data.toString()).slice(-4000));
 await new Promise<void>((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('STARTUP_TIMEOUT '+logs)),60000);const ready=(data:Buffer)=>{if(data.toString().includes('Ready in')){clearTimeout(timer);resolve()}};server!.stdout!.on('data',ready);server!.stderr!.on('data',ready);server!.once('exit',()=>reject(Error('SERVER_EXITED '+logs)))});
 const cookies=new Map<string,string>();async function req(path:string,init:RequestInit={}){const headers=new Headers(init.headers);if(cookies.size)headers.set('cookie',[...cookies].map(([k,v])=>`${k}=${v}`).join('; '));const response=await fetch(origin+path,{...init,headers,redirect:'manual'});for(const c of response.headers.getSetCookie()){const pair=c.split(';')[0],i=pair.indexOf('=');if(i>0)cookies.set(pair.slice(0,i),pair.slice(i+1))}return response}
 const csrf=await (await req('/api/auth/csrf')).json() as {csrfToken:string};const auth=await req('/api/auth/callback/credentials',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded',origin},body:new URLSearchParams({csrfToken:csrf.csrfToken,identifier:String(admin.email),password,callbackUrl:origin+'/en/admin/students'})});assert([200,302,303].includes(auth.status));
 const context=await browser.newContext();await context.addCookies([...cookies].map(([name,value])=>({name,value,url:origin})));
 const page=await context.newPage();activePage=page;page.setDefaultTimeout(60000);const pageErrors:string[]=[];page.on('pageerror',error=>pageErrors.push(error.message));
 await page.goto(`${origin}/en/admin/admissions/${admission._id}`,{waitUntil:'networkidle',timeout:180000});
 await page.locator('[data-enrol-admission]').click();
 const form=page.locator('form.center-student-form');await form.locator('[data-admission-class-suggestions]').waitFor({state:'visible'});
 assert.equal(await form.locator('[data-enroll-class-select]').inputValue(),'','admission suggestions do not silently choose');
 assert.equal(await form.locator('[data-enroll-fee]').inputValue(),'','fee is not invented before class choice');
 assert.deepEqual(await form.locator('[data-suggested-class]').evaluateAll(items=>items.map(item=>item.getAttribute('data-suggested-class'))),[String(preferred._id)],'the running year is suggested before next year');
 assert.equal(await form.locator(`[data-enroll-class-select] option[value="${other._id}"]`).count(),0,"next year's class is not in the list before 1 January: one class, one line");
 assert.equal(await form.locator('[data-suggested-class]').filter({hasText:'Class Ten'}).count(),0);
 await form.locator(`[data-suggested-class="${preferred._id}"]`).click();
 assert.equal(await form.locator('[data-enroll-class-select]').inputValue(),String(preferred._id));
 assert.equal(await form.locator('[data-enroll-fee]').inputValue(),'1400','selected class fee is a reviewed preset');
 await form.locator('[data-enroll-fee]').fill('1450');
 // In November and December the form asks which class the student is in next year.
 if(await form.locator('[name=newYearStays]').count())await form.locator('[name=newYearStays]').first().check();
 const invalid=await form.evaluate((element:HTMLFormElement)=>[...element.elements].filter(el=>el instanceof HTMLInputElement||el instanceof HTMLSelectElement||el instanceof HTMLTextAreaElement).filter(el=>!(el as HTMLInputElement).checkValidity()).map(el=>`${el.getAttribute('name')}:${(el as HTMLInputElement).validationMessage}`));
 assert.deepEqual(invalid,[],`native form fields must be valid before save: ${invalid.join(', ')}`);
 await form.getByRole('button',{name:'Save student',exact:true}).click();
 await form.locator('.admin-feedback').waitFor({state:'visible',timeout:20000}).catch(async(error)=>{
  console.error('Browser state:',JSON.stringify({url:page.url(),errors:pageErrors,feedback:await form.locator('[role="alert"], [role="status"]').allTextContents().catch(()=>[]),body:await page.locator('body').innerText().then(x=>x.slice(-300)).catch(()=>''),
   button:await form.getByRole('button',{name:'Save student',exact:true}).count(),invalid:await form.evaluate((element:HTMLFormElement)=>[...element.elements].filter(el=>el instanceof HTMLInputElement||el instanceof HTMLSelectElement).filter(el=>!(el as HTMLInputElement).checkValidity()).map(el=>el.getAttribute('name'))).catch(()=>[]),server:logs.slice(-1200)}));throw error;
 });
 assert((await form.locator('.admin-feedback').getAttribute('class'))?.includes('csf-full')&&!((await form.locator('.admin-feedback').getAttribute('class'))||'').includes('error'),
  `Enrolment did not succeed: ${await form.locator('.admin-feedback').innerText()}`);
 await form.locator('[data-print-enrolled-id-card]').waitFor({state:'visible',timeout:30000});
 const enrolled=await CenterStudent.findOne({classGroup:preferred._id,'name.bn':admission.studentName}).lean<{_id:mongoose.Types.ObjectId;feeHistory:{amount:number}[]}|null>();
 assert(enrolled);assert.equal(enrolled.feeHistory[0].amount,1450,'staff-review fee wins over class preset');
 assert.equal((await Admission.findById(admission._id).lean<{status:string}>())?.status,'enrolled','source is claimed by existing atomic action');
 await mkdir('screenshots/speed-ideas',{recursive:true});await page.screenshot({path:'screenshots/speed-ideas/idea-15-admission-handoff.png',fullPage:true});
 await form.locator('[data-print-enrolled-id-card]').click();await page.locator('[data-id-card]').waitFor({state:'visible'});
 assert((await page.locator('[data-id-card]').innerText()).includes('Class 9'));
 assert.equal(await page.locator('[data-id-card-code]').innerText(),String((await CenterStudent.findById(enrolled._id).select('studentId').lean<{studentId:string}>())?.studentId));
 await context.close();console.log('Admission enrolment browser: running year suggested first, no auto-selection, class fee review, atomic enrolment, and direct printable ID card.');
 }catch(error){console.error('Admission enrolment browser failed:',error,'page:',activePage?.url(),'feedback:',await activePage?.locator('.admin-feedback').allTextContents().catch(()=>[]),'invalid:',await activePage?.locator('[aria-invalid="true"]').evaluateAll(els=>els.map(el=>el.getAttribute('name'))).catch(()=>[]),'server:',logs);throw error}
 finally{await browser.close();if(server){server.kill('SIGTERM');await new Promise<void>(resolve=>{server!.once('exit',resolve);setTimeout(resolve,3000).unref()})}await mongoose.disconnect();await mongo?.stop()}}
main().catch(()=>{process.exitCode=1});
