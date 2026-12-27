import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {birthdaysOn,duePushDay,parseSubscription,pushGone,safePushPath} from '../src/lib/push/rules';
import {centerStudentEditSchema,centerStudentSchema} from '../src/schemas/center';
import {newlyAbsent} from '../src/lib/attendance/rules';
import {dhakaWeekday,isoWeek,weeklyMessage,WEEKLY_DAY} from '../src/lib/push/weekly-text';
import bnMessages from '../src/messages/bn.json';
import enMessages from '../src/messages/en.json';

// 1. Only a real browser subscription is stored.
const keys={p256dh:'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQ',auth:'tBHItJI5svbpez7KI4CCXg'};
assert.deepEqual(parseSubscription({endpoint:'https://fcm.googleapis.com/fcm/send/abc',keys,expirationTime:null}),{endpoint:'https://fcm.googleapis.com/fcm/send/abc',keys});
assert.equal(parseSubscription({endpoint:'http://fcm.googleapis.com/x',keys}),null,'https only');
assert.equal(parseSubscription({endpoint:'javascript:alert(1)',keys}),null);
assert.equal(parseSubscription({endpoint:'https://x.test/'+'a'.repeat(1001),keys}),null,'length capped');
assert.equal(parseSubscription({endpoint:'https://x.test/a',keys:{p256dh:'<script>',auth:keys.auth}}),null,'keys are base64url');
assert.equal(parseSubscription(null),null);assert.equal(parseSubscription('x'),null);

// 2. A tap stays on this site.
assert.equal(safePushPath('/bn/parent'),'/bn/parent');
assert.equal(safePushPath('/bn/parent?tab=fees'),'/bn/parent?tab=fees');
for(const bad of ['https://evil.test','//evil.test','javascript:alert(1)','bn/parent','/a b'])assert.equal(safePushPath(bad),'/',bad);

// 3. Gone means 404/410 only; a busy push service (429/5xx) is not a reason to switch a browser off.
assert.equal(pushGone(410),true);assert.equal(pushGone(404),true);assert.equal(pushGone(429),false);assert.equal(pushGone(500),false);assert.equal(pushGone(undefined),false);

// 4. Each absence alerts once.
const m=(student:string,status:string)=>({student,status});
assert.deepEqual(newlyAbsent([],[m('a','absent'),m('b','present')]),['a'],'first roll');
assert.deepEqual(newlyAbsent([m('a','absent')],[m('a','absent'),m('b','absent')]),['b'],'only the new one');
assert.deepEqual(newlyAbsent([m('a','absent')],[m('a','present')]),[],'a correction to present alerts nobody');

// 5. Contracts: free push only (never SMS), the service worker shows and opens notifications, the button asks only on a tap.
const notify=readFileSync(new URL('../src/lib/attendance/notify.ts',import.meta.url),'utf8');
assert.doesNotMatch(notify,/from ['"][^'"]*sms/i,'absence alerts never import the paid SMS path');
const sw=readFileSync(new URL('../public/sw.js',import.meta.url),'utf8');
assert.match(sw,/addEventListener\('push'/);assert.match(sw,/addEventListener\('notificationclick'/);
const toggle=readFileSync(new URL('../src/components/push/push-toggle.tsx',import.meta.url),'utf8');
assert.ok(toggle.indexOf('requestPermission')>toggle.indexOf('async function turnOn'),'permission is asked inside the tap handler, not on load');
// 6. Installable portals (roadmap #18): an iPhone receives push only from a home-screen app, so each portal
// carries its own manifest that opens on its own home page.
const shell=readFileSync(new URL('../src/components/portal/portal-shell.tsx',import.meta.url),'utf8');
for(const [dir,file,start] of [['parent','parent','/bn/parent'],['dashboard','student','/bn/dashboard'],['teacher','teacher','/bn/teacher']]){
  const manifest=JSON.parse(readFileSync(new URL(`../public/${file}.webmanifest`,import.meta.url),'utf8'));
  assert.equal(manifest.start_url,start);assert.equal(manifest.id,start);assert.equal(manifest.display,'standalone');
  const layout=readFileSync(new URL(`../src/app/[locale]/${dir}/layout.tsx`,import.meta.url),'utf8');
  assert.match(layout,new RegExp(`manifest: "/${file}\\.webmanifest"`),`${dir} links its manifest`);
  // The offer sits once in the frame that every portal layout uses.
  assert.match(layout,/<PortalShell /,`${dir} uses the portal frame`);assert.match(shell,/InstallAppButton namespace="portalInstall"/,`${dir} offers the install banner`);
}
// 7. Weekly summary (roadmap #19): Friday in Dhaka, one key per ISO week, short honest text.
assert.equal(WEEKLY_DAY,5);
assert.equal(dhakaWeekday(new Date('2026-12-17T19:30:00Z')),5,'Thursday 19:30 UTC is already Friday in Dhaka');
assert.equal(dhakaWeekday(new Date('2026-12-18T01:05:00Z')),5,'the 07:05 Dhaka job on a Friday');
assert.equal(isoWeek('2026-12-18'),'2026-W51');assert.equal(isoWeek('2027-01-01'),'2026-W53','a new-year Friday stays in the old ISO week');assert.equal(isoWeek('2026-01-01'),'2026-W01');
const facts={name:'Rafi',held:5,present:4,absent:1,dueMonths:2,examsNextWeek:1};
assert.deepEqual(weeklyMessage(facts,enMessages.push,'en'),{title:'Rafi: last completed week',body:'Present 4 of 5 class days (1 absent) · Months of fees due now: 2 · Exams in the next 7 days: 1'});
const bnText=weeklyMessage({...facts,name:'রাফি'},bnMessages.push,'bn').body;
assert.match(bnText,/৫ দিনের ক্লাসে উপস্থিত ৪ দিন/,'Bangla digits on a Bangla phone');assert.doesNotMatch(bnText,/[0-9]/,'no Latin digits');
assert.equal(weeklyMessage({...facts,held:0,dueMonths:null,examsNextWeek:0},enMessages.push,'en').body,'No roll call in the completed week','an unreadable fee figure is left out, never shown as 0');
assert.equal(weeklyMessage({...facts,dueMonths:0,examsNextWeek:0},enMessages.push,'en').body,'Present 4 of 5 class days (1 absent) · No fees due');
// 8. Birthdays (roadmap #51): 29 February is wished on 28 February in a non-leap year; the date is optional and never in the future.
assert.deepEqual(birthdaysOn('2026-12-16'),['12-16']);
// Roadmap #9: the free dues push goes the morning after the due day, using the SMS's own 28-day clamp.
assert.equal(duePushDay(10),11);assert.equal(duePushDay(1),2);assert.equal(duePushDay(31),29);
assert.equal(duePushDay(undefined),11,'no setting means the default due day 10');assert.equal(duePushDay(0),11);
assert.doesNotMatch(readFileSync(new URL('../src/lib/push/dues.ts',import.meta.url),'utf8'),/import[^\n]*sms/i,'the dues push never sends SMS');
assert.doesNotMatch(readFileSync(new URL('../src/lib/push/dues.ts',import.meta.url),'utf8'),/calculateStudentDues/,'amounts come from the shared live dues read, not a new calculation');
assert.deepEqual(birthdaysOn('2027-02-28'),['02-28','02-29']);assert.deepEqual(birthdaysOn('2028-02-28'),['02-28']);assert.deepEqual(birthdaysOn('2028-02-29'),['02-29']);
const studentBase={nameBn:'ক',nameEn:'',email:'',classGroup:'a'.repeat(24),roll:'',school:'',guardianName:'অভিভাবক',guardianPhone:'01711000000',studentPhone:'',altPhone:'',address:'',admissionDate:'2026-01-01',startYear:2026,startMonth:1,monthlyFee:1000,notes:''};
assert.equal(centerStudentSchema.safeParse(studentBase).success,true,'no date of birth is fine');
assert.equal(centerStudentSchema.safeParse({...studentBase,dob:''}).success,true);
assert.equal(centerStudentSchema.safeParse({...studentBase,dob:'2012-02-29'}).success,true);
assert.equal(centerStudentSchema.safeParse({...studentBase,dob:'2013-02-29'}).success,false,'not a real day');
assert.equal(centerStudentSchema.safeParse({...studentBase,dob:'2999-01-01'}).success,false,'never in the future');
assert.equal(centerStudentEditSchema.safeParse({...studentBase}).data?.dob,undefined,'an edit without the field leaves it untouched');
const studentAction=readFileSync(new URL('../src/actions/center-students.ts',import.meta.url),'utf8');
assert.match(studentAction,/\.\.\.\(p\.dob===undefined\?\{\}:\{dob:p\.dob\}\)/,'the edit writes dob only when the form carried it');
const studentsPage=readFileSync(new URL('../src/app/[locale]/admin/students/page.tsx',import.meta.url),'utf8');
assert.match(studentsPage,/dob:form\.dob\|\|''/,'an admission brings its date of birth into the new student');
console.log('Push rules: only https browser subscriptions with base64url keys; taps stay on this site; only 404/410 switch a browser off; each absence alerts once; no SMS on the alert path; the service worker shows and opens notifications; permission is asked only on a tap; each portal installs as its own app; the weekly summary runs on Dhaka Fridays, once per ISO week, in the phone\'s digits; birthdays handle 29 February and the birth date is optional, real and never in the future.');
