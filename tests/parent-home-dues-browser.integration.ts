import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:net';
import {spawn,type ChildProcess} from 'node:child_process';
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import {chromium} from 'playwright';
import {User} from '../src/models/User';
import {CenterClassGroup,CenterStudent} from '../src/models/CenterRecords';
import {SiteSettingsContent} from '../src/models/PublicContent';
import {dhakaCalendar} from '../src/lib/center/month-status';
async function freePort():Promise<number>{return new Promise((resolve,reject)=>{const s=createServer();s.once('error',reject);s.listen(0,'127.0.0.1',()=>{const a=s.address();if(!a||typeof a==='string')return reject(Error('NO_PORT'));s.close(()=>resolve(a.port))})})}
async function main(){const browser=await chromium.launch();let mongo:MongoMemoryReplSet|undefined,server:ChildProcess|undefined,logs='';try{
  mongo=await MongoMemoryReplSet.create({replSet:{count:1}});const uri=mongo.getUri();await mongoose.connect(uri,{dbName:'dictioncoaching_test'});
  const d=dhakaCalendar(new Date()),prior=d.month===1?{year:d.year-1,month:12}:{year:d.year,month:d.month-1};
  const phone='01711000977',password='Parent-dues-test-2026!',parent=await User.create({name:'Test parent',email:`parent-${randomBytes(4).toString('hex')}@example.test`,phone,passwordHash:await bcrypt.hash(password,12),role:'parent',active:true});
  const group=await CenterClassGroup.create({name:{bn:'পরীক্ষা',en:'Class'},academicYear:d.year,active:true});
  await CenterStudent.create({studentId:'DUES-TEST',name:{bn:'বকেয়া শিক্ষার্থী',en:'Dues learner'},guardianName:'Test parent',guardianPhone:phone,classGroup:group._id,startMonth:prior,feeHistory:[{effectiveFrom:prior,amount:1000}],status:'active'});
  await CenterStudent.create({studentId:'OTHER-TEST',name:{bn:'অন্য শিক্ষার্থী',en:'Other learner'},guardianName:'Other',guardianPhone:'01711000970',classGroup:group._id,startMonth:prior,feeHistory:[{effectiveFrom:prior,amount:9999}],status:'active'});
  await SiteSettingsContent.findOneAndUpdate({key:'main'},{$set:{phone:'01712345678'}},{upsert:true});
  const origin=`http://127.0.0.1:${await freePort()}`;
  server=spawn('./node_modules/.bin/next',['start','-H','127.0.0.1','-p',new URL(origin).port],{env:{...process.env,MONGODB_URI:uri,NEXTAUTH_SECRET:randomBytes(32).toString('base64'),NEXTAUTH_URL:origin,AUTH_URL:origin,AUTH_TRUST_HOST:'true',CENTER_DATA_MODE:'test',PREVIEW_WITHOUT_SERVICES:'0'},stdio:['ignore','pipe','pipe']});
  server.stdout?.on('data',x=>logs=(logs+x.toString()).slice(-3500));server.stderr?.on('data',x=>logs=(logs+x.toString()).slice(-3500));
  await new Promise<void>((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('STARTUP_TIMEOUT '+logs)),60000);const ready=(x:Buffer)=>{if(x.toString().includes('Ready in')){clearTimeout(timer);resolve()}};server!.stdout!.on('data',ready);server!.stderr!.on('data',ready);server!.once('exit',()=>reject(Error('SERVER_EXITED '+logs)))});
  const cookies=new Map<string,string>();async function req(path:string,init:RequestInit={}){const headers=new Headers(init.headers);if(cookies.size)headers.set('cookie',[...cookies].map(([k,v])=>`${k}=${v}`).join('; '));const response=await fetch(origin+path,{...init,headers,redirect:'manual'});for(const c of response.headers.getSetCookie()){const pair=c.split(';')[0],i=pair.indexOf('=');if(i>0)cookies.set(pair.slice(0,i),pair.slice(i+1))}return response}
  const csrf=await(await req('/api/auth/csrf')).json() as {csrfToken:string};const auth=await req('/api/auth/callback/credentials',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded',origin},body:new URLSearchParams({csrfToken:csrf.csrfToken,identifier:String(parent.email),password,callbackUrl:origin+'/en/parent'})});assert([200,302,303].includes(auth.status));
  const context=await browser.newContext();await context.addCookies([...cookies].map(([name,value])=>({name,value,url:origin})));
  const page=await context.newPage();page.setDefaultTimeout(60000);await page.goto(`${origin}/en/parent`,{waitUntil:'networkidle',timeout:180000});
  const card=page.locator('[data-parent-home-dues]');await card.waitFor({state:'visible'});
  const content=await card.innerText();assert(content.includes('2,000')&&content.includes('বকেয়া শিক্ষার্থী'),`Card content: ${content}`);
  assert(!content.includes('Other learner')&&!content.includes('9,999'),'no unrelated child or balance');
  assert.equal(await card.locator('[data-office-phone]').getAttribute('href'),'tel:01712345678','public contact setting wins');
  await context.close();console.log('Parent home dues: scoped two-month balance, public office phone, no unrelated child: passed');
}catch(error){console.error('Parent home dues browser failed:',error,'server:',logs);throw error}finally{await browser.close();if(server){server.kill('SIGTERM');await new Promise<void>(resolve=>{server!.once('exit',resolve);setTimeout(resolve,3000).unref()})}await mongoose.disconnect();await mongo?.stop()}}
main().catch(()=>{process.exitCode=1});
