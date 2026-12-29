/** Run against a running service-free preview; only synthetic/illustrative content. */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const sharp=require('sharp');
const PAPER={'দুই ভাগ':[5,63,47],'বোল্ড':[184,15,24]};
(async()=>{
  const browser=await chromium.launch();
  try{
    const page=await browser.newPage({viewport:{width:1700,height:1100}}),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto((process.env.UX_BASE_URL||'http://127.0.0.1:3000')+'/bn/achievement-preview',{waitUntil:'networkidle'});
    const name=page.getByLabel('শিক্ষার্থীর নাম (বাংলা)'),title=page.getByLabel('অর্জনের শিরোনাম (বাংলা)'),caption=page.getByLabel(/ছোট ক্যাপশন \(বাংলা\)/);
    const one='মোঃ সাইফুল ইসলাম চৌধুরী',long='বিভাগীয় পর্যায়ের আন্তঃস্কুল বিজ্ঞান মেলা ও বিতর্ক প্রতিযোগিতায় প্রথম স্থান অর্জন';
    const words=[
      {name:one,title:'মাসিক পরীক্ষায় প্রথম',caption:'তোমার সাফল্যে আমরা গর্বিত।'},
      {name:Array(6).fill(one).join('\n'),title:long,caption:'তোমার সাফল্যে আমরা গর্বিত। আগামীর জন্য রইল অনেক শুভকামনা ও ভালোবাসা।'},
    ];
    const formats=[['স্কয়ার · ১:১','1:1',1080,1080],['পোর্ট্রেট · ৪:৫','4:5',1080,1350],['লিংক প্রিভিউ · ১.৯১:১','1.91:1',1200,630]],designs=['কভার','ফ্রেম','দুই ভাগ','সম্মাননা','আর্চ','বোল্ড','সংবাদ','অ্যালবাম','রাতের আলো','আনন্দ'];
    let count=0;
    for(const text of words){
      await name.fill(text.name);await title.fill(text.title);await caption.fill(text.caption);
      for(const [ratio,aspect,width,height] of formats){
        await page.getByRole('button',{name:ratio}).click();
        for(const design of designs){
          await page.getByRole('button',{name:design,exact:true}).click();
          const card=page.locator('.ae-stage .pro-card'),at=`${design} ${aspect} ${text.name.length}`;
          assert.equal(await card.getAttribute('data-aspect'),aspect);
          // Every word inside its place: the picture is only drawn when it all fits.
          await page.locator('.ach-raster-preview').waitFor({state:'visible',timeout:30000}).catch(async error=>{console.error('No picture:',at,await page.locator('[role=status]').allTextContents());throw error});
          assert.equal(await card.locator('[data-overflow="true"]').count(),0,at);
          const [download]=await Promise.all([page.waitForEvent('download',{timeout:30000}),page.getByRole('button',{name:'PNG ডাউনলোড'}).click()]);
          const chunks=[];for await(const chunk of await download.createReadStream())chunks.push(chunk);
          const image=await sharp(Buffer.concat(chunks)).metadata();
          assert.deepEqual([image.width,image.height],[width,height],at);count++;
          // The card's own colour is in the picture, not white under white letters.
          if(PAPER[design]){const {data}=await sharp(Buffer.concat(chunks)).removeAlpha().extract({left:6,top:height-8,width:1,height:1}).raw().toBuffer({resolveWithObject:true});assert.deepEqual([...data],PAPER[design],at)}
          if(process.env.CARD_SHOTS)await sharp(Buffer.concat(chunks)).toFile(`${process.env.CARD_SHOTS}/card-${words.indexOf(text)}-${designs.indexOf(design)}-${width}x${height}.png`);
        }
      }
    }
    assert.deepEqual(errors,[]);console.log(`PASS: ${count} illustrative PNG exports of the ten designs, one name and six long ones, expected dimensions and no page errors.`);
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
