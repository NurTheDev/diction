import { formatClass, formatDigits, formatNumber, type Digits } from "@/lib/admin/format";
import { subjectValues } from "@/lib/subjects";

/** PublicSheet.subject is free text in MongoDB; map common English spellings onto the catalog subjects. */
const SUBJECT_ALIASES: Record<string, (typeof subjectValues)[number]> = {
  bangla: "bangla",
  bengali: "bangla",
  english: "english",
  math: "math",
  maths: "math",
  mathematics: "math",
  science: "science",
  "general science": "science",
  other: "other",
  others: "other",
  "other subjects": "other",
};

export function sheetSubjectLabel(
  subject: string,
  subjects: readonly string[],
): string {
  const trimmed = subject.trim();
  if (!trimmed) return "";
  const key = SUBJECT_ALIASES[trimmed.toLowerCase()];
  if (!key) return trimmed;
  return subjects[subjectValues.indexOf(key)] || trimmed;
}

export function sheetClassLabel(
  className: string,
  locale: string,
  classPrefix: string,
): string {
  const trimmed = className.trim();
  if (!trimmed) return "";
  const digits: Digits = locale === "bn" ? "bn" : "en";
  if (/^\d{1,2}$/.test(trimmed)) {
    return formatClass(trimmed, digits, locale === "bn" ? "bn" : "en", classPrefix);
  }
  return trimmed.replace(/\d+/g, (run) => formatDigits(run, digits));
}

export function sheetFileSize(
  bytes: number | null | undefined,
  locale: string,
): { value: string; unit: "sizeKb" | "sizeMb" } | null {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return null;
  const digits: Digits = locale === "bn" ? "bn" : "en";
  if (bytes >= 1024 * 1024) {
    return {
      value: formatDigits((bytes / (1024 * 1024)).toFixed(1), digits),
      unit: "sizeMb",
    };
  }
  return {
    value: formatNumber(Math.max(1, Math.round(bytes / 1024)), digits),
    unit: "sizeKb",
  };
}
