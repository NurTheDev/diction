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
import {dhakaDay} from '../src/lib/admin/today';
import {loadDailyReport} from '../src/lib/reports/collections-data';
import {daySheetReceipts} from '../src/lib/reports/day-sheet';
async function port():Promise<number>{return new Promise((resolve,reject)=>{const s=createServer();s.once('error',reject);s.listen(0,'127.0.0.1',()=>{const a=s.address();if(!a||typeof a==='string')return reject(Error('NO_PORT'));s.close(()=>resolve(a.port))})})}
async function main(){
  const browser=await chromium.launch();let mongo:MongoMemoryReplSet|undefined,server:ChildProcess|undefined,logs='';
  try{
    mongo=await MongoMemoryReplSet.create({replSet:{count:1}});const uri=mongo.getUri();await mongoose.connect(uri,{dbName:'dictioncoaching_test'});
    const day=dhakaDay(),ym={year:Number(day.slice(0,4)),month:Number(day.slice(5,7))},uid=randomBytes(5).toString('hex'),password='Test-Only-Sheet-2026!';
    const admin=await User.create({name:'Cashier A',email:`sheet-${uid}@example.test`,passwordHash:await bcrypt.hash(password,12),role:'superadmin',active:true});
    const second=await User.create({name:'Cashier B',email:`sheet-second-${uid}@example.test`,passwordHash:'x',role:'staff',active:true});
    const group=await CenterClassGroup.create({name:{bn:'হিসাব শ্রেণি',en:'Sheet class'},academicYear:ym.year});
    const make=async(name:string)=>CenterStudent.create({studentId:`SHEET-${uid}-${name}`,name:{bn:name,en:name},classGroup:group._id,startMonth:ym,feeHistory:[{effectiveFrom:ym,amount:1000}]});
    const a=await make('A'),b=await make('B');
    const payment=async(student:mongoose.Types.ObjectId,groupId:string,type:string,amount:number,discount=0,operator=admin._id,status='valid')=>CenterPayment.create({student,classGroupAtPayment:group._id,receivedBy:operator,type,academicYear:ym.year,month:type==='monthly'?ym.month:undefined,otherLabel:type==='other'?'Books':undefined,amount,discount,receiptNo:'41',paidOn:day,groupId,status});
    await payment(a._id,'one-receipt','monthly',1000,200);await payment(a._id,'one-receipt','other',300);
    await payment(b._id,'other-student','monthly',500);await payment(a._id,'other-operator','monthly',700,0,second._id);
    await payment(a._id,'void-receipt','monthly',900,0,admin._id,'void');
    const report=await loadDailyReport({date:day,operatorId:String(admin._id),locale:'en'});
    const summary=daySheetReceipts(report.breakdown.rows);
    assert.equal(summary.receipts.length,2);assert.equal(summary.total,1600);
    assert.deepEqual(summary.receipts.map(r=>r.amount),[1100,500]);
    const origin=`http://127.0.0.1:${await port()}`;
    server=spawn('./node_modules/.bin/next',['start','-H','127.0.0.1','-p',new URL(origin).port],{env:{...process.env,MONGODB_URI:uri,NEXTAUTH_SECRET:randomBytes(32).toString('base64'),NEXTAUTH_URL:origin,AUTH_URL:origin,AUTH_TRUST_HOST:'true',CENTER_DATA_MODE:'test',PREVIEW_WITHOUT_SERVICES:'0'},stdio:['ignore','pipe','pipe']});
    server.stdout?.on('data',b=>logs=(logs+b.toString()).slice(-2500));server.stderr?.on('data',b=>logs=(logs+b.toString()).slice(-2500));
    await new Promise<void>((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('STARTUP_TIMEOUT')),60000);const ready=(b:Buffer)=>{if(b.toString().includes('Ready in')){clearTimeout(timer);resolve()}};server!.stdout!.on('data',ready);server!.stderr!.on('data',ready);server!.once('exit',()=>reject(Error('SERVER_EXITED')))});
    const cookies=new Map<string,string>();async function req(path:string,init:RequestInit={}){const headers=new Headers(init.headers);if(cookies.size)headers.set('cookie',[...cookies].map(([k,v])=>`${k}=${v}`).join('; '));const r=await fetch(origin+path,{...init,headers,redirect:'manual'});for(const c of r.headers.getSetCookie()){const pair=c.split(';')[0],i=pair.indexOf('=');if(i>0)cookies.set(pair.slice(0,i),pair.slice(i+1))}return r}
    const csrf=await (await req('/api/auth/csrf')).json() as {csrfToken:string};
    const auth=await req('/api/auth/callback/credentials',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded',origin},body:new URLSearchParams({csrfToken:csrf.csrfToken,identifier:String(admin.email),password,callbackUrl:origin+'/en/admin/reports/daily'})});assert([200,302,303].includes(auth.status));
    const ctx=await browser.newContext();await ctx.addCookies([...cookies].map(([name,value])=>({name,value,url:origin})));await ctx.addCookies([{name:`diction_digits_${admin._id}`,value:'en',url:origin}]);
    const page=await ctx.newPage();page.setDefaultTimeout(45000);
    await page.goto(`${origin}/en/admin/reports/daily?date=${day}&operator=${admin._id}`,{waitUntil:'networkidle'});
    assert.equal(await page.locator('[data-day-sheet-receipt]').count(),2,'One row per receipt/student, not per payment line');
    assert((await page.locator('[data-day-sheet-total]').innerText()).includes('1,600'),'Drawer total uses net valid receipts, not gross fee');
    assert((await page.locator('[data-day-sheet] header').innerText()).includes('Cashier A'),'Printed scope names operator');
    await page.evaluate(()=>{(window as Window & {__printed?:boolean}).print=()=>{(window as Window & {__printed?:boolean}).__printed=true}});
    await page.locator('[data-print-day-sheet]').click();
    await page.waitForFunction(()=>document.body.classList.contains('print-day-sheet')&&(window as Window & {__printed?:boolean}).__printed===true);
    await page.emulateMedia({media:'print'});
    assert.equal(await page.locator('.day-sheet').evaluate(el=>getComputedStyle(el).display),'block');
    assert.equal(await page.locator('.daily-sheet').evaluate(el=>getComputedStyle(el).display),'none','Detailed lines not printed twice');
    await mkdir('screenshots/speed-ideas',{recursive:true});
    await page.screenshot({path:'screenshots/speed-ideas/idea-10-day-sheet.png',fullPage:true});
    await ctx.close();console.log('Day sheet browser passed: valid net cash, two receipts from three lines, shared number separate, operator scope, one-click A4 print.');
  }catch(e){console.error('Day sheet browser failed:',e,'server:',logs);throw e}
  finally{await browser.close();if(server){server.kill('SIGTERM');await new Promise<void>(resolve=>{server!.once('exit',resolve);setTimeout(resolve,3000).unref()})}await mongoose.disconnect();await mongo?.stop()}
}
main().catch(()=>{process.exitCode=1});
