/**
 * UX-F · Single source of truth for "is this a private workspace route?".
 *
 * `next/navigation`'s `usePathname()` returns `/bn/admin` while `@/i18n/navigation`'s returns `/admin`.
 * Accepting both shapes in one helper keeps the motion wrapper, public loading indicator and header
 * navigation from ever disagreeing about whether marketing motion and quick-chat bars are allowed.
 *
 * Pure and directive-free: importable from client components and unit tests alike.
 */
export const PRIVATE_ROUTE_ROOTS = [
  "admin-preview",
  "admin",
  "achievement-preview",
  "dashboard",
  "teacher",
  "parent",
  "portal-preview",
  "portal",
  "account",
  "study-preview",
] as const;

const PRIVATE_PATTERN = new RegExp(
  `^/(?:(?:bn|en)/)?(?:${PRIVATE_ROUTE_ROOTS.join("|")})(?:/|$)`,
);

export function isPrivateRoute(pathname: string | null | undefined): boolean {
  const raw = String(pathname || "").split(/[?#]/, 1)[0].trim();
  if (!raw) return false;
  return PRIVATE_PATTERN.test(raw.startsWith("/") ? raw : `/${raw}`);
}
