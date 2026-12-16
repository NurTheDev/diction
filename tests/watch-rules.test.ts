import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterHours, dhakaHour, watchReason } from '../src/lib/admin/watch-rules';

// Dhaka is UTC+6 with no daylight saving.
const at = (dhakaHH: string) => new Date(`2026-12-16T${dhakaHH}:00+06:00`);
assert.equal(dhakaHour(at('00:30')), 0);
assert.equal(dhakaHour(at('20:59')), 20);
assert.equal(afterHours(at('06:59')), true);
assert.equal(afterHours(at('07:00')), false);
assert.equal(afterHours(at('20:59')), false);
assert.equal(afterHours(at('21:00')), true);

// Payments: a void counts the whole amount, an edit counts the change.
assert.equal(watchReason({ kind: 'payment', mode: 'void', amount: 4999 }), null);
assert.equal(watchReason({ kind: 'payment', mode: 'void', amount: 5000 }), 'bigVoid');
assert.equal(watchReason({ kind: 'payment', mode: 'edit', amount: 9000, newAmount: 8000 }), null);
assert.equal(watchReason({ kind: 'payment', mode: 'edit', amount: 9000, newAmount: 4000 }), 'bigEdit');
assert.equal(watchReason({ kind: 'payment', mode: 'edit', amount: 1000, newAmount: 6000 }), 'bigEdit');

// Deletes and archives only after hours, and only when something actually moved.
assert.equal(watchReason({ kind: 'delete', count: 1, at: at('14:00') }), null);
assert.equal(watchReason({ kind: 'delete', count: 1, at: at('22:15') }), 'lateDelete');
assert.equal(watchReason({ kind: 'delete', count: 0, at: at('22:15') }), null);
assert.equal(watchReason({ kind: 'archive', count: 1, at: at('05:00') }), 'lateArchive');

// SMS: big sends only.
assert.equal(watchReason({ kind: 'sms', recipients: 199 }), null);
assert.equal(watchReason({ kind: 'sms', recipients: 200 }), 'bigSms');

// Wiring contract: each risky door reports after the response, and alerts never send SMS.
const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const watch = read('src/lib/admin/watch.ts');
assert.doesNotMatch(watch, /import[^\n]*sms/i, 'alerts must be push only, never SMS');
assert.match(watch, /role:\s*'superadmin'/);
assert.match(watch, /\$ne:\s*actor/, 'the person who did it is not alerted about themselves');
for (const file of ['src/actions/center-payment-history.ts', 'src/actions/recycle.ts', 'src/app/api/admin/sms/send/route.ts'])
  assert.match(read(file), /after\(\s*\(\)\s*=>\s*watchAction\(/, `${file} reports unusual actions after the response`);

console.log('watch-rules: ok');
