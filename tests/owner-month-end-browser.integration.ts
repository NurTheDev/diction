import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:net';
import {spawn,type ChildProcess} from 'node:child_process';
import {mkdir} from 'node:fs/promises';
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import {chromium} from 'playwright';
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs';
import {User} from '../src/models/User';
import {CenterClassGroup,CenterStudent,CenterPayment} from '../src/models/CenterRecords';
import {CenterExpense} from '../src/models/CenterExpense';
import {CenterMonthEndDue} from '../src/models/CenterMonthEndDue';
import {previousCompletedMonth} from '../src/lib/reports/owner-month-end';
async function port(){return new Promise<number>((resolve,reject)=>{const s=createServer();s.once('error',reject);s.listen(0,'127.0.0.1',()=>{const a=s.address();if(!a||typeof a==='string')return reject(Error('NO_PORT'));s.close(()=>resolve(a.port))})})}
async function main(){const browser=await chromium.launch();let mongo:MongoMemoryReplSet|undefined,server:ChildProcess|undefined,logs='';
 try{mongo=await MongoMemoryReplSet.create({replSet:{count:1}});const uri=mongo.getUri();await mongoose.connect(uri,{dbName:'dictioncoaching_test'});
 const {year,month}=previousCompletedMonth(),prefix=`${year}-${String(month).padStart(2,'0')}`,password='Test-Only-Owner-End-2026!';
 const admin=await User.create({name:'Owner',email:`month-end-${randomBytes(4).toString('hex')}@example.test`,passwordHash:await bcrypt.hash(password,12),role:'superadmin',active:true});
 const group=await CenterClassGroup.create({name:{bn:'প্রথম',en:'First'},academicYear:year,active:true,monthlyFee:1000});
 const student=await CenterStudent.create({studentId:'MONTHEND-REPORT',name:{bn:'প্রথম শিক্ষার্থী',en:'First learner'},classGroup:group._id,guardianPhone:'01711111111',startMonth:{year,month},feeHistory:[{effectiveFrom:{year,month},amount:1000}],status:'active'});
 await CenterPayment.insertMany([
  {student:student._id,classGroupAtPayment:group._id,type:'monthly',academicYear:year,month,amount:1000,discount:100,receiptNo:'950',paidOn:`${prefix}-09`,receivedBy:admin._id,groupId:'report-payment',status:'valid'},
  {student:student._id,classGroupAtPayment:group._id,type:'admission',academicYear:year,amount:300,receiptNo:'950',paidOn:`${prefix}-09`,receivedBy:admin._id,groupId:'report-payment',status:'valid'},
 ]);
 await CenterExpense.insertMany([{paidOn:`${prefix}-10`,category:'rent',amount:250,recordedBy:admin._id,status:'valid'},{paidOn:`${prefix}-11`,category:'salary',amount:100,recordedBy:admin._id,status:'void'}]);
 const origin=`http://127.0.0.1:${await port()}`;
 server=spawn('./node_modules/.bin/next',['start','-H','127.0.0.1','-p',new URL(origin).port],{env:{...process.env,MONGODB_URI:uri,NEXTAUTH_SECRET:randomBytes(32).toString('base64'),NEXTAUTH_URL:origin,AUTH_URL:origin,AUTH_TRUST_HOST:'true',CENTER_DATA_MODE:'test',PREVIEW_WITHOUT_SERVICES:'0'},stdio:['ignore','pipe','pipe']});
 server.stdout?.on('data',data=>logs=(logs+data.toString()).slice(-4000));server.stderr?.on('data',data=>logs=(logs+data.toString()).slice(-4000));
 await new Promise<void>((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('STARTUP_TIMEOUT '+logs)),60000);const ready=(data:Buffer)=>{if(data.toString().includes('Ready in')){clearTimeout(timer);resolve()}};server!.stdout!.on('data',ready);server!.stderr!.on('data',ready);server!.once('exit',()=>reject(Error('SERVER_EXITED '+logs)))});
 const cookies=new Map<string,string>();async function req(path:string,init:RequestInit={}){const headers=new Headers(init.headers);if(cookies.size)headers.set('cookie',[...cookies].map(([k,v])=>`${k}=${v}`).join('; '));const response=await fetch(origin+path,{...init,headers,redirect:'manual'});for(const c of response.headers.getSetCookie()){const pair=c.split(';')[0],i=pair.indexOf('=');if(i>0)cookies.set(pair.slice(0,i),pair.slice(i+1))}return response}
 const csrf=await (await req('/api/auth/csrf')).json() as {csrfToken:string};const auth=await req('/api/auth/callback/credentials',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded',origin},body:new URLSearchParams({csrfToken:csrf.csrfToken,identifier:String(admin.email),password,callbackUrl:origin+'/en/admin/reports/month-end'})});assert([200,302,303].includes(auth.status));
 const context=await browser.newContext();await context.addCookies([...cookies].map(([name,value])=>({name,value,url:origin})));
 const page=await context.newPage();page.setDefaultTimeout(60000);await page.goto(`${origin}/en/admin/reports/month-end`,{waitUntil:'networkidle',timeout:180000});
 assert.equal(await page.locator('[data-month-end-income]').getAttribute('data-month-end-income'),'1200');
 assert.equal(await page.locator('[data-month-end-expenses]').getAttribute('data-month-end-expenses'),'250');
 assert.equal(await page.locator('[data-month-end-profit]').getAttribute('data-month-end-profit'),'950');
 assert.equal(await page.locator('[data-month-end-monthly-cash]').getAttribute('data-month-end-monthly-cash'),'900');
 await page.locator('[data-month-end-missing]').waitFor();assert.equal(await page.locator('[data-month-end-families] li').count(),0);
 await CenterMonthEndDue.create({year,month,capturedAt:new Date(`${prefix}-${new Date(Date.UTC(year,month,0)).getUTCDate()}T17:55:00Z`),total:1500,rows:[{student:student._id,studentId:student.studentId,nameBn:student.name.bn,classGroup:group._id,classNameBn:group.name.bn,guardianPhone:student.guardianPhone,amountDue:1500}]});
 await page.reload({waitUntil:'networkidle'});assert.equal(await page.locator('[data-month-end-owed]').getAttribute('data-month-end-owed'),'1500');
 assert.equal(await page.locator('[data-month-end-families] li').count(),1);assert((await page.locator('[data-month-end-captured]').innerText()).includes('Dues captured'));
 await mkdir('screenshots/speed-ideas',{recursive:true});await page.screenshot({path:'screenshots/speed-ideas/idea-13-month-end.png',fullPage:true});
 await page.emulateMedia({media:'print'});assert.equal(await page.locator('.report-filters').evaluate(el=>getComputedStyle(el).display),'none');
 assert.equal(await page.locator('.owner-month-end-sheet').evaluate(el=>getComputedStyle(el).display),'grid');
 const pdf=await page.pdf({format:'A4',printBackground:true});assert(pdf.length>5000,'printable PDF is generated');
 const document=getDocument({data:new Uint8Array(pdf)});assert.equal((await document.promise).numPages,1,'owner summary fits one A4 page');await document.destroy();
 await page.emulateMedia({media:'screen'});await page.goto(`${origin}/bn/admin/reports/month-end`,{waitUntil:'networkidle',timeout:180000});
 await page.locator('[data-owner-month-end]').waitFor({state:'visible'});
 assert.equal(await page.locator('[data-month-end-owed]').getAttribute('data-month-end-owed'),'1500','Bangla page uses same saved record');
 await context.close();console.log('Owner month-end browser: guarded report, default previous month, profit/monthly cash, explicit missing snapshot, saved family and print layout in English and Bangla.');
 }catch(error){console.error('Owner month-end browser failed:',error,'server:',logs);throw error}
 finally{await browser.close();if(server){server.kill('SIGTERM');await new Promise<void>(resolve=>{server!.once('exit',resolve);setTimeout(resolve,3000).unref()})}await mongoose.disconnect();await mongo?.stop()}}
main().catch(()=>{process.exitCode=1});
