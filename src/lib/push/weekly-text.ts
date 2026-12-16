/** Pure parts of the weekly per-child summary (roadmap #19): when it runs, its period key and its words. */
import { formatNumber } from '@/lib/admin/format';

/** Friday (the Bangladesh weekend), at the 07:05 Dhaka job. */
export const WEEKLY_DAY = 5;

/** The Dhaka weekday of a moment, 0 = Sunday. */
export function dhakaWeekday(now: Date): number {
  return new Date(now.getTime() + 6 * 3600000).getUTCDay();
}

/** ISO week of a `YYYY-MM-DD` day, e.g. `2026-W51`: the once-only key's period. */
export function isoWeek(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  const thursday = new Date(date.getTime() + (3 - ((date.getUTCDay() + 6) % 7)) * 86400000);
  const yearStart = Date.UTC(thursday.getUTCFullYear(), 0, 1);
  const week = 1 + Math.floor((thursday.getTime() - yearStart) / 604800000);
  return `${thursday.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

export type WeeklyFacts = { name: string; held: number; present: number; absent: number; dueMonths: number | null; examsNextWeek: number };
export type WeeklyTexts = { weeklyTitle: string; weeklyAttendance: string; weeklyNoRoll: string; weeklyDues: string; weeklyNoDues: string; weeklyExams: string };

const fill = (template: string, values: Record<string, string>) => template.replace(/\{(\w+)\}/g, (whole, key) => values[key] ?? whole);

/** One child's week in one short notification. A fee figure the ledger could not read is left out, never shown as 0. */
export function weeklyMessage(facts: WeeklyFacts, texts: WeeklyTexts, locale: 'bn' | 'en'): { title: string; body: string } {
  const n = (value: number) => formatNumber(value, locale);
  const parts = [
    facts.held ? fill(texts.weeklyAttendance, { present: n(facts.present), held: n(facts.held), absent: n(facts.absent) }) : texts.weeklyNoRoll,
    facts.dueMonths === null ? '' : facts.dueMonths ? fill(texts.weeklyDues, { count: n(facts.dueMonths) }) : texts.weeklyNoDues,
    facts.examsNextWeek ? fill(texts.weeklyExams, { count: n(facts.examsNextWeek) }) : '',
  ].filter(Boolean);
  return { title: fill(texts.weeklyTitle, { name: facts.name }), body: parts.join(' · ') };
}
