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
import {CenterClassGroup,CenterStudent,CenterExam} from '../src/models/CenterRecords';
import {CenterAttendance} from '../src/models/CenterAttendance';
import {CenterHomework} from '../src/models/CenterHomework';
import {Lead} from '../src/models/Lead';
import {WorkTask} from '../src/models/WorkTask';
import {dhakaDay} from '../src/lib/admin/today';
async function port():Promise<number>{return new Promise((resolve,reject)=>{const s=createServer();s.once('error',reject);s.listen(0,'127.0.0.1',()=>{const a=s.address();if(!a||typeof a==='string')return reject(Error('NO_PORT'));s.close(()=>resolve(a.port))})})}
async function main(){const browser=await chromium.launch();let mongo:MongoMemoryReplSet|undefined,server:ChildProcess|undefined,logs='';try{
 mongo=await MongoMemoryReplSet.create({replSet:{count:1}});const uri=mongo.getUri();await mongoose.connect(uri,{dbName:'dictioncoaching_test'});
 const today=dhakaDay(),previous=dhakaDay(new Date(Date.now()-86400000)),y=Number(today.slice(0,4)),m=Number(today.slice(5,7)),idx=y*12+m-1,start={year:Math.floor((idx-2)/12),month:(idx-2)%12+1},uid=randomBytes(4).toString('hex'),password='Test-Only-Morning-2026!';
 const addUser=async(role:'superadmin'|'teacher'|'content_editor')=>User.create({name:`Morning ${role}`,email:`morning-${role}-${uid}@example.test`,passwordHash:await bcrypt.hash(password,12),role,active:true});
 const admin=await addUser('superadmin'),teacher=await addUser('teacher'),editor=await addUser('content_editor');
 const group=await CenterClassGroup.create({name:{bn:'শ্রেণি',en:'Assigned class'},academicYear:y,active:true,teachers:[teacher._id]});
 const a=await CenterStudent.create({studentId:`MJ-${uid}`,name:{bn:'অনুপস্থিত শিশু',en:'Absent student'},classGroup:group._id,guardianPhone:'01711000999',startMonth:start,feeHistory:[{effectiveFrom:start,amount:1000}]});
 await CenterAttendance.create({classGroup:group._id,day:today,recordedBy:admin._id,marks:[{student:a._id,status:'absent'}]});
 const homework=await CenterHomework.create({classGroup:group._id,title:'Check chapter',dueDate:today,createdBy:teacher._id});
 await CenterExam.create({name:{bn:'পরীক্ষা',en:'Sample exam'},type:'monthly',date:previous,classGroups:[group._id],status:'draft',gradeBands:[{min:0,label:'F',point:0}],subjects:[{name:{bn:'গণিত',en:'Math'},fullMarks:100,passMarks:33,parts:[]}]});
 await Lead.create({leadId:`MJ-${uid}`,date:today,studentName:'Follow-up visitor',phones:[{original:'01712345678',normalized:'01712345678'}],nextFollowUp:previous});
 await WorkTask.create({title:'Proofread',assignee:editor._id,assignedBy:admin._id,dueDay:today});
 const origin=`http://127.0.0.1:${await port()}`;
 server=spawn('./node_modules/.bin/next',['start','-H','127.0.0.1','-p',new URL(origin).port],{env:{...process.env,MONGODB_URI:uri,NEXTAUTH_SECRET:randomBytes(32).toString('base64'),NEXTAUTH_URL:origin,AUTH_URL:origin,AUTH_TRUST_HOST:'true',CENTER_DATA_MODE:'test',PREVIEW_WITHOUT_SERVICES:'0'},stdio:['ignore','pipe','pipe']});
 server.stdout?.on('data',b=>logs=(logs+b.toString()).slice(-3000));server.stderr?.on('data',b=>logs=(logs+b.toString()).slice(-3000));
 await new Promise<void>((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('STARTUP_TIMEOUT')),60000);const ready=(b:Buffer)=>{if(b.toString().includes('Ready in')){clearTimeout(timer);resolve()}};server!.stdout!.on('data',ready);server!.stderr!.on('data',ready);server!.once('exit',()=>reject(Error('SERVER_EXITED')))});
 async function session(user:{email?:string},path:string,ready='[data-morning-jobs]'){const cookies=new Map<string,string>();async function req(url:string,init:RequestInit={}){const headers=new Headers(init.headers);if(cookies.size)headers.set('cookie',[...cookies].map(([k,v])=>`${k}=${v}`).join('; '));const r=await fetch(origin+url,{...init,headers,redirect:'manual'});for(const c of r.headers.getSetCookie()){const pair=c.split(';')[0],i=pair.indexOf('=');if(i>0)cookies.set(pair.slice(0,i),pair.slice(i+1))}return r}
  const csrf=await (await req('/api/auth/csrf')).json() as {csrfToken:string};const auth=await req('/api/auth/callback/credentials',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded',origin},body:new URLSearchParams({csrfToken:csrf.csrfToken,identifier:String(user.email),password,callbackUrl:origin+path})});assert([200,302,303].includes(auth.status));
  const context=await browser.newContext();await context.addCookies([...cookies].map(([name,value])=>({name,value,url:origin})));const page=await context.newPage();page.setDefaultTimeout(60000);await page.goto(origin+path,{waitUntil:'domcontentloaded'});await page.locator(ready).waitFor();return {context,page};}
 const owner=await session(admin, '/en/admin','[data-briefing]');const ownerRows=(await owner.page.locator('[data-briefing] .brf-row').evaluateAll(rows=>rows.map(x=>x.getAttribute('href')||'')));
 assert.equal(await owner.page.locator('[data-morning-jobs]').count(),0,'the owner has one task list, not two');
 for(const door of ['/admin/leads','/admin/students/dues','/admin/center-exams'])assert.ok(ownerRows.some(href=>href.includes(door)),`the briefing opens ${door}: ${ownerRows}`);
 assert.equal(await owner.page.locator('[data-briefing] .brf-text').filter({hasText:'absent'}).count(),1,'the unanswered absence is on the one list');
 await mkdir('screenshots/speed-ideas',{recursive:true});await owner.page.screenshot({path:'screenshots/speed-ideas/idea-7-owner-morning.png',fullPage:true});await owner.context.close();
 const teaching=await session(teacher,'/en/teacher');const teachingKeys=await teaching.page.locator('[data-morning-key]').evaluateAll(rows=>rows.map(x=>x.getAttribute('data-morning-key')));
 assert.deepEqual(teachingKeys,['homework','marks'],'teacher without Students permission never sees guardian calls or fees');
 assert((await teaching.page.locator('[data-morning-key=homework] a').getAttribute('href'))?.endsWith(String(homework._id)));
 await teaching.page.screenshot({path:'screenshots/speed-ideas/idea-7-teacher-morning.png',fullPage:true});await teaching.context.close();
 const editing=await session(editor,'/en/admin');assert(editing.page.url().includes('/admin/tasks'),'editor still lands on assigned task page');
 assert.deepEqual(await editing.page.locator('[data-morning-key]').evaluateAll(rows=>rows.map(x=>x.getAttribute('data-morning-key'))),['tasks']);await editing.context.close();
 console.log('Morning browser: owner, assigned teacher and editor landing sections, live links and no unauthorized job cards.');
 }catch(e){console.error('Morning browser failed:',e,'server:',logs);throw e}finally{await browser.close();if(server){server.kill('SIGTERM');await new Promise<void>(resolve=>{server!.once('exit',resolve);setTimeout(resolve,3000).unref()})}await mongoose.disconnect();await mongo?.stop()}}
main().catch(()=>{process.exitCode=1});
