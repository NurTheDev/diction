/** A student's own mark to reach in one subject, and how the exams since then went. Pure, so it is tested alone. */
export type GoalSubject = { name: string; obtained: number | null; full: number; absent: boolean };
export type GoalResult = { date: string; subjects: readonly GoalSubject[] };
export type Goal = { subject: string; from: number; full: number; target: number; /** The exam it started from; only later ones count. */ since: string };
export type GoalState = { best: number | null; /** On the goal's own scale: 27 of 30 stays "of 30" when the next exam was out of 100. */ now: number; reached: boolean };
export const MAX_GOALS = 3;

const round = (value: number) => Math.round(value * 10) / 10;
/** The last mark in every subject, newest exam first. An exam not sat says nothing. */
export function lastMarks(results: readonly GoalResult[]): { subject: string; obtained: number; full: number; date: string }[] {
  const seen = new Map<string, { subject: string; obtained: number; full: number; date: string }>();
  for (const result of [...results].sort((a, b) => b.date.localeCompare(a.date))) for (const row of result.subjects)
    if (!seen.has(row.name) && !row.absent && row.obtained !== null && row.full > 0) seen.set(row.name, { subject: row.name, obtained: row.obtained, full: row.full, date: result.date });
  return [...seen.values()];
}
export function goalState(goal: Goal, results: readonly GoalResult[]): GoalState {
  const later = results.filter((result) => result.date > goal.since).flatMap((result) => result.subjects)
    .filter((row) => row.name === goal.subject && !row.absent && row.obtained !== null && row.full > 0).map((row) => row.obtained! / row.full * goal.full);
  const best = later.length ? round(Math.max(...later)) : null;
  return { best, now: best ?? goal.from, reached: best !== null && best >= goal.target };
}
/** The subjects to practise: the lowest marks of one exam, below 80%, three at most. */
export const weakSubjects = <T extends GoalSubject>(subjects: readonly T[]): T[] => subjects.filter((row) => !row.absent && row.obtained !== null && row.full > 0 && row.obtained / row.full < 0.8)
  .sort((a, b) => a.obtained! / a.full - b.obtained! / b.full).slice(0, 3);
/** "Bangla 1st paper" of an exam and a practice test called "Bangla" are one subject. */
export function sameSubject(a: string, b: string): boolean {
  const plain = (text: string) => text.normalize('NFC').toLowerCase().replace(/[\s.()\-–]+/g, ' ').trim();
  const x = plain(a), y = plain(b);
  return !!x && !!y && (x === y || x.startsWith(`${y} `) || y.startsWith(`${x} `));
}
