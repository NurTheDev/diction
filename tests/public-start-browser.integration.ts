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
      assert.equal(await page.locator('[data-class-picker] li a').count(),11,'Class 4–12 and the two model tests, each once');
      assert.equal(await page.locator('[data-home-doors] a').count(),6);
      assert.ok(await wide()<=0,`home fits ${width}px`);
      // Every subject is there once for a reader, the rows move by themselves without a button, and a pointer stops them to read.
      const rows=page.locator('[data-subject-rows]'),first=rows.locator('li').first(),left=()=>first.evaluate(node=>node.getBoundingClientRect().left);
      assert.equal(await rows.locator('li:not([aria-hidden])').count(),18);
      assert.equal(await page.locator('.home-subjects button').count(),0);
      await rows.scrollIntoViewIfNeeded();
      const before=await left();await page.waitForTimeout(1000);assert.ok(await left()<before-15,'it moves by itself');
      for(const row of await rows.locator('ul').all())assert.ok(await row.evaluate(node=>node.scrollWidth/2>=node.parentElement!.clientWidth),'no empty end comes into view');
      assert.equal(await rows.locator('li:not([aria-hidden]) svg').count(),18);
      await rows.hover();const held=await left();await page.waitForTimeout(500);assert.ok(Math.abs(await left()-held)<1,'it waits under the pointer');
      // The drawn trip: four reasons, four stops that open their pages, and a bus that goes forward as the page goes down.
      assert.equal(await page.locator('[data-home-reasons] article svg').count(),4);
      assert.deepEqual(await page.locator('[data-climb] ol a').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('href')!.replace(/^\/(bn|en)/,''))),['/trial-class','/admission','/practice-tests','/portal']);
      const travelled=async(at:number)=>{await page.evaluate(part=>{const box=document.querySelector('[data-climb]')!.getBoundingClientRect();scrollTo({top:box.top+scrollY-innerHeight*part,behavior:'instant'})},at);await page.waitForTimeout(200);
        return page.locator('.climb-bus').evaluate(node=>parseFloat(getComputedStyle(node).offsetDistance))};
      const low=await travelled(.6);assert.ok(await travelled(.1)>low+10,'the bus climbs with the page');
      assert.equal(await page.locator('[data-home-stop] a[href$="/trial-class"]').count(),1);
      // The parent card is a sample and says so; the question answers itself on one tap, and another one follows.
      assert.match(await page.locator('[data-home-parents] figcaption').innerText(),language==='bn'?/নমুনা/:/Sample/i);// i18n-scan-allow
      const quiz=page.locator('[data-home-quiz]'),ask=await quiz.locator('h3').innerText();
      assert.equal(await quiz.locator('[data-quiz-answer]').count(),0,'nothing is given away first');
      await quiz.locator('.quiz-options button').first().click();
      await quiz.locator('[data-quiz-answer]').waitFor();
      assert.equal(await quiz.locator('[data-mark="right"]').count(),1,'the right one is always shown');
      await quiz.locator('[data-quiz-next]').click();
      assert.notEqual(await quiz.locator('h3').innerText(),ask);
      assert.equal(await quiz.locator('[data-mark]').count(),0,'the next question starts clean');
      // Another class group has its own question; both the group and the days in a row stay on this device.
      await quiz.locator('[data-quiz-level="big"]').click();
      assert.equal(await quiz.locator('[data-mark]').count(),0);
      await quiz.locator('.quiz-options button').nth(1).click();
      assert.match(decodeURIComponent(await quiz.locator('[data-quiz-share]').getAttribute('href')||''),/^https:\/\/wa\.me\/\?text=[^]+#quiz$/);
      await page.reload({waitUntil:'networkidle'});
      assert.equal(await quiz.locator('[data-quiz-level="big"]').getAttribute('aria-pressed'),'true');
      assert.equal(await quiz.locator('[data-quiz-streak]').getAttribute('data-quiz-streak'),'1');
      // The band under the first screen counts real days and only stands there when something is near.
      for(const row of await page.locator('[data-countdown]').all()){
        const days=Number(await row.getAttribute('data-left'));assert.ok(days>=0&&days<=366);
        assert.equal(await row.locator('.season-days b').count(),days?String(days).length:1);
      }
      // Results, opinions and articles are drawn only when the owner published some; nothing stands there empty.
      for(const [part,item] of [['home-success','li h3'],['home-opinions','blockquote'],['home-posts','li a[href*="/blog/"]']] as const){
        const block=page.locator(`[data-${part}]`);
        if(await block.count())assert.ok(await block.locator(item).count()>0,`${part} is never an empty frame`);
      }
      // The question box carries what was written to the study helper; nothing is sent before the visitor agrees there.
      const ask2=page.locator('[data-home-ask]');
      if(await ask2.count()){
        await ask2.locator('.ask-samples button').first().click();
        const written=await ask2.locator('input').inputValue();
        await ask2.locator('form button').click();
        await page.waitForURL(`**/${language}/study-buddy?q=*`);
        assert.ok(await page.locator('textarea, input').evaluateAll((nodes,text)=>nodes.some(node=>(node as HTMLInputElement).value===text),written),'the question is already written there');
        await page.goto(`${origin}/${language}`,{waitUntil:'networkidle'});
      }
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
      // Every other page is a place on the same road: its own drawing, the bus parked beside it, and the words clear of both.
      const places:Record<string,string>={about:'about',courses:'courses',teachers:'teachers',facilities:'facilities',contact:'contact','demo-classes':'demo-classes',blog:'blog',gallery:'gallery',notices:'notices',
        results:'results',alumni:'alumni',admission:'admission','admission/track':'track','trial-class':'trial','lecture-sheets':'lecture-sheets','practice-tests':'practice-tests','study-buddy':'study-buddy',privacy:'privacy',terms:'terms',
        verify:'receipt',login:'login','forgot-password':'password','no-such-page':'lost'};
      for(const [path,place] of Object.entries(places)){
        await page.goto(`${origin}/${language}/${path}`,{waitUntil:'domcontentloaded'});
        await page.locator('[data-scene]').first().waitFor({state:'attached'});
        assert.deepEqual(await page.locator('[data-scene]').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('data-scene'))),[place],path);
        assert.equal(await page.locator('h1').count(),1,`${path} has one title`);
        assert.ok(await wide()<=0,`${path} fits ${width}px`);
        const touching=await page.evaluate(()=>{const art=document.querySelector('.page-place')!.getBoundingClientRect();
          return [...document.querySelectorAll('.page-hero-copy > *')].filter(node=>{const box=document.createRange();box.selectNodeContents(node);
            return [...box.getClientRects()].some(line=>line.right>art.left+6&&line.bottom>art.top+24&&line.top<art.bottom)}).length});
        assert.equal(touching,0,`${path}: the drawing never covers the words at ${width}px`);
      }
      assert.deepEqual(errors,[]);
      await page.context().close();
    }
    console.log('Public start: no welcome screen, one tap per class, the class carried to the free-class form, WhatsApp once, a place on the road for every page, three widths.');
  }finally{await browser.close()}
}
run().catch(error=>{console.error(error);process.exit(1)});
