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
import {CenterClassGroup,CenterStudent} from '../src/models/CenterRecords';
import {CenterAttendance} from '../src/models/CenterAttendance';
import {dhakaDay} from '../src/lib/admin/today';
const password='Test-Only-Absence-2026!';
async function port():Promise<number>{return new Promise((resolve,reject)=>{const sock=createServer();sock.once('error',reject);sock.listen(0,'127.0.0.1',()=>{const a=sock.address();if(!a||typeof a==='string')return reject(Error('NO_PORT'));sock.close(()=>resolve(a.port))})})}
async function main(){
  const browser=await chromium.launch();let mongo:MongoMemoryReplSet|undefined,server:ChildProcess|undefined,logs='';
  try{
    mongo=await MongoMemoryReplSet.create({replSet:{count:1}});
    const uri=mongo.getUri();await mongoose.connect(uri,{dbName:'dictioncoaching_test'});
    const hash=await bcrypt.hash(password,12),uid=randomBytes(5).toString('hex'),day=dhakaDay(),ym={year:Number(day.slice(0,4)),month:Number(day.slice(5,7))};
    const admin=await User.create({name:'Office caller',email:`office-${uid}@example.test`,passwordHash:hash,role:'admin',active:true});
    const teacher=await User.create({name:'Authorized caller',email:`authorized-${uid}@example.test`,passwordHash:hash,role:'teacher',active:true,featurePermissions:{students:'read'}});
    const denied=await User.create({name:'Attendance only',email:`denied-${uid}@example.test`,passwordHash:hash,role:'teacher',active:true});
    const group=await CenterClassGroup.create({name:{bn:`পরীক্ষা ${uid}`,en:'Class calls'},academicYear:ym.year,teachers:[teacher._id,denied._id]});
    const student=await CenterStudent.create({studentId:`CALL-${uid}`,name:{bn:'অনুপস্থিত',en:'Absent student'},classGroup:group._id,guardianPhone:'01712345678',startMonth:ym,feeHistory:[{effectiveFrom:ym,amount:1000}]});
    const origin=`http://127.0.0.1:${await port()}`;
    server=spawn('./node_modules/.bin/next',['start','-H','127.0.0.1','-p',new URL(origin).port],{env:{...process.env,MONGODB_URI:uri,NEXTAUTH_SECRET:randomBytes(32).toString('base64'),NEXTAUTH_URL:origin,AUTH_URL:origin,AUTH_TRUST_HOST:'true',CENTER_DATA_MODE:'test',PREVIEW_WITHOUT_SERVICES:'0'},stdio:['ignore','pipe','pipe']});
    server.stdout?.on('data',b=>logs=(logs+b.toString()).slice(-2500));server.stderr?.on('data',b=>logs=(logs+b.toString()).slice(-2500));
    await new Promise<void>((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('STARTUP_TIMEOUT')),60000);const ready=(b:Buffer)=>{if(b.toString().includes('Ready in')){clearTimeout(timer);resolve()}};server!.stdout!.on('data',ready);server!.stderr!.on('data',ready);server!.once('exit',()=>reject(Error('SERVER_EXITED')))});
    async function context(email:string){
      const cookies=new Map<string,string>();async function req(path:string,init:RequestInit={}){const headers=new Headers(init.headers);if(cookies.size)headers.set('cookie',[...cookies].map(([key,value])=>`${key}=${value}`).join('; '));const res=await fetch(origin+path,{...init,headers,redirect:'manual'});for(const cookie of res.headers.getSetCookie()){const pair=cookie.split(';')[0],i=pair.indexOf('=');if(i>0)cookies.set(pair.slice(0,i),pair.slice(i+1))}return res}
      const csrf=await (await req('/api/auth/csrf')).json() as {csrfToken:string};
      const auth=await req('/api/auth/callback/credentials',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded',origin},body:new URLSearchParams({csrfToken:csrf.csrfToken,identifier:email,password,callbackUrl:origin+'/en/admin/students/attendance'})});assert([200,302,303].includes(auth.status));
      const ctx=await browser.newContext();await ctx.addCookies([...cookies].map(([name,value])=>({name,value,url:origin})));return ctx;
    }
    const adminCtx=await context(String(admin.email)),page=await adminCtx.newPage();page.setDefaultTimeout(45000);
    await page.goto(`${origin}/en/admin/students/attendance?class=${group._id}`,{waitUntil:'networkidle'});
    assert.equal(await page.locator('[data-absent-call-list]').count(),0,'Unsaved roll has no guardian list');
    await page.locator(`[data-roll-row="${student._id}"] input[value="absent"]`).check({force:true});
    await page.locator('[data-roll-save]').click();
    await page.locator('[data-absent-call-list]').waitFor({state:'visible'});
    const list=page.locator('[data-absent-call-list]');
    assert.equal(await list.locator('[data-absent-call]').count(),1);
    assert.equal(await list.locator('[data-absent-dial]').getAttribute('href'),'tel:01712345678');
    await mkdir('screenshots/speed-ideas',{recursive:true});
    await page.setViewportSize({width:1440,height:900});await page.screenshot({path:'screenshots/speed-ideas/idea-04-desktop.png',fullPage:true});
    await page.setViewportSize({width:360,height:800});await page.screenshot({path:'screenshots/speed-ideas/idea-04-phone.png',fullPage:true});
    await list.getByRole('button',{name:'No answer'}).click();
    await page.waitForFunction(async()=>!!document.querySelector('[data-absent-call] button[aria-pressed="true"][value="no_answer"]'));
    const saved=await CenterAttendance.findOne({classGroup:group._id,day});
    console.log('Saved call state',JSON.stringify({revision:saved?.revision,marks:saved?.marks.map(mark=>({student:String(mark.student),status:mark.status,call:mark.call})),ui:await list.innerText()}));
    assert.equal(saved?.marks[0]?.call?.outcome,'no_answer');assert.equal(String(saved?.marks[0]?.call?.by),String(admin._id));
    const old=dhakaDay(new Date(Date.now()-86400000));
    await page.goto(`${origin}/en/admin/students/attendance?class=${group._id}&day=${old}`,{waitUntil:'networkidle'});
    assert.equal(await page.locator('[data-absent-call-list]').count(),0,'Older days do not show calls');
    await adminCtx.close();
    const teacherCtx=await context(String(teacher.email)),tp=await teacherCtx.newPage();
    await tp.goto(`${origin}/en/teacher/attendance?class=${group._id}`,{waitUntil:'networkidle'});
    assert.equal(await tp.locator('[data-absent-call-list] [data-absent-dial]').count(),1,'Permitted teacher can call assigned class');await teacherCtx.close();
    const deniedCtx=await context(String(denied.email)),dp=await deniedCtx.newPage();
    await dp.goto(`${origin}/en/teacher/attendance?class=${group._id}`,{waitUntil:'networkidle'});
    assert.equal(await dp.locator('[data-roll-page]').count(),1,'Teacher can still take attendance');
    assert.equal(await dp.locator('[data-absent-call-list]').count(),0,'Students permission is required for guardian phone');
    assert(!(await dp.locator('body').innerText()).includes('01712345678'));await deniedCtx.close();
    console.log('Absent call browser passed: after-save list, phone, saved outcome, old date hidden, teacher permission and screenshot views.');
  }catch(e){console.error('Absent call browser failed:',e,'server:',logs);throw e}
  finally{await browser.close();if(server){server.kill('SIGTERM');await new Promise<void>(resolve=>{server!.once('exit',resolve);setTimeout(resolve,3000).unref()})}await mongoose.disconnect();await mongo?.stop()}
}
main().catch(()=>{process.exitCode=1});
