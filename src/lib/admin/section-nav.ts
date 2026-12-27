/**
 * UX-G · Local section tab bars.
 *
 * Every screen in a job family shows the same tab strip across the top, filtered by the same
 * `permitted()` table the sidebar uses, with the same active-route rule (deepest path + query match).
 * Pure data + pure matcher: importable from server components and unit tests without directives.
 */
import { permitted,featureForNav } from "@/components/admin/nav-items";

export type SectionKey =
  "visitors" | "intake" | "academics" | "exams" | "finance" | "reports" | "people" | "learning";

const ADMINS = ["superadmin", "admin"] as const;
const ARCHIVERS = ["superadmin", "admin", "staff"] as const;

export interface SectionTab {
  href: string;
  key: string;
  /** Live page guard of the destination, so a tab never offers a door that bounces this role. */
  roles?: readonly string[];
}

export const SECTION_TABS: Record<SectionKey, readonly SectionTab[]> = {
  visitors: [
    { href: "/admin/leads", key: "leads" },
    { href: "/admin/leads?followUp=today", key: "followUps" },
    { href: "/admin/leads/calls", key: "leadCalls", roles: ARCHIVERS },
    { href: "/admin/leads/schedules", key: "leadSchedules", roles: ADMINS },
    { href: "/admin/leads/funnel", key: "leadsFunnel" },
    { href: "/admin/leads/import", key: "importLeads" },
  ],
  intake: [
    { href: "/admin/admissions", key: "admissions" },
    { href: "/admin/intake-setup", key: "intake", roles: ADMINS },
  ],
  academics: [
    { href: "/admin/classes", key: "classes", roles: ADMINS },
    { href: "/admin/students", key: "centerStudents", roles: ADMINS },
    { href: "/admin/students/attendance", key: "attendance", roles: ARCHIVERS },
    { href: "/admin/batches", key: "batches" },
    { href: "/admin/routine/master", key: "routineMaster" },
    { href: "/admin/routine/daily", key: "routineDaily" },
  ],
  exams: [
    {
      href: "/admin/center-exams",
      key: "centerExams",
      roles: [...ARCHIVERS, "exam_manager"],
    },
    { href: "/admin/students/exam-routine", key: "examRoutine", roles: [...ARCHIVERS, "exam_manager"] },
    { href: "/admin/grading-scale", key: "gradingScale", roles: ADMINS },
    {
      href: "/admin/model-tests",
      key: "modelTests",
      roles: [...ARCHIVERS, "exam_manager"],
    },
    {
      href: "/admin/practice-tests",
      key: "practice",
      roles: ["superadmin", "admin", "staff", "exam_manager"],
    },
  ],
  finance: [
    { href: "/admin/students/collect", key: "centerDailyCash", roles: ADMINS },
    { href: "/admin/students/dues", key: "centerDues", roles: ADMINS },
    {
      href: "/admin/students/fees-grid",
      key: "centerSheetView",
      roles: ADMINS,
    },
    { href: "/admin/reports", key: "reportsHub" },
  ],
  /* The hub is in both: it is a money door, and the way back from a single report. */
  reports: [
    { href: "/admin/reports", key: "reportsHub" },
    { href: "/admin/reports/daily", key: "reportsDaily" },
    { href: "/admin/reports/monthly", key: "reportsMonthly" },
    { href: "/admin/reports/receipt-audit", key: "reportsAudit" },
    { href: "/admin/reports/year", key: "reportsYear" },
    { href: "/admin/reports/profit", key: "reportsProfit", roles: ADMINS },
    { href: "/admin/reports/month-end", key: "reportsMonthEnd", roles: ADMINS },
  ],
  people: [
    { href: "/admin/accounts", key: "accounts" },
    {
      href: "/admin/faculty",
      key: "faculty",
      roles: [...ARCHIVERS, "content_editor"],
    },
    { href: "/admin/teacher-cvs", key: "teacherCvs", roles: ADMINS },
    { href: "/admin/permissions", key: "roles", roles: ADMINS },
  ],
  learning: [
    { href: "/admin/courses", key: "courses" },
    { href: "/admin/materials", key: "materials", roles: ADMINS },
    {
      href: "/admin/public-sheets",
      key: "sheets",
      roles: ["superadmin", "admin", "staff", "content_editor"],
    },
  ],
};

export function tabsForRole(section: SectionKey, role: string, overrides?:import('@/lib/admin/individual-permissions').PermissionOverrides): SectionTab[] {
  return SECTION_TABS[section].filter(
    (tab) =>
      permitted(tab.key, role, overrides) && (!tab.roles || tab.roles.includes(role) || !!(featureForNav[tab.key] && overrides?.[featureForNav[tab.key]] && overrides[featureForNav[tab.key]]!=='inherit')),
  );
}

/** Exact same rule as `sidebar.tsx`: deepest path wins; a query tab beats its bare-path sibling. */
export function activeTabKey(
  tabs: readonly SectionTab[],
  pathname: string,
  search:
    | URLSearchParams
    | Record<string, string | string[] | undefined> = new URLSearchParams(),
): string | null {
  const getParam = (name: string): string | null => {
    if (search instanceof URLSearchParams) return search.get(name);
    const v = search[name];
    return Array.isArray(v) ? (v[0] ?? null) : (v ?? null);
  };
  const matchesQuery = (query: string): boolean =>
    query.split("&").every((pair) => {
      const [k, v] = pair.split("=");
      const current = getParam(k);
      return k === "kind" ? (current || "blog") === v : current === v;
    });
  const under = (path: string) =>
    pathname === path || (path !== "/admin" && pathname.startsWith(`${path}/`));
  const deepest = tabs
    .map((t) => t.href.split("?")[0])
    .filter(under)
    .sort((a, b) => b.length - a.length)[0];
  if (!deepest) return null;

  const isActive = (tab: SectionTab): boolean => {
    const [path, q] = tab.href.split("?");
    if (q) return pathname === path && matchesQuery(q);
    return (
      under(path) &&
      path === deepest &&
      !tabs.some(
        (other) => other.href.startsWith(`${path}?`) && isActive(other),
      )
    );
  };
  return tabs.find(isActive)?.key ?? null;
}
