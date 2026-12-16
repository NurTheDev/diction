/**
 * Roadmap #49 · Attendance streaks and badges.
 *
 * Proves without a database:
 *   - the current present-streak counts back from the newest mark and late counts as present;
 *   - the 5/10/20 streak badges come from the best attended run, so an earned badge stays earned;
 *   - a full-month badge is earned only for a completed month whose every recorded class was attended;
 *   - the portal reader computes the streak for centre and legacy marks, and the learner card paints
 *     the current streak and badges in both languages.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  STREAK_MILESTONES,
  attendanceStreak,
} from '../src/lib/attendance/streaks';
import bn from '../src/messages/bn.json';
import en from '../src/messages/en.json';

const mark = (day: string, status: string) => ({ day, status });
const nothing = {
  current: 0,
  best: 0,
  fullMonth: null,
  badges: { streak5: false, streak10: false, streak20: false, fullMonth: false },
};

// 1. Empty marks never invent a streak.
assert.deepEqual(attendanceStreak([], '2026-12-16'), nothing);

// 2. Current streak: back from the newest mark, late counts as present, absent stops it.
const week = [
  mark('2026-12-01', 'present'),
  mark('2026-12-02', 'present'),
  mark('2026-12-03', 'present'),
  mark('2026-12-04', 'present'),
  mark('2026-12-05', 'late'),
  mark('2026-12-06', 'absent'),
  mark('2026-12-08', 'late'),
  mark('2026-12-07', 'present'),
];
const summary = attendanceStreak([...week].reverse(), '2026-12-16');
assert.equal(summary.current, 2, 'the newest two marks are present/late, then an absence');
assert.equal(summary.best, 5, 'the earlier run of 4 present + 1 late is the best run');
assert.deepEqual(summary.badges, {
  streak5: true,
  streak10: false,
  streak20: false,
  fullMonth: false,
});

// 3. Input order does not matter; the day decides.
assert.deepEqual(
  attendanceStreak(week, '2026-12-16'),
  summary,
  'the same marks in another order give the same streak',
);
assert.deepEqual(
  [...STREAK_MILESTONES],
  [5, 10, 20],
  'the three streak milestones are 5, 10 and 20',
);

// 4. Earned badges stay earned after the current streak breaks.
const broken = attendanceStreak(
  [
    ...Array.from({ length: 5 }, (_, index) =>
      mark(`2026-12-0${index + 1}`, 'present'),
    ),
    mark('2026-12-06', 'absent'),
    mark('2026-12-07', 'present'),
  ],
  '2026-12-16',
);
assert.equal(broken.current, 1);
assert.equal(broken.best, 5);
assert.equal(broken.badges.streak5, true, 'the 5 badge is computed from history');

// 5. Ten and twenty in a row, and a completed full month.
const twenty = attendanceStreak(
  Array.from({ length: 20 }, (_, index) =>
    mark(`2026-11-${String(index + 1).padStart(2, '0')}`, 'present'),
  ),
  '2026-12-16',
);
assert.equal(twenty.current, 20);
assert.equal(twenty.best, 20);
assert.deepEqual(twenty.badges, {
  streak5: true,
  streak10: true,
  streak20: true,
  fullMonth: true,
});
assert.equal(twenty.fullMonth, '2026-11', 'November is a completed month');

// 6. Full month rules: current month is not complete; January rolls back to December; an
//    absence rules out that month but an earlier perfect month still earns the badge.
const currentMonth = attendanceStreak(
  Array.from({ length: 10 }, (_, index) =>
    mark(`2026-12-${String(index + 1).padStart(2, '0')}`, 'present'),
  ),
  '2026-12-16',
);
assert.equal(currentMonth.fullMonth, null, 'the current month is still in progress');
assert.equal(currentMonth.badges.fullMonth, false);
const january = attendanceStreak(
  [mark('2025-12-30', 'present'), mark('2025-12-31', 'late')],
  '2026-01-05',
);
assert.equal(january.fullMonth, '2025-12', 'December is completed when today is in January');
const missed = attendanceStreak(
  [
    mark('2026-11-01', 'present'),
    mark('2026-11-02', 'absent'),
    mark('2026-10-01', 'present'),
  ],
  '2026-12-16',
);
assert.equal(missed.fullMonth, '2026-10', 'an earlier perfect month still earns the badge');
const noClass = attendanceStreak([mark('2026-12-01', 'present')], '2026-12-16');
assert.equal(noClass.fullMonth, null, 'a month with no recorded classes is not perfect');
const unknown = attendanceStreak(
  [mark('2026-11-01', 'present'), mark('2026-11-02', 'excused')],
  '2026-12-16',
);
assert.equal(unknown.fullMonth, null, 'an unknown status is not present');
assert.equal(unknown.current, 0, 'an unknown status breaks the streak');

// 7. The portal reader computes streaks for both centre and legacy marks, and the UI only reads them.
const read = (file: string) => readFileSync(file, 'utf8');
const reader = read('src/lib/academic-read.ts');
assert.match(reader, /import \{attendanceStreak,type AttendanceStreak\} from '@\/lib\/attendance\/streaks'/);
assert.match(reader, /streak\?:AttendanceStreak/);
assert.match(reader, /streak:attendanceStreak\(attendance,today\)/, 'legacy attendance gets a streak');
assert.match(reader, /streak:attendanceStreak\(rows,today\)/, 'centre attendance gets a streak');
assert.doesNotMatch(reader, /streak.*(?:save|update|insert|create)/i, 'streaks are computed, never stored');

const learner = read('src/components/portal/learner.tsx');
assert.match(learner, /data-attendance-streak/);
assert.match(learner, /data-attendance-streak-current=\{streak\.current\}/);
assert.match(learner, /data-streak-badge=\{badge\.key\}/);
assert.match(learner, /data-earned=\{badge\.earned \? "true" : "false"\}/);
assert.match(learner, /streak\.badges\.streak5/);
assert.match(learner, /streak\.badges\.fullMonth/);
assert.match(learner, /formatMonth\(streak\.fullMonth/);
assert.doesNotMatch(learner, /sms|sendSms/i, 'no SMS is sent for attendance badges');

const css = read('src/styles/portals/study-and-editorial.css');
assert.match(css, /\.attendance-streak\b/);
assert.match(css, /\.attendance-badge\.is-earned\b/);
assert.match(css, /\.attendance-badge\.is-locked\b/);

for (const key of [
  'presentStreak',
  'streakUnit',
  'attendanceBadges',
  'badgeStreak5',
  'badgeStreak10',
  'badgeStreak20',
  'badgeFullMonth',
  'badgeEarned',
  'badgeLocked',
] as const) {
  assert.ok(en.academic[key]?.trim(), `academic.${key} in English`);
  assert.ok(bn.academic[key]?.trim(), `academic.${key} in Bangla`);
}

console.log(
  'Attendance streaks: current run back from the newest mark, late as present, earned 5/10/20 and completed full-month badges computed not stored, reader wired for centre and legacy, UI badges in both languages verified.',
);
