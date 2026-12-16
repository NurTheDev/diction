/** Roll-call rules with no database: which days may be marked, what a valid sheet is, what a month adds up to. */
export const ROLL_STATUSES = ['present', 'absent', 'late'] as const;
export type RollStatus = typeof ROLL_STATUSES[number];

/** How far back a roll may be written or corrected. A teacher fixes this week; the office fixes the term. */
export const TEACHER_BACK_DAYS = 7;
export const OFFICE_BACK_DAYS = 62;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
function dayNumber(day: string): number { return Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10)) / 86400000; }
function realDay(day: string): boolean {
  if (!DAY.test(day)) return false;
  const d = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === day;
}

/** A roll is for a real calendar day, never the future, and within the role's correction window. */
export function rollDayAllowed(day: string, today: string, role: string): boolean {
  if (!realDay(day) || !realDay(today)) return false;
  const back = dayNumber(today) - dayNumber(day);
  return back >= 0 && back <= (role === 'teacher' ? TEACHER_BACK_DAYS : OFFICE_BACK_DAYS);
}

/**
 * Keep only marks for students on this class's sheet, with a known status, one per student (the last
 * one wins, as the operator's latest tap). Anything else is dropped rather than trusted.
 */
export function cleanMarks(input: { student: string; status: string }[], allowed: ReadonlySet<string>): { student: string; status: RollStatus }[] {
  const byStudent = new Map<string, RollStatus>();
  for (const row of input) {
    if (!allowed.has(row.student)) continue;
    if (!(ROLL_STATUSES as readonly string[]).includes(row.status)) continue;
    byStudent.set(row.student, row.status as RollStatus);
  }
  return [...byStudent].map(([student, status]) => ({ student, status }));
}

/**
 * One student's month from the class's rolls: `held` counts the days a roll was taken WITH this student on
 * it (a day before they joined, or while on hold, is not held for them), `attended` counts present + late.
 * Returns nulls when nothing was recorded, so Student Progress keeps "not entered" instead of 0 of 0.
 */
export function monthTotals(rolls: { marks: { student: string; status: string }[] }[], student: string): { daysHeld: number | null; daysAttended: number | null } {
  let held = 0, attended = 0;
  for (const roll of rolls) {
    const mark = roll.marks.find((m) => m.student === student);
    if (!mark) continue;
    held++;
    if (mark.status === 'present' || mark.status === 'late') attended++;
  }
  return held ? { daysHeld: Math.min(held, 31), daysAttended: Math.min(attended, 31) } : { daysHeld: null, daysAttended: null };
}

/** Students absent now who were not absent in the roll as it stood before this save: each absence alerts once. */
export function newlyAbsent(before: { student: string; status: string }[], after: { student: string; status: string }[]): string[] {
  const was = new Set(before.filter((m) => m.status === 'absent').map((m) => m.student));
  return after.filter((m) => m.status === 'absent' && !was.has(m.student)).map((m) => m.student);
}
