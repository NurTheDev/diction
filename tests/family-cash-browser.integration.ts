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
import {CenterClassGroup,CenterStudent,CenterPayment,CenterSettings} from '../src/models/CenterRecords';
import {dhakaCalendar} from '../src/lib/center/month-status';
async function port():Promise<number>{return new Promise((resolve,reject)=>{const s=createServer();s.once('error',reject);s.listen(0,'127.0.0.1',()=>{const a=s.address();if(!a||typeof a==='string')return reject(Error('NO_PORT'));s.close(()=>resolve(a.port))})})}
async function main(){const browser=await chromium.launch();let mongo:MongoMemoryReplSet|undefined,server:ChildProcess|undefined,logs='';try{
 mongo=await MongoMemoryReplSet.create({replSet:{count:1}});const uri=mongo.getUri();await mongoose.connect(uri,{dbName:'dictioncoaching_test'});
 const d=dhakaCalendar(new Date()),idx=d.year*12+d.month-1,start={year:Math.floor((idx-2)/12),month:(idx-2)%12+1},day=`${d.year}-${String(d.month).padStart(2,'0')}-${String(d.day).padStart(2,'0')}`;
 const uid=randomBytes(5).toString('hex'),password='Test-Only-Family-2026!';const admin=await User.create({name:'Cashier',email:`family-${uid}@example.test`,passwordHash:await bcrypt.hash(password,12),role:'superadmin',active:true});
 const group=await CenterClassGroup.create({name:{bn:'পারিবারিক শ্রেণি',en:'Family class'},academicYear:d.year,active:true});
 await CenterSettings.updateOne({key:'main'},{$set:{siblingDiscountPercent:10}},{upsert:true});
 const make=async(name:string,status='active')=>CenterStudent.create({studentId:`FC-${uid}-${name}`,name:{bn:name,en:name},guardianPhone:'01711000999',guardianName:'Guardian',classGroup:group._id,admissionDate:day,startMonth:start,feeHistory:[{effectiveFrom:start,amount:1000}],status});
 const a=await make('Child A'),b=await make('Child B');await make('Child Held','on_hold');
 const origin=`http://127.0.0.1:${await port()}`;
 server=spawn('./node_modules/.bin/next',['start','-H','127.0.0.1','-p',new URL(origin).port],{env:{...process.env,MONGODB_URI:uri,NEXTAUTH_SECRET:randomBytes(32).toString('base64'),NEXTAUTH_URL:origin,AUTH_URL:origin,AUTH_TRUST_HOST:'true',CENTER_DATA_MODE:'test',PREVIEW_WITHOUT_SERVICES:'0'},stdio:['ignore','pipe','pipe']});
 server.stdout?.on('data',b=>logs=(logs+b.toString()).slice(-3000));server.stderr?.on('data',b=>logs=(logs+b.toString()).slice(-3000));
 await new Promise<void>((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('STARTUP_TIMEOUT')),60000);const ready=(b:Buffer)=>{if(b.toString().includes('Ready in')){clearTimeout(timer);resolve()}};server!.stdout!.on('data',ready);server!.stderr!.on('data',ready);server!.once('exit',()=>reject(Error('SERVER_EXITED')))});
 const cookies=new Map<string,string>();async function req(path:string,init:RequestInit={}){const headers=new Headers(init.headers);if(cookies.size)headers.set('cookie',[...cookies].map(([k,v])=>`${k}=${v}`).join('; '));const r=await fetch(origin+path,{...init,headers,redirect:'manual'});for(const c of r.headers.getSetCookie()){const pair=c.split(';')[0],i=pair.indexOf('=');if(i>0)cookies.set(pair.slice(0,i),pair.slice(i+1))}return r}
 const csrf=await (await req('/api/auth/csrf')).json() as {csrfToken:string};const auth=await req('/api/auth/callback/credentials',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded',origin},body:new URLSearchParams({csrfToken:csrf.csrfToken,identifier:String(admin.email),password,callbackUrl:origin+'/en/admin/students/collect'})});assert([200,302,303].includes(auth.status));
 const ctx=await browser.newContext();await ctx.addCookies([...cookies].map(([name,value])=>({name,value,url:origin})));const page=await ctx.newPage();page.setDefaultTimeout(45000);
 await page.goto(`${origin}/en/admin/students/collect?student=${a._id}`,{waitUntil:'networkidle'});
 await page.getByRole('button',{name:'Collect for family'}).click();
 await page.locator('[data-family-collection] button[aria-expanded]').click();
 const panel=page.locator('[data-family-collection]');await panel.getByText('Child A', {exact:false}).first().waitFor();
 assert.equal(await panel.locator('fieldset.family-child').count(),2,'held student excluded');
 await panel.getByRole('button',{name:/Use 10% sibling suggestion/}).first().click();
 await panel.locator('input[inputmode="numeric"]').last().fill('707');
 await panel.getByRole('button',{name:/Save family payment/}).click();
 await panel.locator('[data-family-saved]').waitFor();
 const docs=await CenterPayment.find({receiptNo:'707',status:'valid'}).lean<{student:mongoose.Types.ObjectId;amount:number;discount:number;groupId:string}[]>();
 assert(docs.length>=2,'one save writes both children');assert.equal(new Set(docs.map(x=>String(x.student))).size,2);assert.equal(new Set(docs.map(x=>x.groupId)).size,1,'one transaction group');
 assert(docs.some(x=>x.discount>0),'opt-in suggestion applied to one child');
 const code=(await panel.locator('[data-family-saved]').innerText()).match(/Check code\s+([A-Z0-9-]+)/)?.[1];assert(code,'combined receipt has a verification code');
 const verify=await ctx.newPage();await verify.goto(`${origin}/en/verify?receipt=707&code=${code}`);assert.equal(await verify.locator('[data-verify="genuine"]').count(),1);assert((await verify.locator('[data-verify="genuine"]').innerText()).includes('2 students'),'public verification is a family receipt, not just the first child');await verify.close();
 await page.emulateMedia({media:'print'});assert.equal(await panel.locator('[data-family-print]').evaluate(el=>getComputedStyle(el).visibility),'visible');
 await mkdir('screenshots/speed-ideas',{recursive:true});await page.screenshot({path:'screenshots/speed-ideas/idea-1-family-receipt.png',fullPage:true});
 await page.emulateMedia({media:'screen'});page.once('dialog',d=>void d.accept('Family test reversal'));await page.locator('.daily-today .void-btn').first().click();await page.waitForFunction(()=>document.querySelectorAll('.daily-today .void-btn').length===0);assert.equal(await CenterPayment.countDocuments({receiptNo:'707',status:'void'}),docs.length,'one click voids both children');
 await ctx.close();console.log('Family browser: selected child, two active siblings, held excluded, opt-in discount, one shared receipt and printable combined slip.');
 }catch(e){console.error('Family browser failed:',e,'server:',logs);throw e}finally{await browser.close();if(server){server.kill('SIGTERM');await new Promise<void>(resolve=>{server!.once('exit',resolve);setTimeout(resolve,3000).unref()})}await mongoose.disconnect();await mongo?.stop()}}
main().catch(()=>{process.exitCode=1});
