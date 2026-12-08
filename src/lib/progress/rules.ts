/** Student Progress policy. All scores are displayed beside their components; missing != zero. */
export const AREA_KEYS = ['homework', 'focus', 'behavior', 'writing'] as const;
export type Area = (typeof AREA_KEYS)[number];
export type Ratings = Record<Area, number | null>;
export type Component = 'attendance' | 'exams' | Area;
/** Product defaults. Change these together with the explanatory copy and regression tests. */
export const WEIGHTS: Record<Component, number> = {
  attendance: 25, exams: 30, homework: 15, focus: 10, behavior: 10, writing: 10,
};
export type Assessment = {
  daysHeld: number | null;
  homeworkAssigned: number | null;
  homeworkCompleted: number | null;
  interruptsClass: boolean | null;
  behaviorEvidence: string;
  priorTargetStatus: 'achieved' | 'partly' | 'not_yet' | null;
  priorTargetNote: string;
  daysAttended: number | null;
  ratings: Ratings;
  strengths: string;
  improvements: string;
  targets: string;
  support: string;
  familyNote: string;
  writingFeedback: string;
  focusFeedback: string;
};
export type ExamEvidence = { id: string; name: { bn: string; en: string }; percentage: number | null; absent: boolean;
  sourceRevision?: number; sourceUpdatedAt?: string; examUpdatedAt?: string };
export type Index = { value: number | null; coverage: number; components: Partial<Record<Component, number>>; weights: Record<Component, number> };
export const blankAssessment = (): Assessment => ({
  daysHeld: null, daysAttended: null, homeworkAssigned: null, homeworkCompleted: null,
  interruptsClass: null, behaviorEvidence: '', priorTargetStatus: null, priorTargetNote: '',
  ratings: { homework: null, focus: null, behavior: null, writing: null },
  strengths: '', improvements: '', targets: '', support: '', familyNote: '', writingFeedback: '', focusFeedback: '',
});
export function validMonth(month: string): boolean {
  return /^(19|20|21)\d{2}-(0[1-9]|1[0-2])$/.test(month);
}
export function monthDays(month: string): number {
  if (!validMonth(month)) throw Error('INVALID_MONTH');
  return new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
}
export function validateAssessment(input: Assessment, month: string): void {
  const { daysHeld: held, daysAttended: attended } = input;
  if ((held === null) !== (attended === null) ||
      (held !== null && (!Number.isSafeInteger(held) || held < 0 || held > monthDays(month))) ||
      (attended !== null && (!Number.isSafeInteger(attended) || attended < 0 || attended > (held ?? 0))))
    throw Error('INVALID_ATTENDANCE');
  const { homeworkAssigned: assigned, homeworkCompleted: completed } = input;
  if ((assigned === null) !== (completed === null) ||
      (assigned !== null && (!Number.isSafeInteger(assigned) || assigned < 0 || assigned > 200)) ||
      (completed !== null && (!Number.isSafeInteger(completed) || completed < 0 || completed > (assigned ?? 0))))
    throw Error('INVALID_HOMEWORK');
  if (input.interruptsClass !== null && typeof input.interruptsClass !== 'boolean') throw Error('INVALID_INPUT');
  if (input.priorTargetStatus !== null && !['achieved', 'partly', 'not_yet'].includes(input.priorTargetStatus)) throw Error('INVALID_INPUT');
  for (const key of AREA_KEYS) {
    const value = input.ratings[key];
    if (value !== null && (!Number.isSafeInteger(value) || value < 1 || value > 5)) throw Error('INVALID_RATING');
  }
  for (const key of ['strengths', 'improvements', 'targets', 'support', 'familyNote', 'writingFeedback', 'focusFeedback', 'behaviorEvidence', 'priorTargetNote'] as const)
    if (input[key].length > 500) throw Error('TOO_LONG');
}
/** Equal-weight mean of taken published exams. An absent exam contributes no score. */
export function score(input: Assessment, exams: ExamEvidence[]): Index {
  const components: Index['components'] = {};
  if (input.daysHeld !== null && input.daysHeld > 0 && input.daysAttended !== null)
    components.attendance = 100 * input.daysAttended / input.daysHeld;
  const taken = exams.filter(e => !e.absent && e.percentage !== null);
  if (taken.length) components.exams = taken.reduce((sum, e) => sum + e.percentage!, 0) / taken.length;
  for (const key of AREA_KEYS) {
    const rating = input.ratings[key];
    if (rating !== null) components[key] = (rating - 1) * 25;
  }
  const keys = Object.keys(components) as Component[];
  const coverage = keys.reduce((sum, key) => sum + WEIGHTS[key], 0);
  return { value: coverage ? Math.round(keys.reduce((sum, key) => sum + components[key]! * WEIGHTS[key], 0) / coverage * 10) / 10 : null,
    coverage, components, weights: { ...WEIGHTS } };
}
/** Only compare identical coverage sets, never an absent/no-exam month against a full month. */
export function comparableChange(current: Index, earlier: Index): number | null {
  const keys = (Object.keys(current.components) as Component[]).sort();
  if (current.value === null || earlier.value === null ||
      keys.join(',') !== Object.keys(earlier.components).sort().join(',') ||
      keys.some(key => current.weights[key] !== earlier.weights[key])) return null;
  return Math.round((current.value - earlier.value) * 10) / 10;
}
export function previousMonth(month: string): string {
  if (!validMonth(month)) throw Error('INVALID_MONTH');
  const year = Number(month.slice(0, 4)), m = Number(month.slice(5, 7));
  return `${m === 1 ? year - 1 : year}-${String(m === 1 ? 12 : m - 1).padStart(2, '0')}`;
}

/** All six dimensions compare independently. A partial period cannot claim a full-month trend. */
export function completeMonth(month: string, asOf: string): boolean {
  return validMonth(month) && asOf >= `${month}-${String(monthDays(month)).padStart(2, '0')}`;
}
export function componentChange(current: Index, earlier: Index, key: Component): number | null {
  const a = current.components[key], b = earlier.components[key];
  return a === undefined || b === undefined ? null : Math.round((a - b) * 10) / 10;
}
export type Concern = 'attendance' | 'homework' | 'examDrop' | 'interruptions';
/** Signals for follow-up, not diagnoses. Only recorded evidence can trigger one. */
export function concerns(current: Assessment, index: Index, previous?: Index | null): Concern[] {
  const flags: Concern[] = [];
  if (index.components.attendance !== undefined && index.components.attendance < 75) flags.push('attendance');
  if (current.homeworkAssigned && current.homeworkCompleted !== null &&
      current.homeworkCompleted / current.homeworkAssigned < 0.7) flags.push('homework');
  if (previous && componentChange(index, previous, 'exams') !== null &&
      componentChange(index, previous, 'exams')! <= -10) flags.push('examDrop');
  if (current.interruptsClass === true) flags.push('interruptions');
  return flags;
}
export function validObservationDate(day: string, month: string, today: string): boolean {
  if (!validMonth(month) || !/^\d{4}-\d{2}-\d{2}$/.test(day) || day.slice(0, 7) !== month || day > today) return false;
  const date = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === day;
}

/** Detect changed exam evidence without mutating an old family-facing report. */
export function examEvidenceChanged(saved:ExamEvidence[],fresh:ExamEvidence[]):boolean {
  if(saved.length!==fresh.length)return true;
  const current=new Map(fresh.map(exam=>[exam.id,exam]));
  return saved.some(old=>{
    const next=current.get(old.id);
    return !next || old.absent!==next.absent || old.percentage!==next.percentage ||
      old.name.bn!==next.name.bn || old.name.en!==next.name.en ||
      (old.sourceRevision!==undefined && old.sourceRevision!==next.sourceRevision) ||
      (old.sourceUpdatedAt!==undefined && old.sourceUpdatedAt!==next.sourceUpdatedAt) ||
      (old.examUpdatedAt!==undefined && old.examUpdatedAt!==next.examUpdatedAt);
  });
}
