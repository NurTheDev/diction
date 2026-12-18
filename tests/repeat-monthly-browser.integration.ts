/** Idea #5: disposable browser proof; a suggestion is not itself a payment. */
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
import {CenterClassGroup,CenterStudent,CenterPayment,CenterCashBatch} from '../src/models/CenterRecords';
import {dhakaCalendar} from '../src/lib/center/month-status';

function port():Promise<number>{return new Promise((resolve,reject)=>{const sock=createServer();sock.once('error',reject);sock.listen(0,'127.0.0.1',()=>{const address=sock.address();if(!address||typeof address==='string')return reject(Error('NO_PORT'));sock.close(()=>resolve(address.port))})})}
async function main(){
  let mongo:MongoMemoryReplSet|undefined,server:ChildProcess|undefined,logs='',activePage:Page|undefined;
  const browser=await chromium.launch();
  try{
    mongo=await MongoMemoryReplSet.create({replSet:{count:1}});
    const uri=mongo.getUri();await mongoose.connect(uri,{dbName:'dictioncoaching_test'});
    const current=dhakaCalendar(new Date()),prior=current.year-1;
    const hash=await bcrypt.hash('Test-Only-Repeat-2026!',12),email=`repeat-${randomBytes(6).toString('hex')}@example.test`;
    const admin=await User.create({name:'Test collector',email,passwordHash:hash,role:'superadmin',active:true});
    const group=await CenterClassGroup.create({name:{bn:'পরীক্ষার শ্রেণি',en:'Test class'},academicYear:current.year});
    const student=await CenterStudent.create({studentId:`TEST-${randomBytes(5).toString('hex')}`,name:{bn:'পরীক্ষার শিক্ষার্থী',en:'Test learner'},classGroup:group._id,guardianName:'Guardian',guardianPhone:'',startMonth:{year:prior,month:11},feeHistory:[{effectiveFrom:{year:prior,month:11},amount:1000},{effectiveFrom:{year:prior,month:12},amount:1200}],status:'active'});
    await CenterPayment.insertMany([
      {student:student._id,classGroupAtPayment:group._id,receivedBy:admin._id,type:'monthly',academicYear:prior,month:11,amount:1000,discount:100,receiptNo:'550',paidOn:`${prior}-11-05`,groupId:'last-receipt',status:'valid'},
      {student:student._id,classGroupAtPayment:group._id,receivedBy:admin._id,type:'other',otherLabel:'Books',academicYear:prior,amount:500,receiptNo:'550',paidOn:`${prior}-11-05`,groupId:'last-receipt',status:'valid'},
      {student:student._id,classGroupAtPayment:group._id,receivedBy:admin._id,type:'monthly',academicYear:prior,month:11,amount:2000,receiptNo:'549',paidOn:`${prior}-11-01`,groupId:'voided-receipt',status:'void'},
    ]);
    const origin=`http://127.0.0.1:${await port()}`;
    server=spawn('./node_modules/.bin/next',['start','-H','127.0.0.1','-p',new URL(origin).port],{env:{...process.env,MONGODB_URI:uri,NEXTAUTH_SECRET:randomBytes(32).toString('base64'),NEXTAUTH_URL:origin,AUTH_URL:origin,AUTH_TRUST_HOST:'true',CENTER_DATA_MODE:'test',PREVIEW_WITHOUT_SERVICES:'0'},stdio:['ignore','pipe','pipe']});
    server.stdout?.on('data',b=>logs=(logs+b.toString()).slice(-2400));server.stderr?.on('data',b=>logs=(logs+b.toString()).slice(-2400));
    await new Promise<void>((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('STARTUP_TIMEOUT')),60000);const ready=(b:Buffer)=>{if(b.toString().includes('Ready in')){clearTimeout(timer);resolve()}};server!.stdout!.on('data',ready);server!.stderr!.on('data',ready);server!.once('exit',()=>reject(Error('SERVER_EXITED')))});
    const cookies=new Map<string,string>();
    async function request(path:string,init:RequestInit={}){const headers=new Headers(init.headers);if(cookies.size)headers.set('cookie',[...cookies].map(([key,value])=>`${key}=${value}`).join('; '));const response=await fetch(origin+path,{...init,headers,redirect:'manual'});for(const cookie of response.headers.getSetCookie()){const pair=cookie.split(';')[0],i=pair.indexOf('=');if(i>0)cookies.set(pair.slice(0,i),pair.slice(i+1))}return response}
    const csrf=await (await request('/api/auth/csrf')).json() as {csrfToken:string};
    const auth=await request('/api/auth/callback/credentials',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded',origin},body:new URLSearchParams({csrfToken:csrf.csrfToken,identifier:email,password:'Test-Only-Repeat-2026!',callbackUrl:origin+'/en/admin/students/collect'})});
    assert([200,302,303].includes(auth.status),'Login failed');
    const context=await browser.newContext();await context.addCookies([...cookies].map(([name,value])=>({name,value,url:origin})));
    const page=await context.newPage();activePage=page;page.setDefaultTimeout(45000);
    await page.goto(`${origin}/en/admin/students/collect?student=${student._id}`,{waitUntil:'networkidle'});
    const offer=page.locator('[data-repeat-monthly]');await offer.waitFor({state:'visible'});
    assert((await offer.innerText()).includes('1,000'),'Uses valid monthly face amount, not net cash/void/extra');
    assert((await offer.innerText()).includes('1,200'),'Clearly states the different current due');
    await offer.getByRole('button',{name:/Same as last time/}).click();
    await page.getByRole('button',{name:/December/}).filter({hasText:'December'}).first().waitFor({state:'visible'});
    await page.waitForFunction((target)=>{
      const input=document.querySelector<HTMLInputElement>('.daily-student + label input.daily-year');
      return input?.value===target;
    },String(prior));
    const chip=page.locator('.daily-chips .chip-selected');await chip.filter({hasText:'December'}).waitFor({state:'visible'});
    assert((await chip.innerText()).includes('1,000'),'Draft must use previous face amount');
    assert.equal(await page.locator('[data-discount]').inputValue(),'','Discount is not copied');
    assert.equal(await CenterCashBatch.countDocuments(),0,'Clicking the shortcut must not take money');
    await mkdir('screenshots/speed-ideas',{recursive:true});
    await page.setViewportSize({width:1440,height:900});await page.screenshot({path:'screenshots/speed-ideas/idea-05-desktop.png',fullPage:true});
    await page.setViewportSize({width:360,height:800});await page.screenshot({path:'screenshots/speed-ideas/idea-05-phone.png',fullPage:true});
    await page.locator('.daily-payment-details input').first().fill('551');
    await page.locator('.daily-save').click();
    await page.locator('[data-receipt-code]').waitFor({state:'visible'});
    const written=await CenterPayment.findOne({student:student._id,academicYear:prior,month:12,status:'valid'}).lean<{amount:number;discount?:number}|null>();
    assert.equal(written?.amount,1000);assert.equal(written?.discount,0);
    assert.equal(await CenterPayment.countDocuments({student:student._id,receiptNo:'551',status:'valid'}),1,'Extras were not copied');
    assert.equal(await CenterCashBatch.countDocuments(),1,'Existing save path wrote exactly one receipt');
    await context.close();
    console.log('Repeat monthly browser passed: old-year selection, gross amount, mismatch warning, no auto-save, no copied extra/discount and normal receipt save.');
  }catch(error){
    if(activePage){
      console.error('Page state:',{url:activePage.url(),year:await activePage.locator('.daily-student + label input.daily-year').inputValue().catch(()=>'?'),offer:await activePage.locator('[data-repeat-monthly]').innerText().catch(()=>'?'),alert:await activePage.locator('[role="alert"]').allTextContents().catch(()=>[]),chips:await activePage.locator('.chip-selected').allTextContents().catch(()=>[])});
      await mkdir('screenshots/speed-ideas',{recursive:true});await activePage.screenshot({path:'screenshots/speed-ideas/idea-05-failure.png',fullPage:true}).catch(()=>{});
    }
    console.error('Repeat monthly browser failed:',error instanceof Error?error.message:error,'Server:',logs);throw error
  }
  finally{await browser.close();if(server){server.kill('SIGTERM');await new Promise<void>(resolve=>{server!.once('exit',resolve);setTimeout(resolve,3000).unref()})}await mongoose.disconnect();await mongo?.stop()}
}
main().catch(()=>{process.exitCode=1});
