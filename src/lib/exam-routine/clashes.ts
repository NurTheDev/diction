/**
 * Roadmap #50 · exam routine clashes. The class timetable already warns about a teacher or room in two
 * places at once (src/lib/routine/conflicts.ts); this is the exam side. For one class and shift:
 *   • more exams on one date than one student should sit (three is the centre's usual exam day);
 *   • an exam on a date the daily routine marks a holiday;
 *   • an exam on the class's weekly day off.
 * A warning, never a block: a centre may mean it. Pure, so the page and the tests read the same rule.
 */
export type ExamClash =
  | { kind: 'sameDay'; date: string; subjects: string[] }
  | { kind: 'holiday'; date: string; subject: string; reason: string }
  | { kind: 'offDay'; date: string; subject: string };

export interface ClashEntry { date: string; subject: string; groups?: readonly string[] }

const weekdayOf = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

/** The centre's usual exam day has three subjects. */
export const USUAL_A_DAY = 3;

/** `sits` is the most papers one student has among these subjects: departments sit side by side. */
export function examClashes(entries: readonly ClashEntry[], holidays: Map<string, string>, offWeekdays: Set<number>, sits = (day: ClashEntry[]) => day.length): ExamClash[] {
  const byDate = new Map<string, ClashEntry[]>();
  for (const e of entries) byDate.set(e.date, [...(byDate.get(e.date) || []), e]);
  const out: ExamClash[] = [];
  for (const [date, day] of [...byDate].sort(([a], [b]) => a.localeCompare(b))) {
    if (sits(day) > USUAL_A_DAY) out.push({ kind: 'sameDay', date, subjects: day.map((e) => e.subject) });
    for (const { subject } of day) {
      if (holidays.has(date)) out.push({ kind: 'holiday', date, subject, reason: holidays.get(date) || '' });
      else if (offWeekdays.has(weekdayOf(date))) out.push({ kind: 'offDay', date, subject });
    }
  }
  return out;
}
