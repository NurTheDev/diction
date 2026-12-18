/** Disposable authenticated UI proof of #3: per-class admin and permission-scoped teacher checklist. */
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
import {CenterClassGroup,CenterStudent,CenterPayment} from '../src/models/CenterRecords';
import {dhakaCalendar} from '../src/lib/center/month-status';
const random=()=>randomBytes(6).toString('hex');
async function port():Promise<number>{return new Promise((resolve,reject)=>{const sock=createServer();sock.once('error',reject);sock.listen(0,'127.0.0.1',()=>{const addr=sock.address();if(!addr||typeof addr==='string')return reject(Error('NO_PORT'));sock.close(()=>resolve(addr.port))})})}
async function main(){
  const browser=await chromium.launch();let mongo:MongoMemoryReplSet|undefined,server:ChildProcess|undefined,logs='';
  try{
    mongo=await MongoMemoryReplSet.create({replSet:{count:1}});
    const uri=mongo.getUri();await mongoose.connect(uri,{dbName:'dictioncoaching_test'});
    const today=dhakaCalendar(new Date()),prior=today.month===1?{year:today.year-1,month:12}:{year:today.year,month:today.month-1};
    const hash=await bcrypt.hash('Test-Only-Month-2026!',12);
    const admin=await User.create({name:'Test admin',email:`admin-${random()}@example.test`,passwordHash:hash,role:'superadmin',active:true});
    const teacher=await User.create({name:'Test teacher',email:`teacher-${random()}@example.test`,passwordHash:hash,role:'teacher',featurePermissions:{payments:'read'},active:true});
    const denied=await User.create({name:'Test denied',email:`denied-${random()}@example.test`,passwordHash:hash,role:'teacher',active:true});
    const group=await CenterClassGroup.create({name:{bn:'শ্রেণি ক',en:'Class A'},academicYear:today.year,teachers:[teacher._id,denied._id]});
    const other=await CenterClassGroup.create({name:{bn:'শ্রেণি খ',en:'Class B'},academicYear:today.year});
    const create=async(name:string,classGroup:mongoose.Types.ObjectId)=>CenterStudent.create({studentId:`CHECK-${random()}`,name:{bn:name,en:name},classGroup,startMonth:prior,feeHistory:[{effectiveFrom:prior,amount:1000}],status:'active'});
    const a=await create('Due student',group._id),b=await create('Partial student',group._id),c=await create('Settled student',group._id),foreign=await create('Other class student',other._id);
    const payment=async(student:mongoose.Types.ObjectId,month:number,year:number,amount:number)=>CenterPayment.create({student,classGroupAtPayment:group._id,receivedBy:admin._id,groupId:'month-browser',type:'monthly',academicYear:year,month,amount,receiptNo:`CHECK-${random()}`,paidOn:`${year}-${String(month).padStart(2,'0')}-05`});
    await payment(a._id,prior.month,prior.year,1000);await payment(b._id,today.month,today.year,400);await payment(c._id,today.month,today.year,1000);
    const origin=`http://127.0.0.1:${await port()}`;
    server=spawn('./node_modules/.bin/next',['start','-H','127.0.0.1','-p',new URL(origin).port],{env:{...process.env,MONGODB_URI:uri,NEXTAUTH_SECRET:randomBytes(32).toString('base64'),NEXTAUTH_URL:origin,AUTH_URL:origin,AUTH_TRUST_HOST:'true',CENTER_DATA_MODE:'test',PREVIEW_WITHOUT_SERVICES:'0'},stdio:['ignore','pipe','pipe']});
    server.stdout?.on('data',b=>logs=(logs+b.toString()).slice(-2500));server.stderr?.on('data',b=>logs=(logs+b.toString()).slice(-2500));
    await new Promise<void>((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('STARTUP_TIMEOUT')),60000);const ready=(b:Buffer)=>{if(b.toString().includes('Ready in')){clearTimeout(timer);resolve()}};server!.stdout!.on('data',ready);server!.stderr!.on('data',ready);server!.once('exit',()=>reject(Error('SERVER_EXITED')))});
    async function context(email:string){
      const cookies=new Map<string,string>();
      async function req(path:string,init:RequestInit={}){const headers=new Headers(init.headers);if(cookies.size)headers.set('cookie',[...cookies].map(([key,value])=>`${key}=${value}`).join('; '));const res=await fetch(origin+path,{...init,headers,redirect:'manual'});for(const cookie of res.headers.getSetCookie()){const pair=cookie.split(';')[0],i=pair.indexOf('=');if(i>0)cookies.set(pair.slice(0,i),pair.slice(i+1))}return res}
      const csrf=await (await req('/api/auth/csrf')).json() as {csrfToken:string};
      const auth=await req('/api/auth/callback/credentials',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded',origin},body:new URLSearchParams({csrfToken:csrf.csrfToken,identifier:email,password:'Test-Only-Month-2026!',callbackUrl:origin+'/en/teacher/records'})});
      assert([200,302,303].includes(auth.status),'Login failed');
      const ctx=await browser.newContext();await ctx.addCookies([...cookies].map(([name,value])=>({name,value,url:origin})));return ctx;
    }
    const adminCtx=await context(String(admin.email)),page=await adminCtx.newPage();page.setDefaultTimeout(45000);
    await page.goto(`${origin}/en/admin/students/dues?class=${group._id}&view=month`,{waitUntil:'networkidle'});
    assert.equal(await page.locator('[data-month-unpaid-student]').count(),2);
    assert((await page.locator('[data-month-unpaid]').innerText()).includes('Partial student'));
    assert(!(await page.locator('[data-month-unpaid]').innerText()).includes('Settled student'));
    assert.equal(await page.locator('.mu-box').count(),2);
    await mkdir('screenshots/speed-ideas',{recursive:true});
    await page.setViewportSize({width:1440,height:900});await page.screenshot({path:'screenshots/speed-ideas/idea-03-desktop.png',fullPage:true});
    await page.setViewportSize({width:360,height:800});await page.screenshot({path:'screenshots/speed-ideas/idea-03-phone.png',fullPage:true});
    await page.emulateMedia({media:'print'});await page.screenshot({path:'screenshots/speed-ideas/idea-03-print.png',fullPage:true});
    await adminCtx.close();
    const teacherCtx=await context(String(teacher.email)),teacherPage=await teacherCtx.newPage();
    await teacherPage.goto(`${origin}/en/teacher/monthly-unpaid?class=${group._id}`,{waitUntil:'networkidle'});
    assert.equal(await teacherPage.locator('[data-month-unpaid-student]').count(),2,'Authorized teacher sees assigned class');
    await teacherPage.goto(`${origin}/en/teacher/monthly-unpaid?class=${other._id}`,{waitUntil:'networkidle'});
    assert.equal(await teacherPage.locator('[data-month-unpaid-student]').count(),0,'Other class cannot be selected by URL');
    assert(!(await teacherPage.locator('body').innerText()).includes(foreign.name.en),'Other class student must not leak');
    await teacherCtx.close();
    const deniedCtx=await context(String(denied.email)),deniedPage=await deniedCtx.newPage();
    await deniedPage.goto(`${origin}/en/teacher/monthly-unpaid?class=${group._id}`,{waitUntil:'networkidle'});
    assert.equal(await deniedPage.locator('[data-month-unpaid]').count(),0,'Assigned teacher without payment read cannot see list');
    await deniedCtx.close();
    console.log('Current-month browser passed: admin, partial balance, paper boxes, authorized and denied teacher, cross-class isolation.');
  }catch(e){console.error('Current-month browser failed:',e,'Server:',logs);throw e}
  finally{await browser.close();if(server){server.kill('SIGTERM');await new Promise<void>(resolve=>{server!.once('exit',resolve);setTimeout(resolve,3000).unref()})}await mongoose.disconnect();await mongo?.stop()}
}
main().catch(()=>{process.exitCode=1});
