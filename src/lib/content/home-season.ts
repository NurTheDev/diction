import { dhakaCalendar } from "@/lib/center/month-status";

/**
 * SSC 2027 starts on 14 March 2027 (Inter-Education Board Coordination Committee, revised routine). Shown only until
 * the owner saves the first cards in Website settings; from then on their own list is the only one.
 */
export const DEFAULT_EXAM_DAYS = { ssc: "2027-03-14", hsc: "" };
export type ExamDays = { ssc: string; hsc: string };
export type HomeText = { bn: string; en: string };
/** One countdown: "SSC 2027", the words before the date, and a button. No link or no words means no button. */
export type HomeEvent = { title: HomeText; day: string; text: HomeText; button: HomeText; link: string; on: boolean };
/** Empty words mean the usual ones. `auto` is November to February. */
export type HomeAdmission = { show: "auto" | "on" | "off"; title: HomeText; text: HomeText; button: HomeText; link: string };
export type HomeCards = { events: HomeEvent[]; admission: HomeAdmission };

const DAY = 86_400_000, NONE = { bn: "", en: "" };
const at = (day: string) => Date.parse(`${day}T00:00:00Z`);
/** Whole days from today in Dhaka to a day; below zero it is over. */
export function daysLeft(day: string, now = new Date()): number {
  const today = dhakaCalendar(now);
  return Math.round((at(day) - Date.UTC(today.year, today.month - 1, today.day)) / DAY);
}
/** The two nearest events that are on, from a year before until the day itself; what is over leaves by itself. */
export const nearEvents = (events: readonly HomeEvent[], now = new Date()): (HomeEvent & { left: number })[] =>
  events.map((event) => ({ ...event, left: daysLeft(event.day, now) }))
    .filter((event) => event.on && event.left >= 0 && event.left <= 366).sort((a, b) => a.left - b.left).slice(0, 2);
/** The same event a year later: its day, and the year written in its title. */
export function nextYearEvent(event: HomeEvent): HomeEvent {
  const year = Number(event.day.slice(0, 4)), bangla = (value: number) => String(value).replace(/\d/g, (digit) => String.fromCharCode(0x09e6 + Number(digit)));
  const move = (text: string) => text.replaceAll(String(year), String(year + 1)).replaceAll(bangla(year), bangla(year + 1));
  // 29 February has no twin next year.
  return { ...event, on: true, day: `${year + 1}${event.day.slice(4).replace("-02-29", "-02-28")}`, title: { bn: move(event.title.bn), en: move(event.title.en) } };
}
/** What stands on the front page before the owner has saved any card. */
export const defaultCards = (days: ExamDays, words: (exam: "ssc" | "hsc", year: string) => Pick<HomeEvent, "title" | "text" | "button">): HomeCards => ({
  events: (["ssc", "hsc"] as const).filter((exam) => days[exam]).map((exam) => ({ ...words(exam, days[exam].slice(0, 4)), day: days[exam], link: `/courses?grade=${exam}-model-test`, on: true })),
  admission: { show: "auto", title: NONE, text: NONE, button: NONE, link: "" },
});
/** November to February families choose next year's class. */
export function admissionYear(now = new Date()): number | null {
  const { year, month } = dhakaCalendar(now);
  return month >= 11 ? year + 1 : month <= 2 ? year : null;
}
/** The year on the admission card, or null when it is not shown. */
export const admissionCardYear = (show: HomeAdmission["show"], now = new Date()): number | null =>
  show === "off" ? null : admissionYear(now) ?? (show === "on" ? dhakaCalendar(now).year : null);
