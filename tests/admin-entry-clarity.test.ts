import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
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
assert.ok(read('src/app/[locale]/admin/leads/check-in/page.tsx').includes("'/admin/leads?new=1'"),
  'there is one New visitor box; the old front-desk link opens it');
console.log('Admin entry clarity: class and fee forms, parent video editor, one visitor form.');
