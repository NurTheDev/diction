import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkCodeMatches, cleanCheckCode, receiptCheckCode } from '../src/lib/center/receipt-check';

const secret = 'test-secret-for-receipts';
const a = receiptCheckCode('64b000000000000000000001', secret);
assert.match(a, /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/, 'two groups of four, no 0/O/1/I');
assert.equal(receiptCheckCode('64b000000000000000000001', secret), a, 'a reprint shows the same code');
assert.notEqual(receiptCheckCode('64b000000000000000000002', secret), a, 'each receipt has its own code');
assert.notEqual(receiptCheckCode('64b000000000000000000001', 'another-secret'), a, 'no secret, no valid code');
assert.ok(checkCodeMatches('64b000000000000000000001', a.toLowerCase().replace('-', ' '), secret), 'case, spaces and dash forgiven');
assert.ok(!checkCodeMatches('64b000000000000000000002', a, secret));
assert.ok(!checkCodeMatches('64b000000000000000000001', a.slice(0, 7), secret), 'a short code never matches');
assert.ok(!checkCodeMatches('64b000000000000000000001', '', secret));
assert.equal(cleanCheckCode('ab-cd ef/gh-extra'), 'ABCDEFGH');
assert.throws(() => receiptCheckCode('x', ''), /NO_SECRET/);

const page = readFileSync(new URL('../src/app/[locale]/verify/page.tsx', import.meta.url), 'utf8');
assert.match(page, /checkRateLimit\('receipt-verify'/, 'guessing is rate limited');
assert.match(page, /index: false/, 'the check page is not indexed');
assert.match(readFileSync(new URL('../src/actions/center-cash.ts', import.meta.url), 'utf8'), /checkCode:receiptCheckCode\(String\(result\.batchId\)\)/);
console.log('Receipt check: an 8-character keyed code per receipt, stable on reprint, unique per receipt, forgiving of case and spacing, rate limited and unindexed.');
