/**
 * #10 · Rules-based discount, suggestion only. The collect screen shows what the sibling rule would
 * give and the operator decides whether to use it; nothing here writes a payment, and the stored
 * `discount` field and every total that reads it are unchanged. Percent 0 (the default) means off.
 */
export const MAX_SIBLING_PERCENT = 50;

export function validSiblingPercent(raw: unknown): number | null {
  const text = String(raw ?? '').trim().replace(/[\u09e6-\u09ef]/g, (c) => String(c.charCodeAt(0) - 0x09e6));
  if (!/^\d{1,2}$/.test(text)) return null;
  const n = Number(text);
  return n >= 0 && n <= MAX_SIBLING_PERCENT ? n : null;
}

/**
 * The suggested taka for one receipt: the percent of each monthly line being collected, each rounded
 * down to whole taka, summed. `usable` is false when the server would refuse it (it stores a receipt's
 * discount on the first monthly line and refuses one that reaches that line's amount).
 */
export function siblingSuggestion(input: { percent: number; siblings: number; monthlyLines: number[] }): { amount: number; usable: boolean } {
  const { percent, siblings, monthlyLines } = input;
  if (!(percent > 0) || siblings < 1 || !monthlyLines.length) return { amount: 0, usable: false };
  const amount = monthlyLines.reduce((sum, line) => sum + (Number.isSafeInteger(line) && line > 0 ? Math.floor((line * percent) / 100) : 0), 0);
  return { amount, usable: amount > 0 && amount < monthlyLines[0] };
}
