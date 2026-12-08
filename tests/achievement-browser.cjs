/** Run against a running service-free preview; only synthetic/illustrative content. */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const sharp=require('sharp');
(async()=>{const browser=await chromium.launch();try{const page=await browser.newPage({viewport:{width:1700,height:1100}});const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto((process.env.UX_BASE_URL||'http://127.0.0.1:3000')+'/bn/achievement-preview',{waitUntil:'networkidle'});const name=page.getByLabel('শিক্ষার্থীর নাম (বাংলা)'), caption=page.getByLabel(/ছোট ক্যাপশন \(বাংলা\)/);await name.fill('মোঃ সাইফুল ইসলাম চৌধুরী');await caption.fill('তোমার সাফল্যে আমরা গর্বিত।\nআগামীর জন্য রইল শুভকামনা।');const formats=[['স্কয়ার · ১:১',1080,1080],['পোর্ট্রেট · ৪:৫',1080,1350],['লিংক প্রিভিউ · ১.৯১:১',1200,630]],designs=['চ্যাম্পিয়ন','ব্রাইট স্টার','পোলারয়েড','ট্রফি','মিনিমাল'];let count=0;for(const group of [false,true]){await name.fill(group?Array(3).fill('মোঃ সাইফুল ইসলাম চৌধুরী').join('\n'):'মোঃ সাইফুল ইসলাম চৌধুরী');for(const [ratio,width,height] of formats){await page.getByRole('button',{name:ratio}).click();for(const design of group?['চ্যাম্পিয়ন','ট্রফি']:designs){await page.getByRole('button',{name:design,exact:true}).click();await page.locator('.ach-raster-preview').waitFor({state:'visible',timeout:30000});if(group&&width===1200)assert.equal(await page.locator('.art-name').evaluate(e=>getComputedStyle(e).fontSize),'42px','Wide group names fell below 84 output pixels');const dl=page.waitForEvent('download',{timeout:30000});await page.getByRole('button',{name:'PNG ডাউনলোড'}).click();const stream=await (await dl).createReadStream();let buffers=[];for await(const chunk of stream)buffers.push(chunk);const meta=await sharp(Buffer.concat(buffers)).metadata();assert.equal(meta.width,width);assert.equal(meta.height,height);count++;}}}// Contemporary poster options must be actual raster exports too, in every Facebook aspect.
for(const [ratio,width,height] of formats){
  await page.getByRole('button',{name:ratio}).click();
  for(const design of ['রয়্যাল ইন্ডিগো','এমারেল্ড আর্চ','নিয়ন নাইট']){
    await page.getByRole('button',{name:design,exact:true}).click();
    assert.equal(await page.locator('.achievement-art').getAttribute('data-aspect'),ratio==='স্কয়ার · ১:১'?'1:1':ratio==='পোর্ট্রেট · ৪:৫'?'4:5':'1.91:1');
    assert.equal(await page.locator('.art-editorial-label').count(),1,'Modern poster lost its editorial signature');
    await page.locator('.ach-raster-preview').waitFor({state:'visible',timeout:10000}).catch(async error=>{
      const metrics=await page.locator('.achievement-art').evaluate(card=>Object.fromEntries(
        ['.art-info','.art-name','.art-title','.art-caption'].map(selector=>{
          const el=card.querySelector(selector);return [selector,{scrollHeight:el?.scrollHeight,clientHeight:el?.clientHeight,
            maxHeight:el&&getComputedStyle(el).maxHeight,fontSize:el&&getComputedStyle(el).fontSize}];
        })));
      console.error('Modern poster export diagnostics:',design,ratio,metrics,await page.locator('[role=status]').allTextContents());
      throw error;
    });
    const dl=page.waitForEvent('download',{timeout:30000});
    await page.getByRole('button',{name:'PNG ডাউনলোড'}).click();
    const stream=await (await dl).createReadStream();const buffers=[];
    for await(const chunk of stream)buffers.push(chunk);
    const image=await sharp(Buffer.concat(buffers)).metadata();
    assert.equal(image.width,width);assert.equal(image.height,height);count++;
  }
}
assert.deepEqual(errors,[]);console.log(`PASS: ${count} illustrative PNG exports, expected dimensions, wide group sample size and no page errors.`)}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
