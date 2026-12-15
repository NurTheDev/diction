/** Focused statement-vs-live-dues regression at the December/January month boundary.
 * Runs only against test mode's disposable DB; never sends SMS or edits real data. */
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import {chromium} from 'playwright';
import {preflight,testDbName} from './helpers/env-preflight';
import {dhakaCalendar} from '../src/lib/center/month-status';
import {liveClassDues} from '../src/lib/center/dues-query';
import {CenterClassGroup,CenterPayment,CenterSettings,CenterStudent} from '../src/models/CenterRecords';
import {User} from '../src/models/User';

async function run(){
  const origin=process.env.TEST_ORIGIN||'http://127.0.0.1:3100';
  await preflight({mongo:true,browser:true,origin,originTimeoutMs:process.env.TEST_ORIGIN?60000:8000,
    test:'ledger statement browser — start disposable test mode first and set TEST_ORIGIN and TEST_MONGO_URI'});
  const shared=process.env.TEST_MONGO_URI;
  const mongo=shared?null:await MongoMemoryReplSet.create({replSet:{count:1}});
  await mongoose.connect(shared||mongo!.getUri(),{dbName:testDbName()});
  const browser=await chromium.launch();
  try{
    const now=new Date(),today=dhakaCalendar(now),year=today.year-1;
    const id=randomBytes(6).toString('hex'),password=randomBytes(16).toString('base64url');
    const actor=await User.create({name:'Ledger regression admin',email:`ledger-${id}@example.test`,
      passwordHash:await bcrypt.hash(password,12),role:'admin',active:true});
    const group=await CenterClassGroup.create({name:{bn:`হিসাব ${id}`,en:`Ledger ${id}`},academicYear:year,active:true});
    const student=await CenterStudent.create({studentId:`LEDGER-${id}`,name:{bn:'হিসাব পরীক্ষার শিক্ষার্থী',en:'Ledger test student'},
      classGroup:group._id,startMonth:{year,month:12},feeHistory:[{effectiveFrom:{year,month:12},amount:1000}],
      guardianPhone:'01712345678'});
    await CenterSettings.updateOne({key:'main'},{$set:{dueDay:1}},{upsert:true});
    await CenterPayment.create({student:student._id,classGroupAtPayment:group._id,type:'monthly',
      academicYear:year,month:12,amount:1000,receiptNo:`LEDGER-${id}`,
      paidOn:`${year}-12-10`,receivedBy:actor._id,groupId:`ledger-${id}`,status:'valid'});
    const context=await browser.newContext();
    try{
      const csrf=await (await context.request.get(`${origin}/api/auth/csrf`)).json() as {csrfToken:string};
      await context.request.post(`${origin}/api/auth/callback/credentials`,{timeout:180000,maxRedirects:0,
        headers:{origin,'content-type':'application/x-www-form-urlencoded'},
        form:{csrfToken:csrf.csrfToken,identifier:`ledger-${id}@example.test`,password,callbackUrl:`${origin}/bn/admin`}});
      assert.ok((await (await context.request.get(`${origin}/api/auth/session`)).json() as {user?:unknown}).user);
      const page=await context.newPage();
      await page.goto(`${origin}/bn/admin/reports/statement/${student._id}`,{waitUntil:'domcontentloaded',timeout:180000});
      const entries=page.locator('[data-ledger-row]');
      await entries.first().waitFor({timeout:90000});
      const assessments=await page.locator('[data-ledger-kind="assessment"]').evaluateAll(nodes=>
        nodes.map(node=>node.getAttribute('data-ledger-date')));
      const expected=[`${year}-12-01`,...Array.from({length:today.month},(_,m)=>
        `${today.year}-${String(m+1).padStart(2,'0')}-01`)];
      assert.deepEqual(assessments,expected,'December must remain in its own year and January follow it exactly once');
      const lastRunning=Number(await entries.last().getAttribute('data-running'));
      const outstanding=Number(await page.locator('[data-summary-outstanding]').getAttribute('data-outstanding'));
      assert.equal(outstanding,today.month*1000,'the previous December receipt clears only its own month');
      assert.equal(lastRunning,outstanding,'the rendered statement ends at its displayed balance');
      if(today.day>1){
        const dues=await liveClassDues(String(group._id),now);
        assert.equal(dues.rows.find(row=>String(row.student._id)===String(student._id))?.total,outstanding,
          'after the due day, the live dues engine and the statement agree');
      }
      assert.equal(await CenterPayment.countDocuments({student:student._id}),1,'viewing the statement creates no payment');
    }finally{await context.close()}
  }finally{await browser.close();await mongoose.disconnect();await mongo?.stop()}
  console.log('Ledger statement: December/January assessment dates and final running balance agree with the live dues engine.');
}
void run().catch(error=>{console.error(error);process.exitCode=1});
