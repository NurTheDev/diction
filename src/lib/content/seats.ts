/**
 * Roadmap #26 · seats left on a public course card. A course shows seats only when the office set a
 * number and linked the real class; the count of active students in that class fills them live.
 * null = show nothing. Never negative: an over-full class is simply full.
 */
export function seatsLeft(seats: unknown, enrolled: number | null): number | null {
  const total = Number(seats);
  if (!Number.isInteger(total) || total < 1 || enrolled === null || !Number.isInteger(enrolled) || enrolled < 0) return null;
  return Math.max(0, total - enrolled);
}
