/**
 * Two owner requests of 2026-12-28, in a real browser:
 *  1. a teacher who was given visitor work sees the visitors with their numbers and records the result;
 *     without the permission or such work the page, the door and the numbers are not there;
 *  2. the WhatsApp groups of every class and shift: numbers, marks, contacts file, links, message, QR poster, and the join button at home.
 *
 * Needs a running test-mode app: TEST_ORIGIN and TEST_MONGO_URI (docs/STALE-TESTS.md).
 */
import assert from 'node:assert/strict';
import {randomBytes,randomInt} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import {chromium} from 'playwright';
import {User} from '../src/models/User';
import {Lead} from '../src/models/Lead';
import {WorkTask} from '../src/models/WorkTask';
import {CenterClassGroup,CenterStudent} from '../src/models/CenterRecords';
import {dhakaDay} from '../src/lib/admin/today';
import {dhakaCalendar} from '../src/lib/center/month-status';

const origin=process.env.TEST_ORIGIN,uri=process.env.TEST_MONGO_URI,shots=process.env.SHOT_DIR;
if(!origin||!uri||!/127\.0\.0\.1|localhost/.test(uri))throw Error('Set TEST_ORIGIN and a local TEST_MONGO_URI');
const tag=randomBytes(4).toString('hex'),password='Teacher-Visitors-2026!',phone=()=>`017${String(randomInt(1e8)).padStart(8,'0')}`;

async function main(){
  await mongoose.connect(uri!,{dbName:process.env.TEST_MONGO_DB||'dictioncoaching_test'});
  const browser=await chromium.launch(),hash=await bcrypt.hash(password,12),today=dhakaDay(),{year}=dhakaCalendar(new Date());
  const [adminPhone,parentPhone,studentPhone,leadPhone,laterPhone]=[phone(),phone(),phone(),phone(),phone()];
  const person=(name:string,role:string,extra={})=>User.create({name:`${name} ${tag}`,email:`${name}-${tag}@example.test`,passwordHash:hash,role,active:true,...extra});
  const [admin,teacher,parent]=[await person('admin','superadmin',{phone:adminPhone}),await person('teacher','teacher'),await person('parent','parent',{phone:parentPhone})];
  const group=await CenterClassGroup.create({name:{bn:`ক্লাস ৮ ${tag}`,en:`Class 8 ${tag}`},academicYear:year,active:true,shift:'সকাল',shifts:['morning','day']}); // i18n-scan-allow
  const senior=await CenterClassGroup.create({name:{bn:`দ্বাদশ শ্রেণি ${tag}`,en:`Class 12 ${tag}`},level:'Class 12',academicYear:year,active:true,shift:'সকাল',shifts:['morning','day','evening']}); // i18n-scan-allow
  const student=await CenterStudent.create({studentId:`WA-${tag}`,name:{bn:'Rahim Test',en:'Rahim Test'},classGroup:group._id,examShift:'morning',guardianPhone:parentPhone,studentPhone,
    startMonth:{year,month:1},feeHistory:[{effectiveFrom:{year,month:1},amount:1000}]});
  const lead=(name:string,number:string,nextFollowUp:string|null)=>Lead.create({leadId:`V-T-${name}-${tag}`,date:today,studentName:`${name} ${tag}`,phones:[{normalized:number,original:number,whatsapp:true}],nextFollowUp});
  const [due,later]=[await lead('Due',leadPhone,today),await lead('Later',laterPhone,null)];
  const task=()=>WorkTask.create({title:`Call ${tag}`,kind:'visitor',assignee:teacher._id,assignedBy:admin._id,dueDay:today});
  try{
    const login=async(user:{email?:string|null},viewport={width:1280,height:860})=>{
      const context=await browser.newContext({viewport,acceptDownloads:true});
      const {csrfToken}=await (await context.request.get(`${origin}/api/auth/csrf`)).json() as {csrfToken:string};
      await context.request.post(`${origin}/api/auth/callback/credentials`,{form:{csrfToken,identifier:user.email!,password,callbackUrl:`${origin}/en`}});
      const page=await context.newPage();page.setDefaultTimeout(30000);return page;
    };
    const shot=async(page:Awaited<ReturnType<typeof login>>,name:string)=>{if(shots)await page.screenshot({path:`${shots}/${name}.png`,fullPage:name.startsWith('teacher')||name.startsWith('whatsapp')||name.startsWith('parent')})};
    const wide=(page:Awaited<ReturnType<typeof login>>)=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);

    // Closed until the owner opens it.
    const desk=await login(teacher,{width:390,height:844});
    await desk.goto(`${origin}/en/teacher/visitors`,{waitUntil:'networkidle'});
    assert.equal(new URL(desk.url()).pathname,'/en/teacher');
    assert.equal(await desk.locator('a[href$="/teacher/visitors"]').count(),0,'no door that bounces');

    // Visitor work opens it by itself, with the numbers.
    const work=await task();
    await desk.goto(`${origin}/en/teacher`,{waitUntil:'networkidle'});
    await shot(desk,'teacher-home');
    await desk.locator('a[href$="/teacher/visitors"]').first().click();
    const card=desk.locator(`[data-teacher-visitor="${due._id}"]`);await card.waitFor();
    assert.equal(await card.locator('[data-visitor-number]').innerText(),leadPhone,'the number itself is on the screen');
    assert.equal(await card.locator('[data-visitor-number]').getAttribute('href'),`tel:+88${leadPhone}`);
    assert.equal(await card.locator('[data-visitor-whatsapp]').getAttribute('href'),`https://wa.me/88${leadPhone}`);
    assert.equal(await desk.locator(`[data-teacher-visitor="${later._id}"]`).count(),0,'nobody without a call day today');
    assert.ok(await wide(desk)<=0);await shot(desk,'teacher-visitors');
    await card.locator('[data-teacher-coming]').click();await card.waitFor({state:'detached'});
    assert.equal((await Lead.findById(due._id))?.status,'interested');

    // Every open visitor, by name, and a note.
    await desk.goto(`${origin}/bn/teacher/visitors?view=all&q=${encodeURIComponent(`Later ${tag}`)}`,{waitUntil:'networkidle'});
    const other=desk.locator(`[data-teacher-visitor="${later._id}"]`);await other.waitFor();
    const note=other.locator('details').last();await note.locator('summary').click();
    await note.locator('input[name="text"]').fill('Will ask the father');await note.locator('button').click();
    await other.locator('[role="status"]').waitFor();
    assert.equal((await Lead.findById(later._id))?.notes.at(-1)?.text,'Will ask the father');
    await shot(desk,'teacher-visitors-bn');
    await desk.goto(`${origin}/en/teacher/visitors?view=all&q=${laterPhone}`,{waitUntil:'networkidle'});
    assert.equal(await desk.locator('.tv-search input[type="search"]').inputValue(),'','a number is never searched from the address');
    assert.equal(await desk.locator('.admin-feedback.error').count(),1);

    // The work is confirmed: the door closes again. Then the owner gives the permission by hand.
    await WorkTask.updateOne({_id:work._id},{$set:{status:'verified'}});
    await desk.goto(`${origin}/en/teacher/visitors`,{waitUntil:'networkidle'});assert.equal(new URL(desk.url()).pathname,'/en/teacher');
    const office=await login(admin);
    await office.goto(`${origin}/en/admin/permissions?person=${teacher._id}`,{waitUntil:'networkidle'});
    assert.ok(await office.locator('text=Visitors and calls').count()>0,'the permission is on the page');
    await shot(office,'permissions');
    await User.updateOne({_id:teacher._id},{$set:{'featurePermissions.visitors':'read'}});
    await desk.goto(`${origin}/en/teacher/visitors?view=all&q=${encodeURIComponent(`Later ${tag}`)}`,{waitUntil:'networkidle'});
    assert.equal(await other.locator('[data-visitor-number]').innerText(),laterPhone);
    assert.equal(await other.locator('button').count(),0,'read shows the number and no buttons');

    // The desk's own call list prints the numbers too.
    await Lead.updateOne({_id:later._id},{$set:{nextFollowUp:today}});
    await office.goto(`${origin}/en/admin/leads`,{waitUntil:'networkidle'});
    assert.equal(await office.locator(`[data-visitor-call="${later._id}"] [data-visitor-number]`).innerText(),laterPhone);

    // The WhatsApp groups: the class page leads there, one row for each shift.
    await office.goto(`${origin}/en/admin/classes/${group._id}`,{waitUntil:'networkidle'});
    await office.locator('[data-class-whatsapp-open]').click();
    const row=(shift:string)=>office.locator(`[data-wa-group="${group._id}-${shift}"]`),morning=row('morning'),day=row('day');
    await morning.waitFor();assert.equal(new URL(office.url()).pathname,'/en/admin/whatsapp');
    // Three steps in one open row. A pasted link saves itself; a wrong one and the link of the other shift are refused.
    const open=async(at:typeof morning)=>{if(await at.getAttribute('data-open')!=='true')await at.locator('[data-wa-open]').click()};
    const link=`https://chat.whatsapp.com/${tag}CdEfGhIjKlMnOp`,second=`https://chat.whatsapp.com/${tag}QrStUvWxYz1234`;
    await open(morning);
    await morning.locator('[data-wa-link]').fill('https://example.test/group');await morning.locator('[data-wa-answer="invalid"]').waitFor();
    await morning.locator('[data-wa-link]').fill(`${link}?mode=ac_t`);await morning.locator('[data-wa-answer="ok"]').waitFor();
    assert.equal(await day.locator('[data-wa-number]').count(),0,'the other shift has its own row');

    // Then one person after the other: the chat opens with the invitation written, and who got it is remembered.
    await office.evaluate('window.seen=[];window.open=url=>{window.seen.push(url);return {}}');
    const next=morning.locator('[data-wa-next]'),first=await next.getAttribute('data-wa-next');
    await morning.locator('[data-wa-send-next]').click();
    await morning.locator(`[data-wa-next]:not([data-wa-next="${first}"])`).waitFor();
    const chat=new URL((await office.evaluate(()=>(window as unknown as {seen:string[]}).seen))[0]);
    assert.deepEqual([chat.host,chat.searchParams.get('phone'),chat.searchParams.get('text')?.includes(link)],['web.whatsapp.com',`88${first}`,true],'the first person, not the next one');
    const invited=async()=>(await CenterClassGroup.findById(group._id).lean<{whatsappShifts?:{shift:string;invited?:string[]}[]}>())?.whatsappShifts?.find(own=>own.shift==='morning')?.invited||[];
    for(let i=0;i<40&&!(await invited()).length;i++)await new Promise(done=>setTimeout(done,150));
    assert.deepEqual(await invited(),[first]);
    await office.reload({waitUntil:'networkidle'});await open(morning);
    assert.notEqual(await next.getAttribute('data-wa-next'),first,'after a reload it goes on with who is left');
    await morning.locator('.wa-numbers summary').click();
    assert.equal(await morning.locator('[data-wa-number]').count(),2);
    await office.locator('[data-wa-who="student"]').check();assert.equal(await morning.locator('[data-wa-number]').count(),1);
    await office.locator('[data-wa-who="all"]').check();
    const guardian=morning.locator(`[data-wa-number="${parentPhone}"]`);
    await guardian.locator('[data-wa-mark="yes"]').click();
    await morning.locator(`[data-wa-number="${studentPhone}"] [data-wa-mark="no"]`).click();
    for(let i=0;i<40&&!(await CenterStudent.findById(student._id))?.get('noWhatsapp')?.length;i++)await new Promise(done=>setTimeout(done,150));
    const marked=await CenterStudent.findById(student._id);
    assert.deepEqual([[...marked!.get('hasWhatsapp')],[...marked!.get('noWhatsapp')]],[[parentPhone],[studentPhone]]);
    assert.equal(String(marked!.get('updatedAt')),String(student.get('updatedAt')),'an open edit form is not made stale');
    await office.locator('[data-wa-contacts] > summary').click();
    const [file]=await Promise.all([office.waitForEvent('download'),office.locator('[data-wa-file]').click()]);
    const contacts=await readFile((await file.path())!,'utf8');
    assert.ok(contacts.includes(`+88${parentPhone}`)&&!contacts.includes(studentPhone),'only numbers that can be in WhatsApp');
    assert.match(contacts,/FN:DCC-\S*-M-\d\d Rahim Test/,'the search word of the class and shift');

    // The link can be changed again.
    assert.ok(decodeURIComponent(await guardian.locator('a').getAttribute('href')||'').includes(link),'the link can be sent to one person');
    await open(day);
    await day.locator('[data-wa-link]').fill(link);await day.locator('[data-wa-answer="used"]').waitFor();
    assert.match(await day.locator('[data-wa-answer]').innerText(),/\(Morning\)/,'it says which group has this link');
    await day.locator('[data-wa-link]').fill(second);await day.locator('[data-wa-answer="ok"]').waitFor();
    const saved=async()=>Object.fromEntries(((await CenterClassGroup.findById(group._id).lean<{whatsappShifts?:{shift:string;link:string}[]}>())?.whatsappShifts||[]).map(own=>[own.shift,own.link]));
    assert.deepEqual(await saved(),{morning:link,day:second});
    await day.locator('[data-wa-change]').click();await day.locator('[data-wa-remove]').click();await day.locator('[data-wa-answer="removed"]').waitFor();
    assert.deepEqual(await saved(),{morning:link});
    assert.equal(String((await CenterClassGroup.findById(group._id))?.get('updatedAt')),String(group.get('updatedAt')),'the class form and the undo of a move are not disturbed');

    // The office's own name for a group, kept when the link changes, and the usual one back.
    const named=async()=>(await CenterClassGroup.findById(group._id).lean<{whatsappShifts?:{shift:string;name?:string;link?:string}[]}>())?.whatsappShifts?.find(own=>own.shift==='morning');
    await morning.locator('[data-wa-name-edit]').click();await morning.locator('[data-wa-name-input]').fill(`Star batch ${tag}`);await morning.locator('[data-wa-name-save]').click();
    await morning.locator('[data-wa-name]',{hasText:`Star batch ${tag}`}).waitFor();
    assert.deepEqual([(await named())?.name,(await named())?.link],[`Star batch ${tag}`,link]);
    const third=`https://chat.whatsapp.com/${tag}ThirdLink12345`;
    assert.deepEqual(await invited(),[first],'a new name keeps who was invited');
    await open(morning);
    await morning.locator('[data-wa-change]').click();await morning.locator('[data-wa-link]').fill(third);await morning.locator('[data-wa-answer="ok"]').waitFor();
    assert.deepEqual([(await named())?.name,(await named())?.link],[`Star batch ${tag}`,third]);
    assert.deepEqual(await invited(),[],'a new link starts again');
    await morning.locator('[data-wa-change]').click();await morning.locator('[data-wa-link]').fill(link);await morning.locator('[data-wa-answer="ok"]').waitFor();
    assert.equal(await office.locator(`[data-wa-split="${group._id}"]`).count(),0,'no departments below class 9');

    // Class 9 and up: one group for each department of each shift.
    await office.reload({waitUntil:'networkidle'});
    const part=(id:string)=>office.locator(`[data-wa-group="${senior._id}-${id}"]`);
    assert.equal(await office.locator(`[data-wa-group^="${senior._id}"]`).count(),3);
    await office.locator(`[data-wa-split="${senior._id}"]`).click();await part('morning-science').waitFor();
    assert.equal(await office.locator(`[data-wa-group^="${senior._id}"]`).count(),9,'three departments in three shifts');
    const own=`https://chat.whatsapp.com/${tag}Science1234567`;
    await open(part('evening-commerce'));await part('evening-commerce').locator('[data-wa-link]').fill(own);await part('evening-commerce').locator('[data-wa-answer="ok"]').waitFor();
    await open(part('morning-arts'));await part('morning-arts').locator('[data-wa-link]').fill(own);await part('morning-arts').locator('[data-wa-answer="used"]').waitFor();
    assert.match(await part('morning-arts').locator('[data-wa-answer]').innerText(),/Commerce \(/);
    if(shots)await office.locator('.wa-list').screenshot({path:`${shots}/whatsapp-departments.png`});
    await open(morning);await morning.locator('.wa-numbers summary').click();

    // One message for the groups, written once.
    await office.locator('[data-wa-ready="closed"]').click();
    const text=await office.locator('[data-wa-text]').inputValue();assert.match(text,/Diction Coaching Center will be closed/);
    assert.equal(await office.locator('[data-wa-send]').getAttribute('href'),`https://wa.me/?text=${encodeURIComponent(text)}`);
    await shot(office,'whatsapp-groups');
    await office.setViewportSize({width:390,height:844});assert.ok(await wide(office)<=0);await shot(office,'whatsapp-groups-phone');
    await office.setViewportSize({width:1280,height:860});
    await office.goto(`${origin}/en/admin/whatsapp/print?year=${year}`,{waitUntil:'networkidle'});
    assert.ok(await office.locator('[data-wa-poster]',{hasText:`Star batch ${tag}`}).locator('svg path').count(),'a QR poster for the door');
    await shot(office,'whatsapp-posters');
    await office.emulateMedia({media:'print'});
    assert.equal(await office.locator('[data-wa-poster] h2').first().evaluate(node=>getComputedStyle(node).visibility),'visible','the printed page is not blank');
    await office.emulateMedia({media:null});
    if(shots)await office.pdf({path:`${shots}/whatsapp-posters.pdf`,preferCSSPageSize:true});

    const home=await login(parent,{width:390,height:844});
    await home.goto(`${origin}/bn/parent`,{waitUntil:'networkidle'});
    assert.equal(await home.locator('[data-class-group-join] a').getAttribute('href'),link,'the family joins by itself');
    await shot(home,'parent-home');
    console.log('Teacher visitors and class WhatsApp passed: closed by default, opened by work or permission, numbers shown, results saved; numbers, marks, contacts file, link and join button.');
  }finally{
    await browser.close();
    await Promise.all([Lead.deleteMany({_id:{$in:[due._id,later._id]}}),WorkTask.deleteMany({assignee:teacher._id}),CenterStudent.deleteOne({_id:student._id}),
      CenterClassGroup.deleteMany({_id:{$in:[group._id,senior._id]}}),User.deleteMany({_id:{$in:[admin._id,teacher._id,parent._id]}})]);
    await mongoose.disconnect();
  }
}
main().catch(error=>{console.error(error);process.exit(1)});
