import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import bn from '../src/messages/bn.json';
import en from '../src/messages/en.json';
const read=(file:string)=>readFileSync(file,'utf8');
const forms=read('src/styles/admin/class-management.css');
assert.ok(forms.includes('.center-form-grid :is(input, select)')&&forms.includes('grid-template-columns: repeat(2, minmax(0, 1fr))'),
  'session move and class fee fields are arranged and styled as actual controls');
assert.ok(forms.includes('[data-session-move]')&&forms.includes('[data-class-fee-change]'),
  'the two highlighted panels share a scoped edit style');
const video=read('src/app/[locale]/admin/parent-videos/page.tsx');
const css=read('src/styles/admin/ux-focused-pages.css');
assert.ok(video.includes('className="parent-video-form"')&&css.includes('.parent-video-form .parent-video-visibility input[type="checkbox"]'),
  'parent video visibility has a real checkbox-sized control, never the text-field rule');
assert.ok(video.includes('parent-video-actions')&&css.includes('.parent-video-actions'),
  'parent video save controls are grouped and aligned');
assert.ok(read('src/app/[locale]/admin/leads/check-in/page.tsx').includes('requireArchiverPage()'),
  'front-desk entry stays staff-only');
assert.ok(read('src/actions/lead-calls.ts').includes('requireArchiver()'),
  'manual call appointment actions are protected');
for(const m of [bn,en]){
  assert.ok(m.adminRedesign.items.leadCalls&&m.adminRedesign.items.leadSchedules,
    'call appointments and scheduled SMS have distinct navigation labels');
  assert.ok(!/self.check.in|সেলফ চেক-ইন/i.test(m.leads.checkIn.open),
    'the staff entry shortcut does not present itself as visitor self-service');
}
console.log('Admin entry clarity: class and fee forms, parent video editor, front-desk wording and separate calls/SMS.');
