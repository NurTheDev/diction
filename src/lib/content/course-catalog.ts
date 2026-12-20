/**
 * Course catalog taxonomy: expanded subjects, custom subjects, and batch grades
 * (Classes 1–12 plus Old 10, SSC Model Test, Old HSC, and HSC Model Test).
 *
 * Pure and client-safe. The original 5 `subjectValues` in `src/lib/subjects.ts`
 * remain unchanged for Admissions, Trial Booking, and Public Sheets compatibility.
 */

export const COURSE_REGULAR_GRADES = [
  '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12',
] as const;

export const COURSE_SPECIAL_GRADES = [
  'old-10',
  'ssc-model-test',
  'old-hsc',
  'hsc-model-test',
] as const;

export const COURSE_BATCH_GRADES = [
  '1', '2', '3', '4', '5', '6', '7', '8', '9', '10',
  'old-10', 'ssc-model-test',
  '11', '12',
  'old-hsc', 'hsc-model-test',
] as const;

export type CourseBatchGrade = (typeof COURSE_BATCH_GRADES)[number];
export type CourseSpecialGrade = (typeof COURSE_SPECIAL_GRADES)[number];

export const COURSE_GRADE_LABEL_KEYS: Record<CourseSpecialGrade, string> = {
  'old-10': 'gradeLabels.old10',
  'ssc-model-test': 'gradeLabels.sscModelTest',
  'old-hsc': 'gradeLabels.oldHsc',
  'hsc-model-test': 'gradeLabels.hscModelTest',
};

export const COURSE_SUBJECT_VALUES = [
  'bangla',
  'english',
  'math',
  'science',
  'higher_math',
  'physics',
  'chemistry',
  'biology',
  'ict',
  'accounting',
  'finance',
  'business',
  'management',
  'economics',
  'civics',
  'history',
  'geography',
  'bgs',
  'religion',
  'all_subjects',
  'other',
] as const;

export type CourseSubjectValue = (typeof COURSE_SUBJECT_VALUES)[number];

export interface CustomSubjectOption {
  key: string;
  bn: string;
  en: string;
}

export const COURSE_CUSTOM_SUBJECT_SENTINEL = '__custom__';
const CUSTOM_SUBJECT_KEY_RE = /^custom-[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function isBuiltInCourseSubject(value: string): value is CourseSubjectValue {
  return (COURSE_SUBJECT_VALUES as readonly string[]).includes(value);
}

export function isCustomCourseSubjectKey(value: string): boolean {
  return CUSTOM_SUBJECT_KEY_RE.test(value) && value.length <= 60;
}

export function isSpecialCourseGrade(value: string): value is CourseSpecialGrade {
  return (COURSE_SPECIAL_GRADES as readonly string[]).includes(value);
}

export function courseSubjectSlug(labelEn: string): string {
  const base = labelEn
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50);
  return base ? `custom-${base}` : 'custom-subject';
}

export function formatCourseGrade(
  grade: string,
  locale: 'bn' | 'en',
  classWord: string,
  tCourseCms: (key: string) => string,
  withClassPrefix = true,
): string {
  if (isSpecialCourseGrade(grade)) {
    return tCourseCms(COURSE_GRADE_LABEL_KEYS[grade]);
  }
  const n = Number(grade);
  const num = Number.isFinite(n)
    ? new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en', { useGrouping: false }).format(n)
    : grade;
  return withClassPrefix ? `${classWord} ${num}` : num;
}

export function formatCourseSubject(
  subject: string,
  customSubject: { bn?: string; en?: string } | null | undefined,
  locale: 'bn' | 'en',
  tCourseCms: (key: string) => string,
): string {
  if (customSubject && (customSubject.bn || customSubject.en)) {
    return (locale === 'bn' ? customSubject.bn || customSubject.en : customSubject.en || customSubject.bn) || subject;
  }
  if (isBuiltInCourseSubject(subject)) {
    return tCourseCms(`subjectLabels.${subject}`);
  }
  return subject.replace(/^custom-/, '').replace(/-/g, ' ');
}
