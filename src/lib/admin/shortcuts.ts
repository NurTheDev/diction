/**
 * #38 · Front-desk keyboard shortcuts: press "g" then a letter to jump. Each target names its sidebar
 * key, so a role only gets the jumps its sidebar already shows (same `permitted()` answer).
 */
export const GO_SHORTCUTS = [
  { letter: "o", href: "/admin", nav: "overview" },
  { letter: "c", href: "/admin/students/collect", nav: "centerDailyCash" },
  { letter: "s", href: "/admin/students", nav: "centerStudents" },
  { letter: "v", href: "/admin/leads", nav: "leads" },
  { letter: "a", href: "/admin/admissions", nav: "admissions" },
  { letter: "d", href: "/admin/students/dues", nav: "centerDues" },
  { letter: "r", href: "/admin/reports/daily", nav: "reportsDaily" },
  { letter: "t", href: "/admin/tasks", nav: "workTasks" },
] as const;

/** Where "g" + `letter` goes for this role, or null when the letter is unknown or the screen is not theirs. */
export function goTarget(letter: string, allowed: (nav: string) => boolean): string | null {
  const hit = GO_SHORTCUTS.find((s) => s.letter === letter.toLowerCase());
  return hit && allowed(hit.nav) ? hit.href : null;
}
