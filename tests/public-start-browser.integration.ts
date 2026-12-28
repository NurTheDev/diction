/**
 * The public site's first path, as a visitor who is not signed in: home → my class → a free class with the class filled in.
 *
 * Run: npm run test-mode   (it prints TEST_ORIGIN)
 *      TEST_ORIGIN=… npm run test:public:start
 */
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {preflight} from './helpers/env-preflight';

async function run(){
  const origin=process.env.TEST_ORIGIN||'';
  if(!origin)throw Error('BLOCKED: start npm run test-mode, then give this suite its TEST_ORIGIN');
  await preflight({browser:true,origin,originTimeoutMs:60000,test:'tests/public-start-browser.integration.ts'});
  const browser=await chromium.launch();
  try{
    for(const [language,width] of [['bn',360],['en',390],['bn',1440]] as const){
      const page=await (await browser.newContext({viewport:{width,height:800}})).newPage();
      const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
      await page.goto(`${origin}/${language}`,{waitUntil:'networkidle'});
      const wide=()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
      assert.equal(await page.locator('dialog[open]').count(),0,'nothing stands between the visitor and the page');
      assert.equal(await page.locator('[data-class-picker] a').count(),11,'Class 4–12 and the two model tests, each once');
      assert.equal(await page.locator('[data-home-doors] a').count(),6);
      assert.ok(await wide()<=0,`home fits ${width}px`);
      // Every subject is there, the row moves by its buttons, and a visitor's own press stops the rolling.
      const row=page.locator('.home-subjects ul'),left=()=>row.evaluate(node=>node.scrollLeft);
      assert.equal(await row.locator('li').count(),18);
      await row.scrollIntoViewIfNeeded();
      assert.equal(await page.locator('[data-subject-play="true"]').count(),1,'it rolls');
      const buttons=page.locator('.subject-buttons button');
      await buttons.nth(2).click();await page.waitForTimeout(900);
      const moved=await left();assert.ok(moved>100,'next shows other subjects');
      assert.equal(await page.locator('[data-subject-play="false"]').count(),1);
      await page.waitForTimeout(3200);assert.equal(await left(),moved,'and it stays where the visitor put it');
      for(let i=0;i<12&&await left()<await row.evaluate(node=>node.scrollWidth-node.clientWidth)-4;i++){await buttons.nth(2).click();await page.waitForTimeout(700)}
      assert.ok(await row.locator('li').last().evaluate(node=>node.getBoundingClientRect().right<=innerWidth+1),'the last subject can be reached');
      assert.equal(await page.locator('.home-visit .contact-actions a').count(),3);
      const phone=width<600;
      assert.equal(await page.locator('.mobile-quick-bar').isVisible(),phone);
      assert.equal(await page.locator('.quick-whatsapp').isVisible(),!phone,'WhatsApp is offered once');

      await page.locator('[data-class-picker] a[href$="grade=5"]').click();
      await page.waitForURL(`**/${language}/courses?grade=5`);
      assert.equal(await page.locator('#grade').inputValue(),'5','the class that was tapped is chosen, not "all"');
      assert.ok(await wide()<=0,`courses fit ${width}px`);
      await page.locator('[data-course-trial]').click();
      await page.waitForURL(`**/${language}/trial-class?grade=5`);
      assert.equal(await page.locator('#trial-request-grade').inputValue(),'5','the class is already filled in');

      await page.goto(`${origin}/${language}/courses?grade=ssc-model-test`,{waitUntil:'networkidle'});
      assert.equal(await page.locator('#grade').inputValue(),'ssc-model-test','a model-test chip is kept too');
      await page.goto(`${origin}/${language}/trial-class?grade=99`,{waitUntil:'networkidle'});
      assert.equal(await page.locator('#trial-request-grade').inputValue(),'','an unknown class is asked, never guessed');
      await page.goto(`${origin}/${language}/contact`,{waitUntil:'domcontentloaded'});
      assert.match(await page.locator('.contact-actions a').first().getAttribute('href')||'',/^tel:/,'calling comes first');
      assert.ok(await wide()<=0,`contact fits ${width}px`);
      assert.deepEqual(errors,[]);
      await page.context().close();
    }
    console.log('Public start: no welcome screen, one tap per class, the class carried to the free-class form, WhatsApp once, three widths.');
  }finally{await browser.close()}
}
run().catch(error=>{console.error(error);process.exit(1)});
