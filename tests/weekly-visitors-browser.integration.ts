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
import {Lead} from '../src/models/Lead';
import {lastCompletedVisitorWeek} from '../src/lib/leads/weekly-report';
async function port(){return new Promise<number>((resolve,reject)=>{const s=createServer();s.once('error',reject);s.listen(0,'127.0.0.1',()=>{const a=s.address();if(!a||typeof a==='string')return reject(Error('NO_PORT'));s.close(()=>resolve(a.port))})})}
async function main(){const browser=await chromium.launch();let mongo:MongoMemoryReplSet|undefined,server:ChildProcess|undefined,logs='';
 try{mongo=await MongoMemoryReplSet.create({replSet:{count:1}});const uri=mongo.getUri();await mongoose.connect(uri,{dbName:'dictioncoaching_test'});
 const week=lastCompletedVisitorWeek(),older=new Date(Date.parse(`${week.start}T00:00:00Z`)-86400000).toISOString().slice(0,10),when=new Date(`${week.start}T12:00:00+06:00`),password='Test-Only-Weekly-2026!';
 const admin=await User.create({name:'Owner',email:`weekly-${randomBytes(4).toString('hex')}@example.test`,passwordHash:await bcrypt.hash(password,12),role:'superadmin',active:true});
 const staff=await User.create({name:'Desk',email:`weekly-${randomBytes(4).toString('hex')}@example.test`,passwordHash:await bcrypt.hash(password,12),role:'staff',active:true});
 const lead=async(source:string,date:string,admitted=false,manual=false)=>Lead.create({leadId:`W-${randomBytes(5).toString('hex')}`,date,studentName:`${source}-${randomBytes(2).toString('hex')}`,source,status:admitted||manual?'admitted':'new',
  ...(admitted?{admission:new mongoose.Types.ObjectId(),convertedAt:when}:{}),phones:[{normalized:'01711111111',original:'01711111111'}]});
 await Promise.all([lead('referral',week.start,true),lead('referral',week.end),lead('referral',week.end),lead('facebook',week.start),lead('walk_in',week.end),
  lead('walk_in',older,true),lead('walk_in',older,true),lead('facebook',week.start,false,true),lead('phone',older)]);
 const origin=`http://127.0.0.1:${await port()}`;
 server=spawn('./node_modules/.bin/next',['start','-H','127.0.0.1','-p',new URL(origin).port],{env:{...process.env,MONGODB_URI:uri,NEXTAUTH_SECRET:randomBytes(32).toString('base64'),NEXTAUTH_URL:origin,AUTH_URL:origin,AUTH_TRUST_HOST:'true',CENTER_DATA_MODE:'test',PREVIEW_WITHOUT_SERVICES:'0'},stdio:['ignore','pipe','pipe']});
 server.stdout?.on('data',data=>logs=(logs+data.toString()).slice(-4000));server.stderr?.on('data',data=>logs=(logs+data.toString()).slice(-4000));
 await new Promise<void>((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('STARTUP_TIMEOUT '+logs)),60000);const ready=(data:Buffer)=>{if(data.toString().includes('Ready in')){clearTimeout(timer);resolve()}};server!.stdout!.on('data',ready);server!.stderr!.on('data',ready);server!.once('exit',()=>reject(Error('SERVER_EXITED '+logs)))});
 async function auth(user:typeof admin){const context=await browser.newContext({viewport:{width:360,height:800}});const csrf=await (await context.request.get(`${origin}/api/auth/csrf`)).json() as {csrfToken:string};await context.request.post(`${origin}/api/auth/callback/credentials`,{headers:{origin},form:{csrfToken:csrf.csrfToken,identifier:String(user.email),password,callbackUrl:`${origin}/en/admin`}});return context}
 const context=await auth(admin),desk=await auth(staff);const page=await context.newPage();page.setDefaultTimeout(60000);
 await page.goto(`${origin}/en/admin/leads/weekly`,{waitUntil:'networkidle',timeout:180000});await page.locator('[data-weekly-visitors]').waitFor();
 assert.equal(await page.locator('[data-weekly-range]').getAttribute('data-weekly-range'),`${week.start}:${week.end}`);
 assert.equal(await page.locator('[data-weekly-new]').getAttribute('data-weekly-new'),'6','visit dates, not conversion dates');
 assert.equal(await page.locator('[data-weekly-admitted]').getAttribute('data-weekly-admitted'),'3','only confirmed handoffs this week, including older arrivals');
 assert((await page.locator('[data-weekly-visitors]').innerText()).includes('Most admissions: Walk-in'));
 assert.equal((await page.locator('[data-weekly-source="walk_in"] td').allTextContents()).join(' ').replace(/[\u09e6-\u09ef]/g,ch=>String(ch.charCodeAt(0)-0x09e6)),'1 2');
 await mkdir('screenshots/speed-ideas',{recursive:true});await page.screenshot({path:'screenshots/speed-ideas/idea-21-weekly-visitors.png',fullPage:true});
 const staffPage=await desk.newPage();await staffPage.goto(`${origin}/en/admin/leads/weekly`,{waitUntil:'networkidle'});
 assert(!staffPage.url().includes('/leads/weekly'),'staff cannot open owner report');
 await context.close();await desk.close();console.log('Weekly visitors browser: closed Dhaka week, visit-day arrivals, dated confirmed handoffs, source ordering, status-only exclusion and owner gate.');
 }catch(error){console.error('Weekly visitors browser failed:',error,'server:',logs);throw error}
 finally{await browser.close();if(server){server.kill('SIGTERM');await new Promise<void>(resolve=>{server!.once('exit',resolve);setTimeout(resolve,3000).unref()})}await mongoose.disconnect();await mongo?.stop()}}
main().catch(()=>{process.exitCode=1});
