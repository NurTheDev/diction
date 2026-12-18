/**
 * UX-D · Smart defaults for creating an exam.
 *
 * Pure functions (no Node imports) so both the client form and the unit suite exercise the same rules:
 *   - pass mark follows the Bangladeshi one-third convention (100 → 33, 50 → 17, 25 → 8) until edited;
 *   - the centre's active grading scale is preselected instead of asked again on every exam;
 *   - a starting title is suggested from exam type + month + year until the operator types their own.
 */

/** One-third of full marks, nearest whole mark, clamped to [1, full] for positive full marks. */
export function passMarkFor(full: number): number {
  if (!Number.isFinite(full) || full <= 0) return 0;
  const whole = Math.round(full);
  if (whole <= 0) return 0;
  return Math.min(whole, Math.max(1, Math.round(whole / 3)));
}

/** Parse a Latin/Bangla numeric box into a non-negative integer (0 when blank or invalid). */
export function marksNumber(raw: string): number {
  const latin = raw.replace(/[\u09e6-\u09ef]/g, (c) =>
    String(c.charCodeAt(0) - 0x09e6),
  );
  const n = Number(latin.trim());
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

/** A saved scale name wins on edit; on create, the centre's active scale is chosen automatically. */
export function defaultScaleId(
  scales: readonly { id: string; name: string; active: boolean }[],
  savedScaleName = "",
): string {
  if (savedScaleName) {
    const saved = scales.find((s) => s.name === savedScaleName);
    if (saved) return saved.id;
  }
  return scales.find((s) => s.active)?.id ?? "";
}

/** "Monthly exam · December 2026" from an ISO date and catalog month table. */
export function suggestExamName(
  typeLabel: string,
  isoDate: string,
  months: readonly string[],
  yearText?: string,
): string {
  const label = typeLabel.trim();
  const match = isoDate.match(/^(\d{4})-(\d{2})-\d{2}$/);
  if (!label || !match) return "";
  const monthIndex = Number(match[2]) - 1;
  const monthName = months[monthIndex] || "";
  const year = yearText ?? match[1];
  return monthName
    ? `${label} · ${monthName} ${year}`
    : `${label} · ${year}`;
}

/** Make a model-test round identifiable without rewriting a manually saved title.
 * Also used by the list read model so older subject-less round titles remain recognisable. */
export function modelTestSubjectName(name:string,type:string,subjects:readonly string[]):string{
  if(type!=='model_test')return name;
  const subjectNames=subjects.map(subject=>subject.trim()).filter(Boolean);
  if(!subjectNames.length)return name;
  const missing=subjectNames.filter(subject=>!name.toLocaleLowerCase().includes(subject.toLocaleLowerCase()));
  return missing.length?`${name} · ${missing.join(' / ')}`:name;
}

/** One-click full/pass mark pairs offered on each subject row. */
export const MARK_PRESETS = [
  { full: 100, pass: 33 },
  { full: 50, pass: 17 },
  { full: 25, pass: 8 },
  { full: 30, pass: 10 },
] as const;

/** One-click two-component splits (written + MCQ) that fill parts, full and pass together. */
export const SPLIT_PRESETS = [
  { written: 50, mcq: 50 },
  { written: 25, mcq: 25 },
  { written: 70, mcq: 30 },
] as const;

export function splitTotal(written: number, mcq: number): {
  full: number;
  pass: number;
} {
  const full = written + mcq;
  return { full, pass: passMarkFor(full) };
}

/** Integer marks that actually reach each percentage floor for this exam's total.
 * The grader compares the unrounded percentage to each floor, NOT a rounded display percentage.
 * A narrow band can be unreachable on a small test; return null rather than inventing a mark.
 */
export function markBandsForTotal(
  total: number,
  ranges: readonly { min: number; grade: string }[],
): { grade: string; from: number; to: number }[] | null {
  if (!Number.isSafeInteger(total) || total <= 0) return null;
  const ordered = [...ranges].sort((a, b) => b.min - a.min);
  return ordered.map((band, index) => ({
    grade: band.grade,
    from: Math.ceil((band.min * total) / 100),
    to: index === 0 ? total : Math.ceil((ordered[index - 1].min * total) / 100) - 1,
  }));
}

/** Publication succeeded even when the optional SMS did not. Report delivery truthfully. */
export function publishSmsOutcome(input: {
  requested: boolean;
  sent: number;
  queued: boolean;
  issue: boolean;
}): 'sent' | 'queued' | 'issue' | 'none' {
  if (!input.requested) return 'none';
  if (input.issue) return 'issue';
  if (input.queued) return 'queued';
  return input.sent > 0 ? 'sent' : 'none';
}
