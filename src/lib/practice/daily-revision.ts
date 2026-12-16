/**
 * #15 · Daily revision: the same few mistakes all day, a different few tomorrow. Picked by a small
 * hash of day + key, so it needs no storage and a reload does not reshuffle.
 */
const hash = (text: string) => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
};

export function dailyPick<T extends { key: string }>(items: T[], day: string, count = 5): T[] {
  return [...items].sort((a, b) => hash(`${day}|${a.key}`) - hash(`${day}|${b.key}`) || a.key.localeCompare(b.key)).slice(0, count);
}
