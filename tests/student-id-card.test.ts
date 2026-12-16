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
// #14 · completion certificate: same guard and rules, prints alone on A4 landscape.
const cert=readFileSync('src/app/[locale]/admin/students/[id]/certificate/page.tsx','utf8');
assert.ok(cert.includes("requireFeaturePage('students')")&&cert.includes("status:{$ne:'removed'}")&&cert.includes('isValidObjectId(id)'),'certificate: same guard, no removed students, bad id is not-found');
assert.ok(profile.includes('canManage&&<Link href={`/admin/students/${id}/certificate`}'),'profile links the certificate');
assert.ok(/size:\s*A4 landscape/.test(readFileSync('src/styles/admin/student-detail.css','utf8')),'certificate prints A4 landscape');
for(const m of [bn,en] as unknown as {center:{certificate:Record<string,string>}}[])for(const k of ['open','title','presented','body','date','studentId','signature','back'])assert.ok(m.center.certificate[k],`center.certificate.${k}`);
assert.ok(en.center.certificate.body.includes('{className}')&&bn.center.certificate.body.includes('{className}')&&bn.center.certificate.body.includes('{year}'),'both languages fill class and year');
console.log('student-id-card + certificate: ok');
