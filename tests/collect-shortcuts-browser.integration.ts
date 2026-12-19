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
import {CenterClassGroup,CenterStudent,CenterCashBatch} from '../src/models/CenterRecords';
import {dhakaCalendar} from '../src/lib/center/month-status';

async function freePort():Promise<number>{return new Promise((resolve,reject)=>{const sock=createServer();sock.once('error',reject);sock.listen(0,'127.0.0.1',()=>{const address=sock.address();if(!address||typeof address==='string')return reject(Error('NO_PORT'));sock.close(()=>resolve(address.port))})})}
async function main(){
  const browser=await chromium.launch();let mongo:MongoMemoryReplSet|undefined,server:ChildProcess|undefined,logs='';
  try{
    mongo=await MongoMemoryReplSet.create({replSet:{count:1}});
    const uri=mongo.getUri();await mongoose.connect(uri,{dbName:'dictioncoaching_test'});
    const current=dhakaCalendar(new Date()),prior=current.month===1?{year:current.year-1,month:12}:{year:current.year,month:current.month-1};
    const password='Test-Only-Collect-2026!';
    const admin=await User.create({name:'Keyboard collector',email:`keys-${randomBytes(5).toString('hex')}@example.test`,passwordHash:await bcrypt.hash(password,12),role:'superadmin',active:true});
    const group=await CenterClassGroup.create({name:{bn:'নবম',en:'Nine'},academicYear:current.year,active:true});
    const student=async(index:number)=>CenterStudent.create({studentId:`KEYS-${index}`,name:{bn:`পরীক্ষার্থী ${index}`,en:`Keyboard learner ${index}`},guardianName:'Guardian',guardianPhone:`0171100070${index}`,classGroup:group._id,startMonth:prior,feeHistory:[{effectiveFrom:prior,amount:1000}],status:'active'});
    const one=await student(1),two=await student(2);
    const origin=`http://127.0.0.1:${await freePort()}`;
    server=spawn('./node_modules/.bin/next',['start','-H','127.0.0.1','-p',new URL(origin).port],{env:{...process.env,MONGODB_URI:uri,NEXTAUTH_SECRET:randomBytes(32).toString('base64'),NEXTAUTH_URL:origin,AUTH_URL:origin,AUTH_TRUST_HOST:'true',CENTER_DATA_MODE:'test',PREVIEW_WITHOUT_SERVICES:'0'},stdio:['ignore','pipe','pipe']});
    server.stdout?.on('data',chunk=>logs=(logs+chunk.toString()).slice(-3500));server.stderr?.on('data',chunk=>logs=(logs+chunk.toString()).slice(-3500));
    await new Promise<void>((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('STARTUP_TIMEOUT '+logs)),60000);const ready=(chunk:Buffer)=>{if(chunk.toString().includes('Ready in')){clearTimeout(timer);resolve()}};server!.stdout!.on('data',ready);server!.stderr!.on('data',ready);server!.once('exit',()=>reject(Error('SERVER_EXITED '+logs)))});
    const cookies=new Map<string,string>();async function req(path:string,init:RequestInit={}){const headers=new Headers(init.headers);if(cookies.size)headers.set('cookie',[...cookies].map(([k,v])=>`${k}=${v}`).join('; '));const response=await fetch(origin+path,{...init,headers,redirect:'manual'});for(const c of response.headers.getSetCookie()){const pair=c.split(';')[0],i=pair.indexOf('=');if(i>0)cookies.set(pair.slice(0,i),pair.slice(i+1))}return response}
    const csrf=await (await req('/api/auth/csrf')).json() as {csrfToken:string};
    const auth=await req('/api/auth/callback/credentials',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded',origin},body:new URLSearchParams({csrfToken:csrf.csrfToken,identifier:String(admin.email),password,callbackUrl:origin+'/en/admin/students/collect'})});assert([200,302,303].includes(auth.status));
    const context=await browser.newContext();await context.addCookies([...cookies].map(([name,value])=>({name,value,url:origin})));
    const page=await context.newPage();page.setDefaultTimeout(60000);
    await page.goto(`${origin}/en/admin/students/collect`,{waitUntil:'networkidle',timeout:180000});
    const rows=page.locator('[data-due-student]');await rows.first().waitFor({state:'visible'});
    assert.equal(await rows.count(),2);
    await page.evaluate(()=>(document.activeElement as HTMLElement)?.blur());
    await page.keyboard.press('/');await page.locator('.daily-due-filter:focus').waitFor({state:'attached'});
    await page.keyboard.type('Keyboard learner');
    assert.equal(await rows.count(),2);
    await page.keyboard.press('ArrowDown');assert.equal(await page.locator('[data-due-student]:focus').count(),1);
    const first=await page.locator('[data-due-student]:focus').getAttribute('data-due-student');
    await page.keyboard.press('ArrowDown');const second=await page.locator('[data-due-student]:focus').getAttribute('data-due-student');
    assert.notEqual(first,second,'Down moves through the filtered due rows');
    await page.keyboard.press('ArrowUp');assert.equal(await page.locator('[data-due-student]:focus').getAttribute('data-due-student'),first);
    await page.keyboard.press('Enter');await page.locator('.daily-student').waitFor({state:'visible'});
    assert.equal(await CenterCashBatch.countDocuments(),0,'opening a student does not record payment');
    page.once('dialog',async dialog=>{assert(dialog.message().includes('Discard'));await dialog.dismiss()});
    await page.keyboard.press('Escape');assert.equal(await page.locator('.daily-student').count(),1,'dismissing discard keeps draft');
    page.once('dialog',async dialog=>{assert(dialog.message().includes('Discard'));await dialog.accept()});
    await page.keyboard.press('Escape');await page.locator('.daily-student').waitFor({state:'hidden'});
    await page.locator('.daily-due-filter:focus').waitFor({state:'attached'});
    await page.keyboard.press('/');assert.equal(await page.locator('.daily-due-filter:focus').count(),1,'slash does not leave filter');
    await page.locator('.daily-search').fill('Keyboard learner');
    await page.locator('.daily-search').press('/');assert((await page.locator('.daily-search').inputValue()).endsWith('/'),'slash remains text when typing in a different input');
    await mkdir('screenshots/speed-ideas',{recursive:true});await page.locator('.daily-search').fill('');
    await page.setViewportSize({width:360,height:800});await page.screenshot({path:'screenshots/speed-ideas/idea-25-shortcuts.png',fullPage:true});
    await page.goto(`${origin}/en/admin/students/collect`,{waitUntil:'networkidle'});
    await rows.first().waitFor({state:'visible'});
    await page.locator('[data-desk-toggle]').click();assert.equal(await page.locator('[data-desk-toggle]').getAttribute('aria-pressed'),'true');
    await rows.first().click();await page.locator('.daily-student').waitFor({state:'visible'});
    await page.locator('[data-desk-keypad]').waitFor({state:'visible'});
    const receipt=page.locator('[data-desk-key-input="receipt"]');await receipt.focus();
    await page.locator('[data-keypad-key="clear"]').click();await page.locator('[data-keypad-key="7"]').click();
    assert.equal(await receipt.inputValue(),'7','keypad edits receipt through existing form state');
    const amount=page.locator('[data-desk-key-input^="month:"]').first();await amount.focus();
    await page.locator('[data-keypad-key="clear"]').click();await page.locator('[data-keypad-key="4"]').click();
    assert.equal(await amount.inputValue(),'4','keypad edits selected month amount');
    await page.screenshot({path:'screenshots/speed-ideas/idea-27-desk.png',fullPage:true});
    await page.reload({waitUntil:'networkidle'});await page.locator('[data-desk-toggle][aria-pressed="true"]').waitFor({state:'visible'});
    await page.locator('[data-desk-toggle]').click();assert.equal(await page.locator('[data-desk-keypad]').count(),0);
    assert.equal(await CenterCashBatch.countDocuments(),0);
    await context.close();console.log('Collect keyboard: filter, arrows, Enter, Esc discard protection, no payment write: passed');
  }catch(error){console.error('Collect shortcuts browser failed:',error,'server:',logs);throw error}
  finally{await browser.close();if(server){server.kill('SIGTERM');await new Promise<void>(resolve=>{server!.once('exit',resolve);setTimeout(resolve,3000).unref()})}await mongoose.disconnect();await mongo?.stop()}
}
main().catch(()=>{process.exitCode=1});
