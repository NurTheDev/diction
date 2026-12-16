import { isPrivateRoute } from '@/lib/motion/private-route';

/**
 * #31 · Rules for the self-hosted page-view counter. No cookies, no IP, no user: one counter per public
 * path per Dhaka day. Pure, so the rules are tested without a server.
 */
const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse|curl|wget|python|axios|node-fetch/i;

export function isBot(userAgent: string | null | undefined): boolean {
  return !userAgent || BOT.test(userAgent);
}

/** The path to count, without locale and query, or null when the page is not a public page. */
export function countablePath(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length > 300 || !raw.startsWith('/')) return null;
  const path = raw.split(/[?#]/, 1)[0];
  if (isPrivateRoute(path) || /^\/(api|_next)(\/|$)/.test(path) || /^\/(bn|en)\/(login|verify)(\/|$)/.test(path)) return null;
  const bare = path.replace(/^\/(bn|en)(?=\/|$)/, '') || '/';
  if (!/^[\w\-/.%]+$/.test(bare)) return null;
  return bare.length > 1 ? bare.replace(/\/+$/, '') : '/';
}

/** Totals for a report: views per day (oldest first) and the busiest paths. */
export function viewSummary(rows: { day: string; path: string; count: number }[], top = 10) {
  const days = new Map<string, number>(), paths = new Map<string, number>();
  for (const row of rows) {
    days.set(row.day, (days.get(row.day) || 0) + row.count);
    paths.set(row.path, (paths.get(row.path) || 0) + row.count);
  }
  return {
    total: rows.reduce((sum, row) => sum + row.count, 0),
    days: [...days].sort(([a], [b]) => a.localeCompare(b)).map(([day, count]) => ({ day, count })),
    paths: [...paths].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, top).map(([path, count]) => ({ path, count })),
  };
}
