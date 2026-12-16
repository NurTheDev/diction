/**
 * #17 · Dropout early warning. A student is "at risk" when their most recent roll calls are all
 * absences, at least `min` in a row. Late counts as present (they came). Pure, so it is tested alone.
 */
export const AT_RISK_MIN_ABSENCES = 3;

export type RollMark = { day: string; student: string; status: string };

/** Each student's run of absences counted back from their latest roll call; only runs ≥ min. */
export function absentStreaks(marks: RollMark[], min = AT_RISK_MIN_ABSENCES): Map<string, { absences: number; since: string }> {
  const byStudent = new Map<string, RollMark[]>();
  for (const mark of marks) {
    const list = byStudent.get(mark.student) ?? [];
    list.push(mark);
    byStudent.set(mark.student, list);
  }
  const out = new Map<string, { absences: number; since: string }>();
  for (const [student, list] of byStudent) {
    list.sort((a, b) => b.day.localeCompare(a.day));
    let absences = 0, since = '';
    for (const mark of list) {
      if (mark.status !== 'absent') break;
      absences += 1;
      since = mark.day;
    }
    if (absences >= min) out.set(student, { absences, since });
  }
  return out;
}
