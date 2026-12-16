/** Roadmap #37 · whose drawer still needs counting today, and whose count did not match. Pure. */
export type DrawerStatus = { took: number; counted: number; waiting: number; off: number };

export function drawerStatus(operatorsWhoTookMoney: string[], latest: { operator: string; difference: number }[]): DrawerStatus {
  const took = new Set(operatorsWhoTookMoney.filter(Boolean));
  const counts = new Map(latest.map((c) => [c.operator, c.difference]));
  const waiting = [...took].filter((id) => !counts.has(id)).length;
  return { took: took.size, counted: counts.size, waiting, off: [...counts.values()].filter((d) => d !== 0).length };
}
