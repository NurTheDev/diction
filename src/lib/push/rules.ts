/** Pure checks for web push, shared by the action, the sender and the tests. */

export type CleanSubscription = { endpoint: string; keys: { p256dh: string; auth: string } };

const KEY = /^[A-Za-z0-9_-]{8,200}={0,2}$/;

/** A browser's subscription as `PushSubscription.toJSON()` gives it, or null if it is not one. */
export function parseSubscription(input: unknown): CleanSubscription | null {
  if (!input || typeof input !== 'object') return null;
  const { endpoint, keys } = input as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  if (typeof endpoint !== 'string' || endpoint.length > 1000) return null;
  let url: URL;
  try { url = new URL(endpoint); } catch { return null; }
  if (url.protocol !== 'https:') return null;
  const p256dh = keys?.p256dh, auth = keys?.auth;
  if (typeof p256dh !== 'string' || typeof auth !== 'string' || !KEY.test(p256dh) || !KEY.test(auth)) return null;
  return { endpoint, keys: { p256dh, auth } };
}

/** Where a tap on the notification goes: a path on this site only, never another site. */
export function safePushPath(path: string): string {
  return /^\/(?!\/)[\w\-./?=&%]*$/.test(path) ? path : '/';
}

/** The push service says this browser is gone for good: stop sending to it. */
export const pushGone = (statusCode: unknown) => statusCode === 404 || statusCode === 410;

/** The `MM-DD` birthdays that fall today; 29 February is wished on 28 February in a non-leap year. */
export function birthdaysOn(day: string): string[] {
  const md = day.slice(5);
  const year = Number(day.slice(0, 4));
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  return md === '02-28' && !leap ? ['02-28', '02-29'] : [md];
}

/**
 * Roadmap #9, first rung of the dues ladder: the free push goes the morning after the fee due day (the
 * same day clamp the SMS {due_date} uses), so it always lands before a paid SMS set for a later day.
 */
export function duePushDay(dueDay: unknown): number {
  const day = Number(dueDay);
  return Math.min(Number.isInteger(day) && day >= 1 ? day : 10, 28) + 1;
}
