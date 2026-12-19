import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:net';
import {spawn,type ChildProcess} from 'node:child_process';
import {mkdir} from 'node:fs/promises';
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import {chromium} from 'playwright';
import {User} from '../src/models/User';
import {CenterClassGroup,CenterPayment,CenterStudent} from '../src/models/CenterRecords';
import {dhakaCalendar} from '../src/lib/center/month-status';
import {monthAt,monthIndexOf,monthWordOf,feeInMonth} from '../src/lib/center/student-changes';
async function port(){return new Promise<number>((resolve,reject)=>{const server=createServer();server.once('error',reject);server.listen(0,'127.0.0.1',()=>{const address=server.address();if(!address||typeof address==='string')return reject(Error('NO_PORT'));server.close(()=>resolve(address.port))})})}
async function main(){
 const browser=await chromium.launch();let mongo:MongoMemoryReplSet|undefined,server:ChildProcess|undefined,logs='';
 try{
  mongo=await MongoMemoryReplSet.create({replSet:{count:1}});
  const uri=mongo.getUri();await mongoose.connect(uri,{dbName:'dictioncoaching_test'});
  const d=dhakaCalendar(new Date()),today={year:d.year,month:d.month},future=monthAt(monthIndexOf(today)+1),later=monthAt(monthIndexOf(today)+2),paidLater=monthAt(monthIndexOf(today)+3),past=monthAt(monthIndexOf(today)-2);
  const password='Class-Fee-Test-2026!',boss=await User.create({name:'Class fee owner',email:`classfee-${randomBytes(4).toString('hex')}@example.test`,passwordHash:await bcrypt.hash(password,12),role:'admin',active:true});
  const group=await CenterClassGroup.create({name:{bn:'নবম শ্রেণি',en:'Class Nine'},academicYear:d.year,active:true,monthlyFee:1000});
  const make=async(code:string,status:'active'|'on_hold'|'removed'='active',start=past,history=[{effectiveFrom:start,amount:1000}])=>CenterStudent.create({studentId:code,name:{bn:code,en:code},classGroup:group._id,guardianPhone:'01711000999',startMonth:start,feeHistory:history,status});
  const a=await make('BULK-A','active',past,[{effectiveFrom:past,amount:1000},{effectiveFrom:later,amount:1400}]);
  const b=await make('BULK-B','active',past,[{effectiveFrom:past,amount:800}]);
  const late=await make('BULK-LATE','active',later,[{effectiveFrom:later,amount:900}]);
  const held=await make('BULK-HELD','on_hold');const removed=await make('BULK-REMOVED','removed');
  const origin=`http://127.0.0.1:${await port()}`;
  server=spawn('./node_modules/.bin/next',['start','-H','127.0.0.1','-p',new URL(origin).port],{env:{...process.env,MONGODB_URI:uri,NEXTAUTH_SECRET:randomBytes(32).toString('base64'),NEXTAUTH_URL:origin,AUTH_URL:origin,AUTH_TRUST_HOST:'true',CENTER_DATA_MODE:'test',PREVIEW_WITHOUT_SERVICES:'0'},stdio:['ignore','pipe','pipe']});
  server.stdout?.on('data',data=>logs=(logs+data.toString()).slice(-5000));server.stderr?.on('data',data=>logs=(logs+data.toString()).slice(-5000));
  await new Promise<void>((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('STARTUP_TIMEOUT '+logs)),60000);const ready=(data:Buffer)=>{if(data.toString().includes('Ready in')){clearTimeout(timer);resolve()}};server!.stdout!.on('data',ready);server!.stderr!.on('data',ready);server!.once('exit',()=>reject(Error('SERVER_EXITED '+logs)))});
  const cookies=new Map<string,string>();async function req(path:string,init:RequestInit={}){const headers=new Headers(init.headers);if(cookies.size)headers.set('cookie',[...cookies].map(([key,value])=>`${key}=${value}`).join('; '));const response=await fetch(origin+path,{...init,headers,redirect:'manual'});for(const cookie of response.headers.getSetCookie()){const pair=cookie.split(';')[0],split=pair.indexOf('=');if(split>0)cookies.set(pair.slice(0,split),pair.slice(split+1))}return response}
  const csrf=await (await req('/api/auth/csrf')).json() as {csrfToken:string};
  const auth=await req('/api/auth/callback/credentials',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded',origin},body:new URLSearchParams({csrfToken:csrf.csrfToken,identifier:String(boss.email),password,callbackUrl:origin+'/en/admin'})});assert([200,302,303].includes(auth.status));
  const context=await browser.newContext();await context.addCookies([...cookies].map(([name,value])=>({name,value,url:origin})).concat([{name:`diction_digits_${String(boss._id)}`,value:'en',url:origin}]));
  const page=await context.newPage();page.setDefaultTimeout(90000);
  await page.goto(`${origin}/en/admin/students/classes/${group._id}`,{waitUntil:'domcontentloaded',timeout:180000});
  const panel=page.locator('[data-class-fee-change]');await panel.locator('summary').click();
  assert.equal(await panel.locator('.center-form-grid').evaluate(el=>getComputedStyle(el).display),'grid',
    'class fee fields are arranged as controls, not inline text');
  const feeField=await panel.locator('[data-class-fee-amount]').boundingBox();
  assert.ok(feeField&&feeField.height>=44&&feeField.width>=160,
    'new monthly fee has a visible full-size input');
  const fill=async(month:string,amount:string)=>{await panel.locator('[data-class-fee-month]').fill(month);await panel.locator('[data-class-fee-amount]').fill(amount);await panel.locator('[data-class-fee-reason]').fill('Annual price review')};
  const preview=async(expectSave=true)=>{await panel.locator('[data-class-fee-preview]').click();await panel.locator('[data-class-fee-results]').waitFor();
    if(expectSave)await panel.locator('[data-class-fee-save]').waitFor()};
  const pay=async(student:typeof b,month:{year:number;month:number},receipt:string)=>CenterPayment.create({student:student._id,classGroupAtPayment:group._id,type:'monthly',academicYear:month.year,month:month.month,amount:800,receiptNo:receipt,paidOn:`${monthWordOf(today)}-01`,receivedBy:boss._id,groupId:receipt,status:'valid'});
  await pay(b,paidLater,'CF-1');
  await fill(monthWordOf(future),'1200');await preview(false);
  assert.equal(await panel.locator('[data-class-fee-student]').count(),3,'all active students, individual exception included');
  assert((await panel.locator('[data-class-fee-student="BULK-B"]').innerText()).includes('800'));
  assert((await panel.locator('[data-class-fee-student="BULK-LATE"]').innerText()).includes(monthWordOf(later)));
  assert.equal(await panel.locator('[data-class-fee-save]').count(),0,'prepaid later month blocks entire save');
  assert((await panel.locator('[data-class-fee-message]').innerText()).includes('No fees were changed'));
  await CenterPayment.deleteMany({receiptNo:'CF-1'});
  await preview();await CenterStudent.updateOne({_id:a._id},{$inc:{revision:1}});
  await panel.locator('[data-class-fee-save]').click();await panel.locator('[data-class-fee-message]').waitFor();
  assert.match(await panel.locator('[data-class-fee-message]').innerText(),/Preview again/,'a changed row must reject the save, not fail generically');
  assert.equal((await CenterStudent.findById(b._id).lean<{feeHistory:{amount:number}[]}>())?.feeHistory.length,1,'stale preview writes nothing');
  await preview();await panel.locator('[data-class-fee-save]').click();await panel.locator('[data-class-fee-message]').filter({hasText:/changed for every student/}).waitFor();
  const first=await CenterStudent.findById(a._id).lean<{feeHistory:{effectiveFrom:{year:number;month:number};amount:number;reason:string;changedAt:Date}[]}>();
  const second=await CenterStudent.findById(b._id).lean<{feeHistory:{effectiveFrom:{year:number;month:number};amount:number}[]}>();
  const third=await CenterStudent.findById(late._id).lean<{feeHistory:{effectiveFrom:{year:number;month:number};amount:number}[]}>();
  assert(first&&second&&third);
  assert.equal(first.feeHistory.length,2,'later planned steps are replaced');
  assert.equal(feeInMonth(first.feeHistory,past),1000,'old months unchanged');assert.equal(feeInMonth(first.feeHistory,paidLater),1200);
  assert.equal(feeInMonth(second.feeHistory,future),1200,'individual exception overwritten');
  assert.equal(third.feeHistory.length,1);assert.equal(feeInMonth(third.feeHistory,later),1200,'later start uses enrolment month');
  assert(first.feeHistory[1].changedAt&&first.feeHistory[1].reason==='Annual price review');
  assert.equal((await CenterStudent.findById(held._id).lean<{feeHistory:{amount:number}[]}>())?.feeHistory[0].amount,1000);
  assert.equal((await CenterStudent.findById(removed._id).lean<{feeHistory:{amount:number}[]}>())?.feeHistory[0].amount,1000);
  assert.equal((await CenterClassGroup.findById(group._id).lean<{monthlyFee:number}>())?.monthlyFee,1000,'future change leaves enrolment preset untouched');
  // Re-open after server refresh. A new payment after preview must prevent the second save too.
  await page.goto(`${origin}/en/admin/students/classes/${group._id}`,{waitUntil:'domcontentloaded'});await panel.locator('summary').click();
  await fill(monthWordOf(today),'1100');await preview();await pay(b,today,'CF-2');
  await panel.locator('[data-class-fee-save]').click();await panel.locator('[data-class-fee-message]').filter({hasText:/No fees were changed/}).waitFor();
  assert.equal((await CenterClassGroup.findById(group._id).lean<{monthlyFee:number}>())?.monthlyFee,1000);
  await CenterPayment.deleteMany({receiptNo:'CF-2'});
  await preview();await panel.locator('[data-class-fee-save]').click();await panel.locator('[data-class-fee-message]').filter({hasText:/changed for every student/}).waitFor();
  assert.equal((await CenterClassGroup.findById(group._id).lean<{monthlyFee:number}>())?.monthlyFee,1100,'current-month change updates enrolment preset');
  assert.equal((await CenterStudent.findById(a._id).lean<{feeHistory:{amount:number}[]}>())?.feeHistory.length,2,'current change replaces previous future plan');
  await mkdir('screenshots/speed-ideas',{recursive:true});await page.screenshot({path:'screenshots/speed-ideas/idea-9-class-fee.png',fullPage:true});
  await context.close();console.log('Class fee browser: paid future blocker, 3 active only, individual overrides, later starters, stale preview, atomic save, future plans and current/future class preset.');
 }catch(error){console.error('Class fee browser failed:',error,'server:',logs);throw error}
 finally{await browser.close();if(server){server.kill('SIGTERM');await new Promise<void>(resolve=>{server!.once('exit',resolve);setTimeout(resolve,3000).unref()})}await mongoose.disconnect();await mongo?.stop()}
}
main().catch(()=>{process.exitCode=1});
