/**
 * UX-E · Pure helpers behind the teacher home workspace.
 *
 * No database or 'use client' import: the reader, the UI and the unit suite all share these rules.
 * Nothing here touches fees, payments, dues or guardian fields — only exam dates, class ids and
 * published `CenterExamResult` grades/percentages.
 */

import type { PipelineStage } from "mongoose";
import type { Language } from "@/lib/routine/time";

/** English when available on an English screen, Bangla otherwise — shared by both portal pulses. */
export function localName(
  name: { bn?: string; en?: string } | null | undefined,
  language: Language,
): string {
  if (!name) return "";
  return (language === "en" ? name.en || name.bn : name.bn || name.en) || "";
}

export type ScheduleDayLike = {
  date: string;
  rows: unknown[];
};

export type ScheduleLike = {
  today: ScheduleDayLike;
  week: ScheduleDayLike[];
};

/** Today if the teacher has periods today; otherwise the next day in the 7-day week that has any. */
export function nextTeachingDay(schedule: ScheduleLike | null): {
  day: ScheduleDayLike | null;
  isToday: boolean;
} {
  if (!schedule) return { day: null, isToday: false };
  if (schedule.today.rows.length > 0)
    return { day: schedule.today, isToday: true };
  const upcoming = schedule.week
    .slice(1)
    .find((day) => day.rows.length > 0);
  return { day: upcoming ?? null, isToday: false };
}

/** Sum active enrollment counts across only the classes of this exam that belong to the teacher. */
export function enrolledInClasses(
  counts: ReadonlyMap<string, number>,
  classIds: readonly string[],
): number {
  return classIds.reduce((sum, id) => sum + (counts.get(id) ?? 0), 0);
}

/** Pass percentage over present candidates; `null` when nobody was present (never a fake 0%). */
export function passRate(passed: number, present: number): number | null {
  if (!Number.isFinite(present) || present <= 0) return null;
  return Math.round((Math.max(0, passed) / present) * 1000) / 10;
}

/** Mean of present percentages; `null` when there are none. */
export function meanPercent(values: readonly number[]): number | null {
  const valid = values.filter((v) => Number.isFinite(v) && v >= 0);
  if (!valid.length) return null;
  const sum = valid.reduce((a, b) => a + b, 0);
  return Math.round((sum / valid.length) * 10) / 10;
}

/**
 * Published-result summary per exam for the teacher's own classes.
 * Absence is NOT a zero: `$avg` and `$max` skip ABSENT rows via `null`, and pass rate divides by
 * `present`, matching `ResultTrend` and `student-results.ts`.
 */
export function classPerformancePipeline(
  examIds: readonly unknown[],
  classIds: readonly unknown[],
): PipelineStage[] {
  const present = { $ne: ["$grade", "ABSENT"] };
  return [
    { $match: { exam: { $in: [...examIds] }, classGroup: { $in: [...classIds] } } },
    {
      $group: {
        _id: "$exam",
        total: { $sum: 1 },
        present: { $sum: { $cond: [present, 1, 0] } },
        passed: {
          $sum: {
            $cond: [{ $and: [present, { $ne: ["$grade", "F"] }] }, 1, 0],
          },
        },
        aPlus: { $sum: { $cond: [{ $eq: ["$grade", "A+"] }, 1, 0] } },
        avgPct: { $avg: { $cond: [present, "$percentage", null] } },
        topPct: { $max: { $cond: [present, "$percentage", null] } },
      },
    },
  ];
}

import { isShiftKey, shiftKeyOfWord, type ClassShiftKey } from "@/lib/classes/class-shared";

/**
 * Map a stored shift (canonical key OR its stored Bangla label) back to its canonical key so an English
 * portal screen can print the catalog's English word instead of leaking the stored Bangla label.
 * Free-text shifts (the owner's own word) return `null` and are shown verbatim.
 */
export function displayShift(
  word: string,
  bnLabels: readonly string[],
): ClassShiftKey | null {
  const value = String(word || "").trim();
  if (!value) return null;
  if (isShiftKey(value)) return value;
  return shiftKeyOfWord(value, bnLabels) ?? null;
}

/** Relative bar height (10–100%) for a compact 0–100 exam-average bar chart. */
export function barHeightPct(avgPct: number | null): number {
  if (avgPct === null || !Number.isFinite(avgPct)) return 0;
  return Math.min(100, Math.max(avgPct > 0 ? 10 : 0, Math.round(avgPct)));
}
