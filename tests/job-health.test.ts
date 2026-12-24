/** What the last run of a scheduled job means: the "Automatic work" panel, "Do next" and the alert all use this. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { jobState, needsHelp } from '../src/lib/admin/job-health';

const now = new Date('2026-12-24T01:05:00Z');
const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000);
const run = (minutes: number, ok: boolean | null) => ({ startedAt: ago(minutes), finishedAt: ok === null ? null : ago(minutes - 1), ok });

assert.equal(jobState('daily', null, now), 'never');
assert.equal(jobState('daily', run(365, true), now), 'ok');
assert.equal(jobState('daily', run(365, false), now), 'failed');
assert.equal(jobState('daily', run(1, null), now), 'running');
assert.equal(jobState('daily', run(30, null), now), 'stopped', 'started and never finished: the platform cut it off');
assert.equal(jobState('daily', run(25 * 60, true), now), 'ok', 'the platform may start it an hour late');
assert.equal(jobState('daily', run(27 * 60, true), now), 'late');
assert.equal(jobState('monthEnd', run(20 * 24 * 60, true), now), 'ok', 'month end is silent most of the month');
assert.deepEqual((['ok', 'running', 'never', 'failed', 'stopped', 'late'] as const).filter(needsHelp), ['failed', 'stopped', 'late']);

// Every scheduled job in vercel.json keeps a record, and every step it can name has words in both languages.
for (const { path } of JSON.parse(readFileSync('vercel.json', 'utf8')).crons as { path: string }[])
  assert.match(readFileSync(`src/app${path}/route.ts`, 'utf8'), /return recordJob\('/, `${path} is recorded`);
const daily = readFileSync('src/app/api/admin/jobs/daily/route.ts', 'utf8'), morning = readFileSync('src/app/api/admin/jobs/sms-flush/route.ts', 'utf8');
const steps = [...daily.matchAll(/^    (\w+):\(\)=>/gm), ...daily.matchAll(/failed\.push\('([\w.]+)'\)/g), ...morning.matchAll(/await push\('(\w+)'/g)].map((match) => match[1].replaceAll('.', '_'));
assert.ok(steps.length >= 17, `found ${steps.length} steps`);
for (const locale of ['bn', 'en']) {
  const words = JSON.parse(readFileSync(`src/messages/${locale}.json`, 'utf8')).center.autoWork.steps;
  for (const step of [...steps, 'flush', 'other']) assert.equal(typeof words[step], 'string', `${locale} autoWork.steps.${step}`);
}
console.log('Job health: fine, failed, cut off, late and never are told apart; every scheduled job is recorded and every step has words.');
