import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:net';
import {spawn,type ChildProcess} from 'node:child_process';
import {mkdir} from 'node:fs/promises';
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import {chromium,type Page} from 'playwright';
import {User} from '../src/models/User';
import {Lead} from '../src/models/Lead';
import {dhakaDay} from '../src/lib/admin/today';
async function port():Promise<number>{return new Promise((resolve,reject)=>{const sock=createServer();sock.once('error',reject);sock.listen(0,'127.0.0.1',()=>{const a=sock.address();if(!a||typeof a==='string')return reject(Error('NO_PORT'));sock.close(()=>resolve(a.port))})})}
async function main(){
  const browser=await chromium.launch();let mongo:MongoMemoryReplSet|undefined,server:ChildProcess|undefined,logs='',page:Page|undefined;
  try{
    mongo=await MongoMemoryReplSet.create({replSet:{count:1}});const uri=mongo.getUri();await mongoose.connect(uri,{dbName:'dictioncoaching_test'});
    const email=`call-${randomBytes(6).toString('hex')}@example.test`,password='Test-Only-Visitor-2026!';
    await User.create({name:'Call tester',email,passwordHash:await bcrypt.hash(password,12),role:'superadmin',active:true});
    const today=dhakaDay(),old=dhakaDay(new Date(Date.now()-3*86400000));
    const oldLead=await Lead.create({leadId:`V-CALL-${randomBytes(4).toString('hex')}`,date:old,studentName:'Old promise',phones:[{normalized:'01712345678',original:'01712345678'}],nextFollowUp:old});
    const todayLead=await Lead.create({leadId:`V-CALL-${randomBytes(4).toString('hex')}`,date:today,studentName:'Today promise',phones:[{normalized:'01712345679',original:'01712345679'}],nextFollowUp:today});
    await Lead.create({leadId:`V-CALL-${randomBytes(4).toString('hex')}`,date:today,studentName:'Blocked promise',phones:[{normalized:'01712345680',original:'01712345680'}],nextFollowUp:today,doNotContact:true});
    const origin=`http://127.0.0.1:${await port()}`;
    server=spawn('./node_modules/.bin/next',['start','-H','127.0.0.1','-p',new URL(origin).port],{env:{...process.env,MONGODB_URI:uri,NEXTAUTH_SECRET:randomBytes(32).toString('base64'),NEXTAUTH_URL:origin,AUTH_URL:origin,AUTH_TRUST_HOST:'true',CENTER_DATA_MODE:'test',PREVIEW_WITHOUT_SERVICES:'0'},stdio:['ignore','pipe','pipe']});
    server.stdout?.on('data',b=>logs=(logs+b.toString()).slice(-2500));server.stderr?.on('data',b=>logs=(logs+b.toString()).slice(-2500));
    await new Promise<void>((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('STARTUP_TIMEOUT')),60000);const ready=(b:Buffer)=>{if(b.toString().includes('Ready in')){clearTimeout(timer);resolve()}};server!.stdout!.on('data',ready);server!.stderr!.on('data',ready);server!.once('exit',()=>reject(Error('SERVER_EXITED')))});
    const cookies=new Map<string,string>();
    async function req(path:string,init:RequestInit={}){const headers=new Headers(init.headers);if(cookies.size)headers.set('cookie',[...cookies].map(([k,v])=>`${k}=${v}`).join('; '));const r=await fetch(origin+path,{...init,headers,redirect:'manual'});for(const cookie of r.headers.getSetCookie()){const pair=cookie.split(';')[0],i=pair.indexOf('=');if(i>0)cookies.set(pair.slice(0,i),pair.slice(i+1))}return r}
    const csrf=await (await req('/api/auth/csrf')).json() as {csrfToken:string};
    const auth=await req('/api/auth/callback/credentials',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded',origin},body:new URLSearchParams({csrfToken:csrf.csrfToken,identifier:email,password,callbackUrl:origin+'/en/admin/leads'})});
    assert([200,302,303].includes(auth.status),'Login failed');
    const ctx=await browser.newContext();await ctx.addCookies([...cookies].map(([name,value])=>({name,value,url:origin})));page=await ctx.newPage();page.setDefaultTimeout(45000);
    await page.goto(`${origin}/en/admin/leads`,{waitUntil:'networkidle'});
    const queue=page.locator('[data-visitor-call-queue]');await queue.waitFor({state:'visible'});
    assert.equal(await queue.locator('[data-visitor-call]').count(),2,'Due + overdue, not blocked');
    assert((await queue.locator('[data-visitor-call]').first().innerText()).includes('Old promise'));
    assert.equal(await queue.locator('[data-visitor-dial]').first().getAttribute('href'),'tel:+8801712345678');
    await mkdir('screenshots/speed-ideas',{recursive:true});
    await page.setViewportSize({width:1440,height:900});await page.screenshot({path:'screenshots/speed-ideas/idea-06-desktop.png',fullPage:true});
    await page.setViewportSize({width:360,height:800});await page.screenshot({path:'screenshots/speed-ideas/idea-06-phone.png',fullPage:true});
    // A note is written on the row itself; the call stays until a result is chosen.
    const row=queue.locator(`[data-visitor-call="${oldLead._id}"]`);
    await row.locator('[data-visitor-note]').click();await row.locator('textarea').fill('Father will call back');await row.locator('[data-visitor-note-form] button[type="submit"]').click();
    await row.locator('[data-visitor-last-note]',{hasText:'Father will call back'}).waitFor();
    assert.equal((await Lead.findById(oldLead._id))?.notes.at(-1)?.text,'Father will call back');assert.equal(await queue.locator('[data-visitor-call]').count(),2);
    await queue.locator(`[data-visitor-call="${oldLead._id}"] [data-visitor-coming]`).click();
    await queue.locator(`[data-visitor-call="${oldLead._id}"]`).waitFor({state:'detached'});
    const changed=await Lead.findById(oldLead._id);
    assert.equal(changed?.status,'interested');assert.equal(changed?.nextFollowUp,null);
    assert.equal(await queue.locator(`[data-visitor-call="${todayLead._id}"]`).count(),1);
    assert.equal(await queue.locator('[data-visitor-call]').count(),1);
    await ctx.close();
    console.log('Visitor call browser passed: sorted worklist, no DNC, dial link, one-click interested/clear, desktop and phone.');
  }catch(e){console.error('Visitor call browser failed:',e,'page:',page?.url(),'queue:',await page?.locator('[data-visitor-call-queue]').innerText().catch(()=>'?'),'server:',logs);throw e}
  finally{await browser.close();if(server){server.kill('SIGTERM');await new Promise<void>(resolve=>{server!.once('exit',resolve);setTimeout(resolve,3000).unref()})}await mongoose.disconnect();await mongo?.stop()}
}
main().catch(()=>{process.exitCode=1});
