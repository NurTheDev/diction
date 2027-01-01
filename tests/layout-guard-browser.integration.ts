/**
 * The layout guard: thirteen busy screens at phone, tablet, laptop and desktop width, in Bangla and English.
 *
 *  1. no page is wider than the window;
 *  2. the help box and the account menu open inside the window;
 *  3. the number and the buttons of a list row are never cut off, and neither is the CV table's;
 *  4. two links or badges in one table cell never touch;
 *  5. form fields beside each other start at the same height, and the student menu reads from the left with nothing outside it.
 *  6. no box to type in covers the next one or runs out of its panel.
 *
 * It adds a few made-up rows with awkward long names, and removes only those at the end.
 *
 * Run: npm run test-mode   (it prints TEST_ORIGIN, TEST_MONGO_URI and TEST_MONGO_DB)
 *      TEST_ORIGIN=… TEST_MONGO_URI=… TEST_MONGO_DB=… npm run test:layout
 */
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {chromium,type BrowserContext} from 'playwright';
import {preflight,testDbName} from './helpers/env-preflight';
import {User} from '../src/models/User';
import {CenterClassGroup,CenterStudent} from '../src/models/CenterRecords';
import {Lead} from '../src/models/Lead';
import {Batch} from '../src/models/Academic';
import {TeacherCandidate} from '../src/models/TeacherCandidate';
import {CenterExpense} from '../src/models/CenterExpense';
import {dhakaDay} from '../src/lib/admin/today';
import {monthBefore} from '../src/lib/reports/profit';

const WIDTHS=[360,768,1366,1600,1920],LANGUAGES=['bn','en'] as const,AT_ONCE=4;
const ADMIN_PAGES=['/admin','/admin/leads','/admin/students','/admin/students/dues','/admin/permissions','/admin/teacher-cvs','/admin/teacher-cvs/find?subject=math','/admin/batches','/admin/classes','/admin/center-exams?new=1','/admin/reports/profit'];
const TEACHER_PAGE='/teacher/voice-notes';
/** Pages whose rows must be there, or the cell check would pass on an empty table. */
const ROWS:Record<string,string>={'/admin/leads':'.list-table tbody tr.list-row','/admin/students':'.list-table tbody tr.list-row','/admin/students/dues':'.list-table tbody tr.list-row','/admin/teacher-cvs':'[data-cv-row]','/admin/teacher-cvs/find?subject=math':'[data-cv-find-rows] tbody tr','/admin/batches':'.admin-table tbody tr:has([data-batch-unlinked])'};

async function run(){
  const origin=process.env.TEST_ORIGIN||'',uri=process.env.TEST_MONGO_URI||'';
  if(!origin||!uri)throw Error('BLOCKED: start npm run test-mode, then give this suite its TEST_ORIGIN and TEST_MONGO_URI');
  await preflight({mongo:true,browser:true,origin,originTimeoutMs:60000,test:'tests/layout-guard-browser.integration.ts'});
  await mongoose.connect(uri,{dbName:testDbName()});
  const tag=randomBytes(4).toString('hex'),password=randomBytes(20).toString('base64url'),hash=await bcrypt.hash(password,12);
  const mail=(role:string)=>`layout-${role}-${tag}@example.test`;
  const day=dhakaDay(),[year]=day.split('-').map(Number),long='মোঃ আব্দুল্লাহ আল মামুন চৌধুরী হাসান';
  const browser=await chromium.launch();
  const wrong:string[]=[];let looked=0;
  try{
    const [admin,teacher]=await Promise.all((['admin','teacher'] as const).map(role=>
      User.create({name:`Layout ${role}`,email:mail(role),passwordHash:hash,role,active:true})));
    const group=await CenterClassGroup.create({name:{bn:`নবম শ্রেণি ${tag}`,en:`Class Nine ${tag}`},academicYear:year,teachers:[teacher._id],active:true});
    const startMonth={year:year-1,month:10};
    await CenterStudent.create([0,1,2].map(index=>({studentId:`LG-${tag}-${index}`,name:{bn:index?`${long} ${index}`:'রাহুল',en:''},classGroup:group._id,startMonth,
      admissionDate:`${year-1}-10-05`,guardianName:'নমুনা অভিভাবক',guardianPhone:`0171100010${index}`,school:'মিরপুর গার্লস আইডিয়াল ল্যাবরেটরি ইনস্টিটিউট',
      feeHistory:[{effectiveFrom:startMonth,amount:1500}],status:'active'})));
    await Lead.create([0,1,2].map(index=>({leadId:`V-LG-${tag}-${index}`,date:day,studentName:index?`${long} ${index}`:'রাহুল',createdBy:admin._id,
      phones:[{normalized:`0181100010${index}`,original:`0181100010${index}`}],classLabel:'SSC 2027',school:'Mirpur Girls\' Ideal Laboratory Institute',
      status:['new','interested','no_answer'][index],nextFollowUp:day})));
    await TeacherCandidate.create([0,1].map(index=>({candidateId:`CV-LG-${tag}-${index}`,name:long,phones:[{normalized:`0191100010${index}`,original:`0191100010${index}`}],
      university:'Shahjalal University of Science and Technology',department:'Applied Chemistry and Chemical Engineering',receivedDate:day,status:'new',
      subjectsText:'x',subjects:['math','physics','chemistry','biology','english'],classLevels:['8','9','10'],expectedSalary:8000})));

    await CenterExpense.create({paidOn:`${monthBefore(day.slice(0,7))}-01`,category:'salary',amount:12000,payee:`${long} ${tag}`,recordedBy:admin._id});
    await Batch.create({titleBn:`সকল বিষয় ${tag}`,titleEn:`All subjects ${tag}`,grade:'4',teacher:teacher._id,active:true});

    const signIn=async(role:'admin'|'teacher'):Promise<BrowserContext>=>{
      const context=await browser.newContext();
      for(let attempt=0;attempt<4;attempt++){
        const {csrfToken}=await (await context.request.get(`${origin}/api/auth/csrf`)).json() as {csrfToken:string};
        await context.request.post(`${origin}/api/auth/callback/credentials`,{form:{csrfToken,identifier:mail(role),password,callbackUrl:`${origin}/bn`}});
        if((await (await context.request.get(`${origin}/api/auth/session`)).json())?.user)return context;
        await new Promise(resolve=>setTimeout(resolve,1500));
      }
      throw Error(`sign-in as ${role} failed`);
    };
    // One after the other: the login limit answers "busy" to a crowd.
    const boss=await signIn('admin'),tutor=await signIn('teacher');
    const jobs=LANGUAGES.flatMap(language=>[...ADMIN_PAGES,TEACHER_PAGE].flatMap(path=>WIDTHS.map(width=>({language,path,width}))));
    // Three narrow columns: the search box once lay over the class box here.
    jobs.push({language:'bn',path:'/admin/students',width:820});

    const look=async({language,path,width}:typeof jobs[number])=>{
      const page=await (path===TEACHER_PAGE?tutor:boss).newPage(),where=`${language} ${path} at ${width}px`;
      const fail=(text:string)=>wrong.push(`${where}: ${text}`);
      page.on('pageerror',error=>fail(`script error: ${error.message.slice(0,160)}`));
      try{
        page.setDefaultTimeout(15000);
        await page.setViewportSize({width,height:width===360?740:800});
        await page.goto(`${origin}/${language}${path}`,{waitUntil:'load',timeout:120000});
        assert.equal(new URL(page.url()).pathname,`/${language}${path.split('?')[0]}`,`${where}: the page opens`);
        await page.locator('main').first().waitFor();
        if(path.startsWith('/admin/center-exams'))await page.locator('#exam-basics .exf-field select:visible').first().waitFor();
        if(ROWS[path])await page.locator(ROWS[path]).first().waitFor();
        await page.evaluate(()=>document.fonts.ready.then(()=>undefined));
        const sideways=()=>page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth);
        if(await sideways()>0)fail(`the page is ${await sideways()}px wider than the window`);
        const cut=await page.evaluate(selector=>selector?[...document.querySelectorAll<HTMLElement>(`${selector} > td`)]
          .filter(cell=>cell.offsetWidth>0)
          .filter(cell=>{
            const box=cell.getBoundingClientRect();
            return cell.scrollWidth>cell.clientWidth+1||[...cell.querySelectorAll('a,button')].some(item=>{
              const at=item.getBoundingClientRect();return at.width>0&&(at.right>box.right+1||at.left<box.left-1);
            });
          }).map(cell=>`${cell.className||'td'} "${cell.innerText.replace(/\s+/g,' ').slice(0,30)}"`).slice(0,3):[],ROWS[path]||'');
        const touching=await page.evaluate(()=>[...document.querySelectorAll<HTMLElement>('td')].flatMap(cell=>{
          // The ⋯ button has no border of its own, so it may sit right beside Edit.
          const parts=[...cell.querySelectorAll<HTMLElement>(':scope > :not(.pop-more)')].map(part=>({at:part.getBoundingClientRect()})).filter(({at})=>at.width>1&&at.height>1);
          return parts.slice(1).filter(({at},index)=>{
            const last=parts[index].at;
            return at.left<last.right+4&&at.right>last.left-4&&at.top<last.bottom-1&&at.bottom>last.top+1;
          }).map(()=>cell.innerText.replace(/\s+/g,' ').slice(0,40));
        }).slice(0,3));
        if(touching.length)fail(`stuck together: ${touching.join(', ')}`);
        if(cut.length)fail(`cut off: ${cut.join(', ')}`);
        const uneven=await page.evaluate(()=>[...document.querySelectorAll('.exf-grid')].flatMap(grid=>{
          const fields=[...grid.querySelectorAll<HTMLElement>(':scope > .exf-field')].map(field=>({at:field.getBoundingClientRect(),
            box:field.querySelector('select,input:not([type=hidden])')!.getBoundingClientRect(),name:field.querySelector('.exf-label')?.textContent||''}));
          return fields.slice(1).filter(({at,box},index)=>Math.abs(at.top-fields[index].at.top)<2
            &&(Math.abs(box.top-fields[index].box.top)>1||Math.abs(box.height-fields[index].box.height)>1)).map(field=>field.name);
        }));
        if(uneven.length)fail(`not in line with the field beside it: ${uneven.join(', ')}`);
        const covered=await page.evaluate(()=>{
          const boxes=[...document.querySelectorAll<HTMLInputElement>('main :is(input,select,textarea):not([type=hidden],[type=checkbox],[type=radio],[type=file])')]
            .filter(item=>item.checkVisibility()&&item.offsetWidth>8).map(item=>({item,name:item.name||item.id,at:item.getBoundingClientRect()}));
          return boxes.flatMap(({item,name,at})=>{
            const panel=item.closest('.admin-panel')?.getBoundingClientRect();
            return [...(panel&&at.right>panel.right+1&&!item.closest('.admin-table-wrap')?[`${name} runs out of its panel`]:[]),
              ...boxes.filter(next=>next.item!==item&&at.left<next.at.left&&at.right>next.at.left+2&&at.top<next.at.bottom-2&&at.bottom>next.at.top+2).map(next=>`${name} covers ${next.name}`)];
          }).slice(0,3);
        });
        if(covered.length)fail(covered.join(', '));
        if(path==='/admin/students'){
          await page.locator('.student-table .pop-more:visible button, .student-table .pop-more:visible summary').first().click();
          await page.locator('[data-more-remove-toggle]:visible').first().click();
          await page.locator('[data-month-choose=leave]:visible').first().waitFor();
          const odd=await page.evaluate(()=>{
            const form=[...document.querySelectorAll<HTMLElement>('.student-menu-remove .pop-inline')].find(item=>item.offsetWidth>0)!,box=form.getBoundingClientRect();
            return [...(getComputedStyle(form).textAlign==='right'?['the menu text is on the right']:[]),
              ...[...form.querySelectorAll<HTMLElement>('*')].filter(item=>{const at=item.getBoundingClientRect();
                return at.width>0&&(at.right>box.right+1||at.left<box.left-1)}).map(item=>`outside the menu: ${item.innerText||item.tagName}`)].slice(0,3);
          });
          if(odd.length)fail(odd.join(', '));
          await page.keyboard.press('Escape');
        }
        /* An add box covers the page, so it is closed before the top bar is tried. */
        const added=page.locator('dialog.form-box[open]');
        if(await added.count()){await page.keyboard.press('Escape');await added.waitFor({state:'detached'})}
        if(path!==TEACHER_PAGE)for(const [name,button,box] of [
          ['the help box','.tph details.admin-help-panel > summary:visible','.admin-help-popover:visible'],
          ['the account menu','.tph-user > summary:visible','.tph-drop:visible'],
        ]){
          await page.locator(button).first().click();
          const open=page.locator(box).first();await open.waitFor({state:'visible'});
          const at=(await open.boundingBox())!;
          if(at.x<0||at.y<0||at.x+at.width>width+0.5)fail(`${name} opens outside the window (${Math.round(at.x)} to ${Math.round(at.x+at.width)})`);
          await page.locator(button).first().click();
        }
        looked++;
      }catch(error){fail((error as Error).message.split('\n')[0].slice(0,200))}
      finally{await page.close()}
    };
    await Promise.all(Array.from({length:AT_ONCE},async()=>{for(let job=jobs.shift();job;job=jobs.shift())await look(job)}));
    assert.deepEqual(wrong,[],`${wrong.length} layout faults`);
    console.log(`Layout guard: ${looked} screens looked at — thirteen pages, five widths, two languages. None is wider than its window, the help box and the account menu open inside it, no number or row button is cut off, and nothing in a table cell touches its neighbour, and no form box covers the next one.`);
  }finally{
    await browser.close();
    const mine=new RegExp(tag);
    await Promise.all([User.collection.deleteMany({email:mine}),CenterClassGroup.collection.deleteMany({'name.en':mine}),CenterStudent.collection.deleteMany({studentId:mine}),
      Lead.collection.deleteMany({leadId:mine}),TeacherCandidate.collection.deleteMany({candidateId:mine}),Batch.collection.deleteMany({titleEn:mine}),CenterExpense.collection.deleteMany({payee:mine})]);
    await mongoose.disconnect();
  }
}
run().then(()=>process.exit(0)).catch(error=>{console.error(error);process.exit(1)});
