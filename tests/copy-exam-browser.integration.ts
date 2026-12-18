import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {createServer} from 'node:net';
import {spawn,type ChildProcess} from 'node:child_process';
import {mkdir} from 'node:fs/promises';
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import {chromium} from 'playwright';
import {User} from '../src/models/User';
import {CenterClassGroup,CenterExam,CenterExamResult,CenterStudent} from '../src/models/CenterRecords';
import {dhakaCalendar} from '../src/lib/center/month-status';
async function port(){return new Promise<number>((resolve,reject)=>{const s=createServer();s.once('error',reject);s.listen(0,'127.0.0.1',()=>{const a=s.address();if(!a||typeof a==='string')return reject(Error('NO_PORT'));s.close(()=>resolve(a.port))})})}
async function main(){const browser=await chromium.launch();let mongo:MongoMemoryReplSet|undefined,server:ChildProcess|undefined,logs='';
 try{mongo=await MongoMemoryReplSet.create({replSet:{count:1}});const uri=mongo.getUri();await mongoose.connect(uri,{dbName:'dictioncoaching_test'});
 const d=dhakaCalendar(new Date()),today=`${d.year}-${String(d.month).padStart(2,'0')}-${String(d.day).padStart(2,'0')}`,past=new Date(Date.parse(`${today}T00:00:00Z`)-86400000).toISOString().slice(0,10),future=new Date(Date.parse(`${today}T00:00:00Z`)+86400000).toISOString().slice(0,10),password='Test-Only-Copy-2026!';
 const admin=await User.create({name:'Exam owner',email:`copy-${randomBytes(4).toString('hex')}@example.test`,passwordHash:await bcrypt.hash(password,12),role:'superadmin',active:true});
 const active=await CenterClassGroup.create({name:{bn:'চালু শ্রেণি',en:'Open class'},academicYear:d.year,active:true});
 const archived=await CenterClassGroup.create({name:{bn:'বন্ধ শ্রেণি',en:'Closed class'},academicYear:d.year,active:false});
 const template=await CenterExam.create({requestId:randomUUID(),createdBy:admin._id,name:{bn:'পুরোনো পরীক্ষা',en:'Old exam'},type:'term',date:past,status:'published',classGroups:[active._id,archived._id],
  subjects:[{name:{bn:'গণিত',en:'Math'},fullMarks:100,passMarks:34,parts:[{name:{bn:'লিখিত',en:'Written'},marks:70},{name:{bn:'এমসিকিউ',en:'MCQ'},marks:30}]},{name:{bn:'ইংরেজি',en:'English'},fullMarks:50,passMarks:17}],gradeBands:[{min:72,label:'A',point:4},{min:0,label:'F',point:0}]});
 await CenterExam.create({requestId:randomUUID(),createdBy:admin._id,name:{bn:'ভবিষ্যৎ',en:'Future exam'},type:'monthly',date:future,status:'draft',classGroups:[active._id],subjects:[{name:{bn:'ভবিষ্যৎ',en:'Future'},fullMarks:100,passMarks:33}],gradeBands:[{min:0,label:'F',point:0}]});
 const sourceStudent=await CenterStudent.create({studentId:'COPY-SOURCE',name:{bn:'নমুনা',en:'Sample'},classGroup:active._id,guardianPhone:'01711111111',startMonth:{year:d.year,month:1},feeHistory:[{effectiveFrom:{year:d.year,month:1},amount:1000}],status:'active'});
 await CenterExamResult.create({exam:template._id,student:sourceStudent._id,classGroup:active._id,marks:[{subject:template.subjects[0]._id,obtained:90,absent:false}],total:90,fullTotal:100,grade:'A',point:4,recordedBy:admin._id});
 const origin=`http://127.0.0.1:${await port()}`;
 server=spawn('./node_modules/.bin/next',['start','-H','127.0.0.1','-p',new URL(origin).port],{env:{...process.env,MONGODB_URI:uri,NEXTAUTH_SECRET:randomBytes(32).toString('base64'),NEXTAUTH_URL:origin,AUTH_URL:origin,AUTH_TRUST_HOST:'true',CENTER_DATA_MODE:'test',PREVIEW_WITHOUT_SERVICES:'0'},stdio:['ignore','pipe','pipe']});
 server.stdout?.on('data',data=>logs=(logs+data.toString()).slice(-4000));server.stderr?.on('data',data=>logs=(logs+data.toString()).slice(-4000));
 await new Promise<void>((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('STARTUP_TIMEOUT '+logs)),60000);const ready=(data:Buffer)=>{if(data.toString().includes('Ready in')){clearTimeout(timer);resolve()}};server!.stdout!.on('data',ready);server!.stderr!.on('data',ready);server!.once('exit',()=>reject(Error('SERVER_EXITED '+logs)))});
 const context=await browser.newContext();const csrf=await (await context.request.get(`${origin}/api/auth/csrf`)).json() as {csrfToken:string};await context.request.post(`${origin}/api/auth/callback/credentials`,{headers:{origin},form:{csrfToken:csrf.csrfToken,identifier:String(admin.email),password,callbackUrl:`${origin}/en/admin/center-exams?new=1`}});
 const page=await context.newPage();page.setDefaultTimeout(60000);await page.goto(`${origin}/en/admin/center-exams?new=1`,{waitUntil:'networkidle',timeout:180000});
 assert((await page.locator('[data-copy-last-exam]').innerText()).includes('Old exam'),'future draft is not the last completed exam');
 await page.locator('[data-copy-last-button]').click();await page.locator('[data-copy-last-note]').waitFor({state:'visible'});
 const form=page.locator('[data-exam-form="create"]');
 assert.equal(await form.locator('[name=type]').inputValue(),'term');
 assert.equal(await form.locator(`[name=classId][value="${active._id}"]`).isChecked(),true);
 assert.equal(await form.locator(`[name=classId][value="${archived._id}"]`).count(),0);
 assert.equal(await form.locator('[name=subject-0]').inputValue(),'Math');assert.equal(await form.locator('[name=pass-0]').inputValue(),'34');
 assert.equal(await form.locator('[name=part-0-0-marks]').inputValue(),'70');assert.equal(await form.locator('[name=part-0-1-name]').inputValue(),'MCQ');
 assert.equal(await form.locator('[name=subject-1]').inputValue(),'English');assert.equal(await form.locator('[name=full-1]').inputValue(),'50');
 assert.equal(await form.locator('[data-exam-scale]').inputValue(),'custom','copy the snapshot grading bands, not a changed shared scale');
 assert((await form.locator('[name=bands]').inputValue()).includes('72:A:4'));
 assert.notEqual(await form.locator('[name=name]').inputValue(),'Old exam');
 await mkdir('screenshots/speed-ideas',{recursive:true});await page.screenshot({path:'screenshots/speed-ideas/idea-19-copy-exam.png',fullPage:true});
 await form.locator('[name=confirm]').check();await form.locator('[data-exam-submit]').click();
 await form.locator('[data-exam-saved]').waitFor({state:'visible',timeout:25000}).catch(async(error)=>{
  console.error('Copy save state:',JSON.stringify({url:page.url(),form:await form.count(),errors:await page.locator('[data-exam-error]').allTextContents(),
   created:await CenterExam.countDocuments({type:'term',date:today}),server:logs.slice(-800)}));throw error;
 });
 const copied=await CenterExam.findOne({'name.bn':{$ne:'পুরোনো পরীক্ষা'},type:'term',date:today}).sort({createdAt:-1}).lean<{_id:mongoose.Types.ObjectId;classGroups:mongoose.Types.ObjectId[];subjects:{passMarks:number}[];gradeBands:{min:number}[];status:string}|null>();
 assert(copied);assert.equal(copied.status,'draft');assert.deepEqual(copied.classGroups.map(String),[String(active._id)]);
 assert.deepEqual(copied.subjects.map(s=>s.passMarks),[34,17]);assert(copied.gradeBands.some(b=>b.min===72));
 assert.equal(await CenterExamResult.countDocuments({exam:copied._id}),0,'old marks and results are never copied');
 await context.close();console.log('Copy exam browser: latest past exam, exact scale/subjects/components, active class only, new title/date and draft with no old marks.');
 }catch(error){console.error('Copy exam browser failed:',error,'server:',logs);throw error}
 finally{await browser.close();if(server){server.kill('SIGTERM');await new Promise<void>(resolve=>{server!.once('exit',resolve);setTimeout(resolve,3000).unref()})}await mongoose.disconnect();await mongo?.stop()}}
main().catch(()=>{process.exitCode=1});
