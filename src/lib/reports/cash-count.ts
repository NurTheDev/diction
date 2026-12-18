/** Roadmap #11 · the cash check's arithmetic, pure: positive = more in the drawer than recorded (over), negative = short. */
export type CashCountRow = { operator: string; createdAt: Date | string; expected: number; counted: number; difference: number };

export function cashDifference(expected: number, counted: number): number {
  if (![expected, counted].every((n) => Number.isSafeInteger(n) && n >= 0)) throw Error('CASH_COUNT_INVALID');
  return counted - expected;
}

/** Whole taka typed by a person: Bangla or ASCII digits, nothing else. NaN when it isn't. */
export function countedTaka(raw: unknown): number {
  const ascii = String(raw ?? '').trim().replace(/[\u09e6-\u09ef]/g, (c) => String(c.charCodeAt(0) - 0x09e6));
  return /^\d{1,10}$/.test(ascii) ? Number(ascii) : NaN;
}

/** A recount replaces the earlier count: the newest row per person stands. */
export function latestCounts<T extends CashCountRow>(rows: T[]): T[] {
  const latest = new Map<string, T>();
  for (const row of rows) {
    const seen = latest.get(row.operator);
    if (!seen || new Date(row.createdAt).getTime() > new Date(seen.createdAt).getTime()) latest.set(row.operator, row);
  }
  return [...latest.values()];
}
