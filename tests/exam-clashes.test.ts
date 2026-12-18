/** Roadmap #50 · exam routine clashes: same day, holiday, weekly day off. Warnings only. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { examClashes } from '../src/lib/exam-routine/clashes';

const none = new Map<string, string>(), noOff = new Set<number>();
assert.deepEqual(examClashes([], none, noOff), []);
assert.deepEqual(examClashes([{ date: '2026-12-01', subject: 'Math' }, { date: '2026-12-02', subject: 'English' }], none, noOff), [], 'one exam a day is fine');
assert.deepEqual(examClashes([{ date: '2026-12-03', subject: 'Math' }, { date: '2026-12-03', subject: 'Physics' }], none, noOff),
  [{ kind: 'sameDay', date: '2026-12-03', subjects: ['Math', 'Physics'] }]);
// 2026-12-16 is a Wednesday (3); 2026-12-18 is a Friday (5).
assert.deepEqual(examClashes([{ date: '2026-12-16', subject: 'Math' }], new Map([['2026-12-16', 'Victory Day']]), noOff),
  [{ kind: 'holiday', date: '2026-12-16', subject: 'Math', reason: 'Victory Day' }]);
assert.deepEqual(examClashes([{ date: '2026-12-18', subject: 'Bangla' }], none, new Set([5])), [{ kind: 'offDay', date: '2026-12-18', subject: 'Bangla' }]);
assert.equal(examClashes([{ date: '2026-12-18', subject: 'Bangla' }], new Map([['2026-12-18', 'x']]), new Set([5])).length, 1, 'a holiday on the day off is said once');
const sorted = examClashes([{ date: '2026-12-20', subject: 'A' }, { date: '2026-12-20', subject: 'B' }, { date: '2026-12-04', subject: 'C' }, { date: '2026-12-04', subject: 'D' }], none, noOff);
assert.deepEqual(sorted.map((c) => c.date), ['2026-12-04', '2026-12-20'], 'listed in date order');

const editor = readFileSync(new URL('../src/components/exams/monthly-routine.tsx', import.meta.url), 'utf8');
assert.match(editor, /examClashesFor\(selected\.id,shift,month,entries\)/);
assert.doesNotMatch(readFileSync(new URL('../src/lib/exam-routine/clash-data.ts', import.meta.url), 'utf8'), /throw|update|delete/, 'the check only reads and never blocks');
console.log('Exam clashes: two exams on one day, an exam on a routine holiday or on the weekly day off are warned about, in date order; nothing is blocked.');
