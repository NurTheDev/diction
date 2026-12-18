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
import {monthAt,monthIndexOf,monthWordOf} from '../src/lib/center/student-changes';
async function port(){return new Promise<number>((resolve,reject)=>{const s=createServer();s.once('error',reject);s.listen(0,'127.0.0.1',()=>{const a=s.address();if(!a||typeof a==='string')return reject(Error('NO_PORT'));s.close(()=>resolve(a.port))})})}
async function main(){const browser=await chromium.launch();let mongo:MongoMemoryReplSet|undefined,server:ChildProcess|undefined,logs='';
 try{mongo=await MongoMemoryReplSet.create({replSet:{count:1}});const uri=mongo.getUri();await mongoose.connect(uri,{dbName:'dictioncoaching_test'});
 const d=dhakaCalendar(new Date()),current={year:d.year,month:d.month},older=monthAt(monthIndexOf(current)-2),prior=monthAt(monthIndexOf(current)-1),day=`${d.year}-${String(d.month).padStart(2,'0')}-${String(d.day).padStart(2,'0')}`,password='Test-Only-Partial-2026!';
 const admin=await User.create({name:'Partial checker',email:`partial-${randomBytes(4).toString('hex')}@example.test`,passwordHash:await bcrypt.hash(password,12),role:'superadmin',active:true});
 const classA=await CenterClassGroup.create({name:{bn:'প্রথম',en:'First class'},academicYear:d.year,active:true,monthlyFee:1000});
 const classB=await CenterClassGroup.create({name:{bn:'দ্বিতীয়',en:'Second class'},academicYear:d.year,active:true,monthlyFee:1000});
 const make=async(code:string,group:typeof classA,start=older)=>CenterStudent.create({studentId:code,name:{bn:code,en:code},classGroup:group._id,guardianPhone:'01711000999',startMonth:start,feeHistory:[{effectiveFrom:start,amount:1000}],status:'active'});
 const a=await make('PARTIAL-A',classA),c=await make('PARTIAL-C',classA,prior),b=await make('FULLY-UNPAID-B',classA,monthAt(monthIndexOf(current)-16)),other=await make('PARTIAL-OTHER',classB);
 const pay=async(student:typeof a,month:typeof older,amount:number,receipt:string,status='valid')=>CenterPayment.create({student:student._id,classGroupAtPayment:student.classGroup,type:'monthly',academicYear:month.year,month:month.month,amount,receiptNo:receipt,paidOn:day,receivedBy:admin._id,groupId:receipt,status});
 await pay(a,older,400,'PAR-1');await pay(c,prior,200,'PAR-2');await pay(other,older,700,'PAR-3');await pay(b,older,300,'VOID-1','void');
 const origin=`http://127.0.0.1:${await port()}`;
 server=spawn('./node_modules/.bin/next',['start','-H','127.0.0.1','-p',new URL(origin).port],{env:{...process.env,MONGODB_URI:uri,NEXTAUTH_SECRET:randomBytes(32).toString('base64'),NEXTAUTH_URL:origin,AUTH_URL:origin,AUTH_TRUST_HOST:'true',CENTER_DATA_MODE:'test',PREVIEW_WITHOUT_SERVICES:'0'},stdio:['ignore','pipe','pipe']});
 server.stdout?.on('data',data=>logs=(logs+data.toString()).slice(-4000));server.stderr?.on('data',data=>logs=(logs+data.toString()).slice(-4000));
 await new Promise<void>((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('STARTUP_TIMEOUT '+logs)),60000);const ready=(data:Buffer)=>{if(data.toString().includes('Ready in')){clearTimeout(timer);resolve()}};server!.stdout!.on('data',ready);server!.stderr!.on('data',ready);server!.once('exit',()=>reject(Error('SERVER_EXITED '+logs)))});
 const cookies=new Map<string,string>();async function req(path:string,init:RequestInit={}){const headers=new Headers(init.headers);if(cookies.size)headers.set('cookie',[...cookies].map(([k,v])=>`${k}=${v}`).join('; '));const response=await fetch(origin+path,{...init,headers,redirect:'manual'});for(const c of response.headers.getSetCookie()){const pair=c.split(';')[0],i=pair.indexOf('=');if(i>0)cookies.set(pair.slice(0,i),pair.slice(i+1))}return response}
 const csrf=await (await req('/api/auth/csrf')).json() as {csrfToken:string};const auth=await req('/api/auth/callback/credentials',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded',origin},body:new URLSearchParams({csrfToken:csrf.csrfToken,identifier:String(admin.email),password,callbackUrl:origin+'/en/admin/students/dues'})});assert([200,302,303].includes(auth.status));
 const context=await browser.newContext();await context.addCookies([...cookies].map(([name,value])=>({name,value,url:origin})));
 const page=await context.newPage();page.setDefaultTimeout(90000);
 const open=async(url:string)=>{await page.goto(origin+url,{waitUntil:'domcontentloaded',timeout:180000});await page.locator('[data-dues-table]').waitFor()};
 const order=async()=>page.locator('[data-dues-row]').evaluateAll(rows=>rows.map(r=>({id:r.getAttribute('data-dues-row'),partial:!!r.querySelector('[data-partly-paid]'),total:Number(r.querySelector('[data-dues-total]')?.getAttribute('data-dues-total'))})));
 await open('/en/admin/students/dues');const all=await order();
 assert.equal(all.length,4);assert(all.slice(0,3).every(r=>r.partial)&&!all[3].partial,'partly paid students sort above a much larger fully unpaid balance');
 assert(all.slice(0,3).every((r,i,arr)=>i===0||arr[i-1].total>=r.total),'partial group keeps total-descending order');
 assert.equal(all[3].id,String(b._id));
 assert((await page.locator(`[data-dues-row="${a._id}"] [data-partly-paid]`).getAttribute('title'))?.length,'badge identifies the affected month');
 await open(`/en/admin/students/dues?class=${classA._id}`);const selected=await order();
 assert.deepEqual(selected.map(r=>r.id),[String(a._id),String(c._id),String(b._id)],'selected class also prioritizes partials by remaining total');
 await mkdir('screenshots/speed-ideas',{recursive:true});await page.screenshot({path:'screenshots/speed-ideas/idea-12-partly-paid.png',fullPage:true});
 await context.close();console.log(`Partly paid browser: live valid receipts (void ignored), old owed month ${monthWordOf(older)}, class and centre ordering, badge and month tooltip.`);
 }catch(error){console.error('Partial dues browser failed:',error,'server:',logs);throw error}
 finally{await browser.close();if(server){server.kill('SIGTERM');await new Promise<void>(resolve=>{server!.once('exit',resolve);setTimeout(resolve,3000).unref()})}await mongoose.disconnect();await mongo?.stop()}}
main().catch(()=>{process.exitCode=1});
