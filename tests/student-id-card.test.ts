/** #12 · ID card guard: same door as the profile, removed students get none, no QR, both languages. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import bn from '../src/messages/bn.json';
import en from '../src/messages/en.json';

const page=readFileSync('src/app/[locale]/admin/students/[id]/id-card/page.tsx','utf8');
const profile=readFileSync('src/app/[locale]/admin/students/[id]/page.tsx','utf8');
assert.ok(page.includes("requireFeaturePage('students')"),'same guard as the student profile');
assert.ok(page.includes("status:{$ne:'removed'}"),'a removed student has no card');
assert.ok(page.includes('isValidObjectId(id)'),'a bad id is a not-found, not a crash');
assert.ok(!/qrcode|otplib/i.test(page),'no unapproved packages');
assert.ok(!/guardianName|address:|dob|studentPhone/.test(page.split('.select(')[1].split(')')[0]),'the card reads only what it prints');
assert.ok(profile.includes('/id-card`}')&&profile.includes('canManage&&<Link href={`/admin/students/${id}/id-card`}'),'profile links the card for those who manage students');
const keys=['open','title','class','roll','guardianPhone','back'];
for(const m of [bn,en] as unknown as {center:{idCard:Record<string,string>}}[])for(const k of keys)assert.ok(m.center.idCard[k],`center.idCard.${k}`);
console.log('student-id-card: ok');
