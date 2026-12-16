import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseSubscription,pushGone,safePushPath} from '../src/lib/push/rules';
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
for(const [dir,file,start] of [['parent','parent','/bn/parent'],['dashboard','student','/bn/dashboard'],['teacher','teacher','/bn/teacher']]){
  const manifest=JSON.parse(readFileSync(new URL(`../public/${file}.webmanifest`,import.meta.url),'utf8'));
  assert.equal(manifest.start_url,start);assert.equal(manifest.id,start);assert.equal(manifest.display,'standalone');
  const layout=readFileSync(new URL(`../src/app/[locale]/${dir}/layout.tsx`,import.meta.url),'utf8');
  assert.match(layout,new RegExp(`manifest: "/${file}\\.webmanifest"`),`${dir} links its manifest`);
  assert.match(layout,/InstallAppButton namespace="portalInstall"/,`${dir} offers the install banner`);
}
// 7. Weekly summary (roadmap #19): Friday in Dhaka, one key per ISO week, short honest text.
assert.equal(WEEKLY_DAY,5);
assert.equal(dhakaWeekday(new Date('2026-12-17T19:30:00Z')),5,'Thursday 19:30 UTC is already Friday in Dhaka');
assert.equal(dhakaWeekday(new Date('2026-12-18T01:05:00Z')),5,'the 07:05 Dhaka job on a Friday');
assert.equal(isoWeek('2026-12-18'),'2026-W51');assert.equal(isoWeek('2027-01-01'),'2026-W53','a new-year Friday stays in the old ISO week');assert.equal(isoWeek('2026-01-01'),'2026-W01');
const facts={name:'Rafi',held:5,present:4,absent:1,dueMonths:2,examsNextWeek:1};
assert.deepEqual(weeklyMessage(facts,enMessages.push,'en'),{title:'Rafi: this week',body:'Present 4 of 5 class days (1 absent) · Months of fees due: 2 · Exams in the next 7 days: 1'});
const bnText=weeklyMessage({...facts,name:'রাফি'},bnMessages.push,'bn').body;
assert.match(bnText,/৫ দিনের ক্লাসে উপস্থিত ৪ দিন/,'Bangla digits on a Bangla phone');assert.doesNotMatch(bnText,/[0-9]/,'no Latin digits');
assert.equal(weeklyMessage({...facts,held:0,dueMonths:null,examsNextWeek:0},enMessages.push,'en').body,'No roll call this week','an unreadable fee figure is left out, never shown as 0');
assert.equal(weeklyMessage({...facts,dueMonths:0,examsNextWeek:0},enMessages.push,'en').body,'Present 4 of 5 class days (1 absent) · No fees due');
console.log('Push rules: only https browser subscriptions with base64url keys; taps stay on this site; only 404/410 switch a browser off; each absence alerts once; no SMS on the alert path; the service worker shows and opens notifications; permission is asked only on a tap; each portal installs as its own app; the weekly summary runs on Dhaka Fridays, once per ISO week, in the phone\'s digits.');
