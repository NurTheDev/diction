/** #23 · self check-in guard: staff-signed tablet, walk-in source, repeat number → note not duplicate, nothing leaked. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import bn from '../src/messages/bn.json';
import en from '../src/messages/en.json';

const action=readFileSync('src/actions/lead-check-in.ts','utf8');
const page=readFileSync('src/app/[locale]/admin/leads/check-in/page.tsx','utf8');
assert.ok(action.startsWith("'use server';"),'server action module');
assert.ok(action.includes('await requireArchiver()'),'only a staff-signed session can check visitors in');
assert.ok(page.includes('await requireArchiverPage()'),'page has the same guard');
assert.ok(action.includes('createQuickLead(')&&action.includes("source:field(form,'referredBy',40)?'referral':'walk_in'"),'uses the one lead writer (name + phone rule) as a walk-in, or a referral when the visitor names who sent them (#24)');
assert.ok(/'holders' in result[\s\S]*addLeadNote\(result\.holders\[0\]\.id[\s\S]*\),'',String\(staff\.id\)\)/.test(action),
  'a known number gets a visit note, not a duplicate or a guessed interest outcome');
const returns=action.match(/return \{[^}]*\}/g)||[];
assert.ok(returns.length>=4&&returns.every(r=>!/holders|leadId|masked|studentName/.test(r)),'the visitor is never shown another record');
for(const m of [bn,en] as unknown as {leads:{checkIn:Record<string,string>}}[])
  for(const k of ['open','title','lede','studentName','phone','submit','thanks','welcomeBack','againNote','needName','needPhone','failed'])assert.ok(m.leads.checkIn[k],`leads.checkIn.${k}`);
console.log('lead-check-in: ok');
