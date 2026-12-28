import { dhakaCalendar } from "@/lib/center/month-status";

/**
 * SSC 2027 starts on 14 March 2027 (Inter-Education Board Coordination Committee, revised routine). The boards move
 * these days now and then, so the owner's own dates in Website settings always win; an empty box shows nothing.
 */
export const DEFAULT_EXAM_DAYS = { ssc: "2027-03-14", hsc: "" };
export type ExamDays = { ssc: string; hsc: string };

const DAY = 86_400_000;
const at = (day: string) => Date.parse(`${day}T00:00:00Z`);

/** Days left for each public exam still to come; one that has begun or is more than a year away is not shown. */
export function examCountdowns(days: ExamDays, now = new Date()): { exam: "ssc" | "hsc"; day: string; year: number; left: number }[] {
  const { year, month, day } = dhakaCalendar(now), today = Date.UTC(year, month - 1, day);
  return (["ssc", "hsc"] as const).flatMap((exam) => {
    const left = Math.round((at(days[exam]) - today) / DAY);
    return left > 0 && left <= 366 ? [{ exam, day: days[exam], year: Number(days[exam].slice(0, 4)), left }] : [];
  }).sort((a, b) => a.left - b.left);
}
/** November to February families choose next year's class. */
export function admissionYear(now = new Date()): number | null {
  const { year, month } = dhakaCalendar(now);
  return month >= 11 ? year + 1 : month <= 2 ? year : null;
}
