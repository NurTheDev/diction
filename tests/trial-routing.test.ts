import assert from 'node:assert/strict';
import {existsSync,readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {recycleKinds} from '../src/lib/admin/recycle-kinds';
const read=(p:string)=>readFileSync(`src/${p}`,'utf8');
const intake=read('actions/intake.ts');
assert.ok(intake.includes("kind:'trial_request',trialGrade:request.grade,trialNote:request.note,consent:request.consent"));
assert.ok(read('app/[locale]/trial-class/page.tsx').includes('<TrialRequestForm grade={'));
assert.ok(read('app/[locale]/admin/messages/page.tsx').includes("m.kind==='trial_request'"));
const handoff=read('components/admin/leads/lead-handoff.tsx');
assert.ok(handoff.includes('href={`/admin/leads/${leadId}/trial`}'));
assert.ok(read('components/admin/leads/visitors-row.tsx').includes('href={`/admin/leads/${row.id}/trial`}'));
assert.ok(read('app/[locale]/admin/students/page.tsx').includes('sourceLead.classGroup'),'admission form preselects saved trial class');

/* Owner decision (2026-12): the one-off slots, their bookings and the portal invoices are gone from the
   app, not hidden. Their old rows stay in the database, so nothing here may drop a collection. */
for(const gone of ['app/[locale]/admin/slots','app/[locale]/admin/bookings','app/[locale]/admin/fees','models/Fees.ts','lib/fees.ts','actions/fees.ts','components/forms/trial-form.tsx'])
  assert.ok(!existsSync(`src/${gone}`),`${gone} is removed`);
const files=(dir:string):string[]=>readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(join(dir,e.name)):/\.tsx?$/.test(e.name)?[join(dir,e.name)]:[]);
for(const file of files('src')){
  const code=readFileSync(file,'utf8');
  assert.doesNotMatch(code,/admin\/(slots|bookings|fees)\b|models\/Fees|\bFeeInvoice\b|\bTrialBooking\b|dropCollection|\.collection\([^)]*\)\.drop\(/,`${file} still points at a removed screen or drops data`);
}
assert.ok(!(recycleKinds as readonly string[]).some(kind=>kind==='slot'||kind==='trialBooking'));
for(const locale of ['bn','en']){
  const items=JSON.parse(readFileSync(`src/messages/${locale}.json`,'utf8')).adminRedesign.items;
  for(const key of ['slots','bookings','fees'])assert.ok(!(key in items),`${locale} menu has no ${key}`);
}
console.log('Trial routing: public requests reach marked Messages; visitor handoff uses batch trials; slots, bookings and portal invoices are removed.');
