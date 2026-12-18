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
import {CenterClassGroup,CenterStudent,CenterPayment,CenterCashBatch} from '../src/models/CenterRecords';
import {dhakaCalendar} from '../src/lib/center/month-status';
async function port(){return new Promise<number>((resolve,reject)=>{const s=createServer();s.once('error',reject);s.listen(0,'127.0.0.1',()=>{const a=s.address();if(!a||typeof a==='string')return reject(Error('NO_PORT'));s.close(()=>resolve(a.port))})})}
async function main(){const browser=await chromium.launch();let mongo:MongoMemoryReplSet|undefined,server:ChildProcess|undefined,logs='';
 try{mongo=await MongoMemoryReplSet.create({replSet:{count:1}});const uri=mongo.getUri();await mongoose.connect(uri,{dbName:'dictioncoaching_test'});
  const d=dhakaCalendar(new Date()),day=`${d.year}-${String(d.month).padStart(2,'0')}-${String(d.day).padStart(2,'0')}`,password='Test-Only-Ahead-2026!';
  const admin=await User.create({name:'Advance collector',email:`ahead-${randomBytes(4).toString('hex')}@example.test`,passwordHash:await bcrypt.hash(password,12),role:'superadmin',active:true});
  const group=await CenterClassGroup.create({name:{bn:'আগাম শ্রেণি',en:'Advance class'},academicYear:d.year,active:true,monthlyFee:1000});
  const hold=d.month+1<=12&&d.month+2<=12?[{start:{year:d.year,month:d.month+2},end:{year:d.year,month:d.month+2},reason:'Test scheduled hold',recordedBy:admin._id}]:[];
  const student=await CenterStudent.create({studentId:`AHEAD-${randomBytes(4).toString('hex')}`,name:{bn:'আগাম শিক্ষার্থী',en:'Advance student'},classGroup:group._id,guardianPhone:'',startMonth:{year:d.year,month:1},feeHistory:[{effectiveFrom:{year:d.year,month:1},amount:1000}],holds:hold,status:'active'});
  if(d.month<12)await CenterPayment.create({student:student._id,classGroupAtPayment:group._id,type:'monthly',academicYear:d.year,month:d.month+1,amount:400,receiptNo:'601',paidOn:day,receivedBy:admin._id,groupId:'seed-partial',status:'valid'});
  const origin=`http://127.0.0.1:${await port()}`;
  server=spawn('./node_modules/.bin/next',['start','-H','127.0.0.1','-p',new URL(origin).port],{env:{...process.env,MONGODB_URI:uri,NEXTAUTH_SECRET:randomBytes(32).toString('base64'),NEXTAUTH_URL:origin,AUTH_URL:origin,AUTH_TRUST_HOST:'true',CENTER_DATA_MODE:'test',PREVIEW_WITHOUT_SERVICES:'0'},stdio:['ignore','pipe','pipe']});
  server.stdout?.on('data',b=>logs=(logs+b.toString()).slice(-4000));server.stderr?.on('data',b=>logs=(logs+b.toString()).slice(-4000));
  await new Promise<void>((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('STARTUP_TIMEOUT '+logs)),60000);const ready=(b:Buffer)=>{if(b.toString().includes('Ready in')){clearTimeout(timer);resolve()}};server!.stdout!.on('data',ready);server!.stderr!.on('data',ready);server!.once('exit',()=>reject(Error('SERVER_EXITED '+logs)))});
  const cookies=new Map<string,string>();async function req(path:string,init:RequestInit={}){const headers=new Headers(init.headers);if(cookies.size)headers.set('cookie',[...cookies].map(([k,v])=>`${k}=${v}`).join('; '));const response=await fetch(origin+path,{...init,headers,redirect:'manual'});for(const c of response.headers.getSetCookie()){const pair=c.split(';')[0],i=pair.indexOf('=');if(i>0)cookies.set(pair.slice(0,i),pair.slice(i+1))}return response}
  const csrf=await (await req('/api/auth/csrf')).json() as {csrfToken:string};const auth=await req('/api/auth/callback/credentials',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded',origin},body:new URLSearchParams({csrfToken:csrf.csrfToken,identifier:String(admin.email),password,callbackUrl:origin+'/en/admin/students/collect'})});assert([200,302,303].includes(auth.status));
  const context=await browser.newContext();await context.addCookies([...cookies].map(([name,value])=>({name,value,url:origin})));
  const page=await context.newPage();page.setDefaultTimeout(60000);await page.goto(`${origin}/en/admin/students/collect?student=${student._id}`,{waitUntil:'networkidle',timeout:180000});
  const ahead=page.locator('[data-pay-ahead]');await ahead.waitFor();assert((await ahead.innerText()).includes('Pay ahead'));
  await mkdir('screenshots/speed-ideas',{recursive:true});
  if(d.month===12){
    assert.equal(await ahead.locator('button:not([disabled])').count(),0,'no next month may be put in a December receipt');
    assert((await ahead.locator('[data-pay-ahead-empty]').innerText()).includes('No unpaid future months'));
  }else{
    await ahead.locator('[data-pay-ahead-count="2"]').click();
    const first=page.locator('.daily-chips .chip-selected');await first.filter({hasText:/600/}).waitFor();
    assert((await first.allTextContents()).join(' ').includes('600'),'partly paid future month uses remaining balance');
    assert.equal(await CenterCashBatch.countDocuments(),0,'chip only fills a draft');
    const chipCount=await first.count();assert.equal(chipCount,d.month<=9?2:1,'held month is skipped; December caps the count');
    await page.locator('.daily-payment-details input').first().fill('700');await page.locator('.daily-save').click();
    await page.locator('[data-receipt-code]').waitFor();
    const paid=await CenterPayment.find({student:student._id,receiptNo:'700',status:'valid'}).select('academicYear month amount').lean<{academicYear:number;month:number;amount:number}[]>();
    assert.equal(paid.length,chipCount);assert(paid.every(x=>x.academicYear===d.year));assert(paid.some(x=>x.month===d.month+1&&x.amount===600));
    assert.equal(await CenterCashBatch.countDocuments({receiptNo:'700'}),1,'one receipt covers selected months');
  }
  await page.screenshot({path:'screenshots/speed-ideas/idea-11-pay-ahead.png',fullPage:true});await context.close();
  console.log('Pay ahead browser: current-year-only chips, partial remaining balance, skipped held months, December cutoff, draft without charge and normal one-year receipt.');
 }catch(error){console.error('Pay ahead browser failed:',error,'server:',logs);throw error}
 finally{await browser.close();if(server){server.kill('SIGTERM');await new Promise<void>(resolve=>{server!.once('exit',resolve);setTimeout(resolve,3000).unref()})}await mongoose.disconnect();await mongo?.stop()}}
main().catch(()=>{process.exitCode=1});
