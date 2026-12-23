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
import {CenterClassGroup,CenterStudent,CenterExam,CenterExamResult} from '../src/models/CenterRecords';
async function port():Promise<number>{return new Promise((resolve,reject)=>{const s=createServer();s.once('error',reject);s.listen(0,'127.0.0.1',()=>{const a=s.address();if(!a||typeof a==='string')return reject(Error('NO_PORT'));s.close(()=>resolve(a.port))})})}
async function main(){const browser=await chromium.launch();let mongo:MongoMemoryReplSet|undefined,server:ChildProcess|undefined,logs='';try{
 mongo=await MongoMemoryReplSet.create({replSet:{count:1}});const uri=mongo.getUri();await mongoose.connect(uri,{dbName:'dictioncoaching_test'});
 const uid=randomBytes(5).toString('hex'),password='Test-Only-Keyboard-2026!';const admin=await User.create({name:'Exam manager',email:`keyboard-${uid}@example.test`,passwordHash:await bcrypt.hash(password,12),role:'superadmin',active:true});
 const group=await CenterClassGroup.create({name:{bn:'নমুনা দশম',en:'Sample Ten'},academicYear:2026,active:true});
 const make=async(roll:string)=>CenterStudent.create({studentId:`KM-${uid}-${roll}`,name:{bn:`নমুনা ${roll}`,en:`Student ${roll}`},roll,guardianPhone:'01711000999',classGroup:group._id,startMonth:{year:2026,month:1},feeHistory:[{effectiveFrom:{year:2026,month:1},amount:1000}]});
 const a=await make('1'),b=await make('2');
 const exam=await CenterExam.create({name:{bn:'নমুনা পরীক্ষা',en:'Sample exam'},type:'monthly',date:'2026-11-12',classGroups:[group._id],status:'draft',gradeBands:[{min:0,label:'F',point:0},{min:33,label:'D',point:1},{min:80,label:'A+',point:5}],subjects:[{name:{bn:'গণিত',en:'Math'},fullMarks:30,passMarks:10,parts:[]}]});
 const origin=`http://127.0.0.1:${await port()}`;
 server=spawn('./node_modules/.bin/next',['start','-H','127.0.0.1','-p',new URL(origin).port],{env:{...process.env,MONGODB_URI:uri,NEXTAUTH_SECRET:randomBytes(32).toString('base64'),NEXTAUTH_URL:origin,AUTH_URL:origin,AUTH_TRUST_HOST:'true',CENTER_DATA_MODE:'test',PREVIEW_WITHOUT_SERVICES:'0'},stdio:['ignore','pipe','pipe']});
 server.stdout?.on('data',b=>logs=(logs+b.toString()).slice(-3000));server.stderr?.on('data',b=>logs=(logs+b.toString()).slice(-3000));
 await new Promise<void>((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('STARTUP_TIMEOUT')),60000);const ready=(b:Buffer)=>{if(b.toString().includes('Ready in')){clearTimeout(timer);resolve()}};server!.stdout!.on('data',ready);server!.stderr!.on('data',ready);server!.once('exit',()=>reject(Error('SERVER_EXITED')))});
 const cookies=new Map<string,string>();async function req(path:string,init:RequestInit={}){const headers=new Headers(init.headers);if(cookies.size)headers.set('cookie',[...cookies].map(([k,v])=>`${k}=${v}`).join('; '));const r=await fetch(origin+path,{...init,headers,redirect:'manual'});for(const c of r.headers.getSetCookie()){const pair=c.split(';')[0],i=pair.indexOf('=');if(i>0)cookies.set(pair.slice(0,i),pair.slice(i+1))}return r}
 const csrf=await (await req('/api/auth/csrf')).json() as {csrfToken:string};const auth=await req('/api/auth/callback/credentials',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded',origin},body:new URLSearchParams({csrfToken:csrf.csrfToken,identifier:String(admin.email),password,callbackUrl:origin+'/en/admin/center-exams'})});assert([200,302,303].includes(auth.status));
 const ctx=await browser.newContext();await ctx.addCookies([...cookies].map(([name,value])=>({name,value,url:origin})));const page=await ctx.newPage();page.setDefaultTimeout(45000);
 await page.goto(`${origin}/en/admin/center-exams/${exam._id}`,{waitUntil:'networkidle'});const rows=page.locator('[data-exam-grid] [data-row]');assert.equal(await rows.count(),2);
 const first=rows.nth(0).locator('input[data-student]').first(),second=rows.nth(1).locator('input[data-student]').first();
 await first.focus();await first.fill('২৪');await first.press('Enter');assert.equal(await second.evaluate(el=>document.activeElement===el),true,'Enter moves to next student');
 await second.press('ArrowUp');assert.equal(await first.evaluate(el=>document.activeElement===el),true,'arrow moves up');
 await first.fill('31');assert.equal(await first.getAttribute('aria-invalid'),'true');assert.equal(await rows.nth(0).locator('[data-cell-status="invalid"]').count(),1,'overfull input is a correction, not a saved tick');assert.equal(await rows.nth(0).locator('[data-row-saved-tick]').count(),0);
 await first.fill('২৫');await rows.nth(0).locator('[data-cell-status="saved"] [data-row-saved-tick]').waitFor();
 const stored=await CenterExamResult.findOne({exam:exam._id,student:a._id}).lean<{total:number}|null>();assert.equal(stored?.total,25,'Bangla digits autosave without clicking save');
 await second.fill('A');await rows.nth(1).locator('[data-cell-status="absent"] [data-row-saved-tick]').waitFor();
 const absence=await CenterExamResult.findOne({exam:exam._id,student:b._id}).lean<{grade:string;marks:{absent:boolean;obtained:number|null}[]}|null>();assert.equal(absence?.grade,'ABSENT','one key saves absence');assert.equal(absence?.marks[0]?.absent,true);assert.equal(absence?.marks[0]?.obtained,null);
 await mkdir('screenshots/speed-ideas',{recursive:true});await page.screenshot({path:'screenshots/speed-ideas/idea-2-keyboard-marks.png',fullPage:true});
 // A fraction is a mark like any other, and a student can be left out of the exam and brought back.
 await page.reload({waitUntil:'networkidle'});await first.fill('11.5');await first.press('Enter');
 await rows.nth(0).locator('[data-cell-status="saved"] [data-row-saved-tick]').waitFor();
 await assert.doesNotReject(async()=>{for(let i=0;i<40;i++){const row=await CenterExamResult.findOne({exam:exam._id,student:a._id}).lean<{total:number}|null>();if(row?.total===11.5)return;await new Promise(r=>setTimeout(r,250))}throw Error('11.5 was not saved')});
 await page.locator(`[data-exam-participation="exclude"][data-participant="${b._id}"]:visible`).first().click();
 const out=page.locator(`[data-left-out="${b._id}"]`);await out.waitFor();assert.equal(await rows.count(),1,'a left-out student has no row');
 await page.setViewportSize({width:1366,height:900});await out.scrollIntoViewIfNeeded();await page.screenshot({path:'screenshots/speed-ideas/exam-left-out.png',fullPage:true});
 await page.setViewportSize({width:360,height:740});await page.screenshot({path:'screenshots/speed-ideas/exam-left-out-360.png',fullPage:true});
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),'the page is not wider than a phone');
 await page.locator(`[data-exam-participation="include"][data-participant="${b._id}"]:visible`).first().click();
 await rows.nth(1).waitFor();assert.equal(await out.count(),0);
 assert.equal((await CenterExamResult.findOne({exam:exam._id,student:b._id}).lean<{grade:string}|null>())?.grade,'ABSENT','their saved marks come back with them');
 await ctx.close();console.log('Keyboard marks: Enter and arrow navigation, Bangla digits, overfull red correction, autosaved tick and A-absence tick.');
 }catch(e){console.error('Keyboard marks browser failed:',e,'server:',logs);throw e}finally{await browser.close();if(server){server.kill('SIGTERM');await new Promise<void>(resolve=>{server!.once('exit',resolve);setTimeout(resolve,3000).unref()})}await mongoose.disconnect();await mongo?.stop()}}
main().catch(()=>{process.exitCode=1});
