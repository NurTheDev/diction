/**
 * Which families need a call: absence, falling marks and unpaid months read together. One of them happens to
 * everybody; two at once, or a long absence alone, is how a student leaves. Pure, so it is tested alone.
 */
export const RISK = { rolls: 5, absentShare: 0.4, markDrop: 15, lowMark: 33, dueMonths: 2 } as const;
export type RiskFacts = { /** Absences in a row up to the last roll. */ streak: number; rolls: number; absent: number; /** Exam percentages, newest first; an exam not sat is left out. */ marks: readonly number[]; dueMonths: number };
export type RiskSignal = 'absent' | 'marks' | 'dues';

export function markFall(marks: readonly number[]): { now: number; before: number } | null {
  if (!marks.length) return null;
  const now = marks[0], earlier = marks.slice(1, 4);
  return { now, before: earlier.length ? earlier.reduce((sum, mark) => sum + mark, 0) / earlier.length : now };
}
export function riskSignals(facts: RiskFacts, longStreak = 3): RiskSignal[] {
  const fall = markFall(facts.marks);
  return [
    facts.streak >= longStreak || facts.rolls >= RISK.rolls && facts.absent / facts.rolls >= RISK.absentShare ? 'absent' as const : null,
    fall && (fall.before - fall.now >= RISK.markDrop || fall.now < RISK.lowMark) ? 'marks' as const : null,
    facts.dueMonths >= RISK.dueMonths ? 'dues' as const : null,
  ].filter((signal) => signal !== null);
}
/** A long absence is enough by itself; the others only together. */
export const needsCall = (facts: RiskFacts, longStreak = 3): boolean => facts.streak >= longStreak || riskSignals(facts, longStreak).length > 1;
