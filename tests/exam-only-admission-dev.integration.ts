/** Turbopack smoke: the standalone intake must render as a client component in development mode. */
import assert from 'node:assert/strict';
import {chromium} from 'playwright';

async function main(){
  if(process.env.CENTER_DATA_MODE!=='test'||!process.env.TEST_MONGO_URI)throw Error('Disposable test database required');
  const origin=process.env.TEST_ORIGIN;
  if(origin!=='http://localhost:3001')throw Error('Run only against the disposable development server on port 3001');
  const browser=await chromium.launch();
  try{
    const context=await browser.newContext();
    const csrfResponse=await context.request.get(`${origin}/api/auth/csrf`,{timeout:180000});
    assert.equal(csrfResponse.ok(),true,'development server answers auth requests');
    const csrf=await csrfResponse.json() as {csrfToken:string};
    await context.request.post(`${origin}/api/auth/callback/credentials`,{
      timeout:180000,headers:{origin,'content-type':'application/x-www-form-urlencoded'},
      form:{csrfToken:csrf.csrfToken,identifier:'demo-admin@example.test',password:'DemoOnly-2026!',callbackUrl:`${origin}/bn/admin`},
    });
    const page=await context.newPage();
    const errors:string[]=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto(`${origin}/bn/admin/center-exams/exam-only/new`,{waitUntil:'domcontentloaded',timeout:240000});
    try{await page.locator('[data-exam-only-create] [name=name]').waitFor({timeout:120000})}
    catch(e){throw Error(`The development page did not render its exam-only admission form: ${(await page.locator('body').innerText()).slice(0,800)}`,{cause:e})}
    assert.deepEqual(errors,[],'client component renders without a Turbopack runtime error');
    console.log('Turbopack development smoke: the exam-only admission form renders for an authenticated admin.');
    await context.close();
  }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
