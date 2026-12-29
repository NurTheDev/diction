/** "My child cannot come": which days a guardian may name, and the reasons offered. Pure, so the browser uses it too. */
export const LEAVE_REASONS = ['sick', 'family', 'school', 'travel', 'other'] as const;
export type LeaveReason = (typeof LEAVE_REASONS)[number];
export type LeaveNote = { reason: LeaveReason; note: string };
/** A guardian tells it from today up to a month ahead, two weeks at most in one go. */
export const LEAVE_AHEAD = 30, LEAVE_LONGEST = 14;

const DAY = 86_400_000;
const at = (day: string) => (/^\d{4}-\d{2}-\d{2}$/.test(day) ? Date.parse(`${day}T00:00:00Z`) : Number.NaN);
/** NaN compares false, so a day that is not a day is refused by the same line. */
export function leaveDaysAllowed(from: string, to: string, today: string): boolean {
  const start = at(from), end = at(to), now = at(today);
  return start >= now && start <= now + LEAVE_AHEAD * DAY && end >= start && end < start + LEAVE_LONGEST * DAY;
}
