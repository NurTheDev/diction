/** Roadmap #26 · seats left on public course cards. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { seatsLeft } from '../src/lib/content/seats';
import { courseSchema } from '../src/schemas/course';

assert.equal(seatsLeft(30, 22), 8);
assert.equal(seatsLeft(30, 30), 0, 'full');
assert.equal(seatsLeft(30, 34), 0, 'over-full is full, never negative');
assert.equal(seatsLeft(0, 5), null, 'no seat number: show nothing');
assert.equal(seatsLeft(undefined, 5), null, 'courses saved before this field show nothing');
assert.equal(seatsLeft(30, null), null, 'no linked class: show nothing');
assert.equal(seatsLeft(2.5, 1), null);

const base = { slug: 'math-9', grade: '9', subject: 'math', titleBn: 'গণিত', titleEn: 'Math', descriptionBn: 'গণিত কোর্স', descriptionEn: 'A math course', scheduleBn: '', scheduleEn: '', feeBn: '', feeEn: '', order: 0, published: true };
const parsed = courseSchema.safeParse({ ...base, seats: '25', classGroup: 'a'.repeat(24) });
assert.ok(parsed.success && parsed.data.seats === 25);
assert.ok(courseSchema.safeParse(base).success, 'seats are optional');
for (const bad of [{ seats: '-1' }, { seats: '1001' }, { classGroup: 'nope' }]) assert.equal(courseSchema.safeParse({ ...base, ...bad }).success, false, JSON.stringify(bad));

const loader = readFileSync(new URL('../src/lib/content/course.ts', import.meta.url), 'utf8');
assert.match(loader, /status:'active'/, 'only active students fill seats');
console.log('Course seats: seats left = seats − active students of the linked class, never negative, hidden unless both are set.');
