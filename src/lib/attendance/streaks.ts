/**
 * #49 · Attendance streaks and badges. Computed from the marks read for one learner, never stored.
 * Late counts as present (they came). Pure, so the rules are tested alone.
 *
 * `current` is the run of attended classes ending at the newest mark. A badge, once earned, stays
 * earned: the streak badges come from the longest attended run in the marks, and the full-month
 * badge from any completed calendar month whose recorded classes were all attended.
 */
export type StreakMark = { day: string; status: string };

export const STREAK_MILESTONES = [5, 10, 20] as const;
export type StreakBadgeKey = "streak5" | "streak10" | "streak20" | "fullMonth";

export interface AttendanceStreak {
  current: number;
  best: number;
  fullMonth: string | null;
  badges: Record<StreakBadgeKey, boolean>;
}

const attended = (status: string): boolean => status === "present" || status === "late";

export function attendanceStreak(
  marks: readonly StreakMark[],
  today: string,
): AttendanceStreak {
  const ordered = [...marks]
    .filter((mark) => typeof mark.day === "string" && mark.day.length > 0)
    .sort((a, b) => b.day.localeCompare(a.day));

  let current = 0;
  for (const mark of ordered) {
    if (!attended(mark.status)) break;
    current += 1;
  }

  let best = 0;
  let run = 0;
  for (const mark of ordered) {
    if (attended(mark.status)) {
      run += 1;
      if (run > best) best = run;
    } else {
      run = 0;
    }
  }

  const currentMonth = /^\d{4}-\d{2}-\d{2}$/.test(today)
    ? today.slice(0, 7)
    : "";
  const months = new Map<string, { classes: number; present: number }>();
  for (const mark of ordered) {
    const month = mark.day.slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(month)) continue;
    if (!currentMonth || month >= currentMonth) continue;
    const row = months.get(month) ?? { classes: 0, present: 0 };
    row.classes += 1;
    if (attended(mark.status)) row.present += 1;
    months.set(month, row);
  }
  const fullMonths = [...months.entries()]
    .filter(([, row]) => row.classes > 0 && row.present === row.classes)
    .map(([month]) => month)
    .sort();
  const fullMonth = fullMonths.length ? fullMonths[fullMonths.length - 1] : null;

  return {
    current,
    best,
    fullMonth,
    badges: {
      streak5: best >= STREAK_MILESTONES[0],
      streak10: best >= STREAK_MILESTONES[1],
      streak20: best >= STREAK_MILESTONES[2],
      fullMonth: fullMonth !== null,
    },
  };
}
