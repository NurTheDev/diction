/** #24 · referrer keys and the referral summary. Counts only: no money is computed. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {normalizeReferrer,referralSummary} from '../src/lib/leads/referral';

assert.equal(normalizeReferrer('+880 1711-000001'),'01711000001','a phone becomes its 01 form');
assert.equal(normalizeReferrer('1711000001'),'01711000001');
assert.equal(normalizeReferrer(' dc-2026-014 '),'DC-2026-014','a student ID is upper-cased');
assert.equal(normalizeReferrer(''),'');
assert.equal(normalizeReferrer('<script>'),'','anything else is dropped, not stored');
assert.equal(normalizeReferrer('x'.repeat(60)),'','too long is dropped');

const rows=referralSummary([
  {referredBy:'01711000001',status:'new'},
  {referredBy:'01711000001',status:'admitted'},
  {referredBy:'01711000001',status:'called',student:'abc'},
  {referredBy:'DC-1',status:'new',admission:'x'},
  {referredBy:'',status:'admitted'},
  {status:'admitted'},
]);
assert.deepEqual(rows,[
  {referrer:'01711000001',referrals:3,converted:2},
  {referrer:'DC-1',referrals:1,converted:1},
],'grouped by referrer, converted uses the funnel evidence, most conversions first');

const lib=readFileSync('src/lib/leads/referral.ts','utf8');
assert.ok(!/amount|discount|fee/i.test(lib.replace(/\/\*[\s\S]*?\*\//g,'')),'referrals compute no money');
console.log('Referrals: phone and student-ID keys normalise, junk is dropped, the summary counts referrals and conversions and touches no money.');
