/** Three answers of a guardian, turned into one class. Pure, so it is tested alone. */
export const FINDER_NEEDS = ['all', 'weak', 'exam'] as const;
export const FINDER_TIMES = ['any', 'morning', 'day', 'evening', 'night'] as const;
export type FinderNeed = (typeof FINDER_NEEDS)[number];
export type FinderTime = (typeof FINDER_TIMES)[number];

/** Class 10 and 12 before their board exam have a batch of their own; everybody else goes to their class. */
export const fittingGrade = (grade: string, need: FinderNeed): string => need !== 'exam' ? grade : grade === '10' ? 'ssc-model-test' : grade === '12' ? 'hsc-model-test' : grade;
