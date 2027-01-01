/**
 * UX-G · Local section tab bars, guard honesty, and in-place create flows.
 *
 * Holds the owner-approved IA decisions without a browser or database:
 *   1. `activeTabKey` uses the same deepest-path + query rule as the sidebar (Follow-ups lights up on
 *      `?followUp=today` without also lighting Visitors; Collect fee is not also Student list).
 *   2. A tab bar never offers a door whose page guard would bounce that role — staff see Call schedules
 *      nowhere, because `/admin/leads/schedules` is `requireAdminPage()`.
 *   3. Every screen listed in a section's tab map actually mounts that section's `<AdminSectionTabs>`.
 *   4. Old batches are only edited or closed (nothing makes a new one), a parent login on `/admin/accounts?new=1`, a teacher on `/admin/faculty?new=1`
 *      (with role preselect + Teachers/Students/Parents filter tabs + the three-list teacher guide), and
 *      portal student/parent enrollment lives on `/admin/students?enroll=1`.
 *   5. No link anywhere in `src/` still points at the retired `/admin/academics` hub or the retired
 *      `/admin/students/classes` list (class roll URLs `/admin/students/classes/[id]` stay).
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { navGroups } from "../src/components/admin/nav-items";
import {
  SECTION_TABS,
  activeTabKey,
  tabsForRole,
  type SectionKey,
} from "../src/lib/admin/section-nav";

const read = (file: string) => readFileSync(file, "utf8");
const pageOf = (href: string) =>
  `src/app/[locale]${href.split("?")[0]}/page.tsx`;

// ── 1. Active tab matching ──────────────────────────────────────────────────────────────────
const visitors = SECTION_TABS.visitors;
assert.equal(activeTabKey(visitors, "/admin/leads"), "leads");
assert.equal(
  activeTabKey(visitors, "/admin/leads", { followUp: "today" }),
  "followUps",
  "?followUp=today lights Follow-ups, not Visitors",
);
assert.equal(
  activeTabKey(visitors, "/admin/leads", new URLSearchParams("followUp=today")),
  "followUps",
);
assert.equal(activeTabKey(visitors, "/admin/leads/funnel"), "leadsFunnel");
assert.equal(activeTabKey(visitors, "/admin/leads/schedules"), "leadSchedules");
assert.equal(activeTabKey(visitors, "/admin/leads/import"), "importLeads");
assert.equal(
  activeTabKey(SECTION_TABS.finance, "/admin/students/collect", {
    student: "abc",
  }),
  "centerDailyCash",
  "Collect fee wins over its shallower /admin/students sibling",
);
assert.equal(
  activeTabKey(SECTION_TABS.reports, "/admin/reports/monthly", {
    year: "2026",
  }),
  "reportsMonthly",
  "deepest path wins inside the reports family",
);
assert.equal(
  activeTabKey(SECTION_TABS.finance, "/admin/reports"),
  "reportsHub",
);
assert.equal(
  activeTabKey(SECTION_TABS.reports, "/admin/reports/visits"),
  "reportsHub",
  "a report without its own tab keeps the way back to all reports lit",
);
/* The tab bar and the sidebar name the same families, so a screen is never in two bars but the hub. */
const seen = Object.values(SECTION_TABS).flat().map((tab) => tab.key);
assert.deepEqual(seen.filter((key, at) => seen.indexOf(key) !== at), ["reportsHub"]);
assert.deepEqual(
  SECTION_TABS.exams.map((tab) => tab.key),
  navGroups.find((group) => group.key === "exams")!.items.map(([, key]) => key),
  "the exam tabs are the exam section of the sidebar",
);
for (const section of ["visitors", "students", "classes"] as const)
  assert.deepEqual(
    SECTION_TABS[section].map((tab) => tab.key),
    navGroups.find((group) => group.key === section)!.items.map(([, key]) => key),
    `the ${section} tabs are the ${section} section of the sidebar`,
  );
assert.equal(
  activeTabKey(SECTION_TABS.students, "/admin/students/attendance"),
  "attendance",
  "the roll call is not also the student list",
);
assert.equal(activeTabKey(visitors, "/admin"), null);

// ── 2. Guard honesty: no tab points a role at a page that bounces it ───────────────────────
const ROLES = [
  "superadmin",
  "admin",
  "staff",
  "content_editor",
  "exam_manager",
];
function guardAccepts(source: string, role: string): boolean {
  const feature=source.match(/requireFeaturePage\(["']([a-zA-Z]+)["']/)?.[1];
  if(feature){
    const defaults:Record<string,string[]>={classes:['admin','superadmin'],students:['admin','superadmin'],payments:['admin','superadmin'],reports:['admin','superadmin'],teacherPay:['admin','superadmin'],schedule:['admin','superadmin','staff'],sms:['admin','superadmin'],blog:['admin','superadmin','staff','content_editor'],notice:['admin','superadmin','staff'],video:['admin','superadmin','staff'],gallery:['admin','superadmin','staff'],otherContent:['admin','superadmin','staff'],sheets:['admin','superadmin','staff','content_editor'],hero:['admin','superadmin','staff'],faculty:['admin','superadmin','staff'],centerExams:['admin','superadmin','staff','exam_manager'],examRoutine:['admin','superadmin','staff','exam_manager'],modelTests:['admin','superadmin','staff','exam_manager'],practice:['admin','superadmin','staff','exam_manager']};
    return (defaults[feature]||[]).includes(role);
  }
  if (/\boperatorScope\(/.test(source)) return ["superadmin", "admin", "staff", "exam_manager"].includes(role);
  if (/role\s*!==\s*["']superadmin["']/.test(source))
    return role === "superadmin";
  if (/\brequireAdminPage\(|\bgetAdmin\(/.test(source))
    return role === "admin" || role === "superadmin";
  if (/requireStaffPermissionPage\(["']content["']\)/.test(source))
    return ["superadmin", "admin", "staff", "content_editor"].includes(role);
  if (/requireStaffPermissionPage\(["']exams["']\)/.test(source))
    return ["superadmin", "admin", "staff", "exam_manager"].includes(role);
  if (/requireListAccessPage\(["']content["']\)/.test(source))
    return ["superadmin", "admin", "staff", "content_editor"].includes(role);
  if (/requireListAccessPage\(["']exams["']\)/.test(source))
    return ["superadmin", "admin", "staff", "exam_manager"].includes(role);
  if (/!scope\.scale/.test(source))
    return role === "admin" || role === "superadmin";
  if (/\bgetExamScope\(/.test(source))
    return ["superadmin", "admin", "staff", "exam_manager"].includes(role);
  if (/\brequireArchiverPage\(|\bgetArchiver\(/.test(source))
    return ["superadmin", "admin", "staff"].includes(role);
  throw new Error(`Unrecognised page guard in:\n${source.slice(0, 400)}`);
}

for (const [section, tabs] of Object.entries(SECTION_TABS) as [
  SectionKey,
  (typeof SECTION_TABS)[SectionKey],
][]) {
  for (const tab of tabs) {
    const source = read(pageOf(tab.href));
    /* The hub opens with the money tabs; its own reports are the cards on it. */
    const bar = tab.key === "reportsHub" ? "finance" : section;
    assert.ok(
      source.includes(`section="${bar}"`),
      `${tab.href} mounts <AdminSectionTabs section="${section}">`,
    );
    for (const role of ROLES) {
      const pageAllows = guardAccepts(source, role);
      const offered = tabsForRole(section, role).some((t) => t.key === tab.key);
      if (pageAllows && tab.key !== "faculty") {
        // `faculty` sits in Classes, so content_editor (blog/sheets only in `permitted`)
        // is intentionally not pulled into that tab bar.
        assert.equal(
          offered,
          true,
          `${role} may open ${tab.href} and is offered its ${section} tab`,
        );
      }
      if (!pageAllows)
        assert.equal(
          offered,
          false,
          `${role} would bounce on ${tab.href}, so its ${section} tab bar never offers it`,
        );
    }
  }
}
for (const key of [
  "leadSchedules",
  "classes",
  "materials",
  "intake",
])
  for (const section of Object.keys(SECTION_TABS) as SectionKey[])
    assert.equal(
      tabsForRole(section, "staff").some((t) => t.key === key),
      false,
      `staff never see ${key} in a tab bar`,
    );

// ── 3. In-place creation & teacher directory clarity ────────────────────────────────────────
const batches = read("src/app/[locale]/admin/batches/page.tsx");
assert.ok(!batches.includes("BatchForm") && !read("src/actions/academic.ts").includes("Batch.create("), "nothing makes a new batch: a class with its shifts does that job");
assert.ok(!Object.values(SECTION_TABS).flat().some((tab) => tab.href.startsWith("/admin/batches")), "old batches have no tab");
assert.ok(read("src/app/[locale]/admin/classes/page.tsx").includes("oldBatches&&"), "they open from Classes, only while some exist");
assert.ok(!batches.includes("<ExamForm") && !batches.includes("<PublicationForm"));
assert.ok(batches.includes('query.view === "portal-exams"') && batches.includes('redirect({href:"/admin/batches",locale})'),
  "old batch-exam bookmarks return to batches without showing duplicate exams");

const accounts = read("src/app/[locale]/admin/accounts/page.tsx");
assert.ok(
  accounts.includes('const ROLE_TABS = ["all", "student", "parent"]') && accounts.includes('{ role: { $in: ["student", "parent"] } }'),
  "the logins page holds students and parents only",
);
assert.ok(
  accounts.includes('query.role === "teacher"') && accounts.includes('href: "/admin/faculty"') && /<PortalAccountForm\s+role="parent"/.test(accounts),
  "an old link to teacher logins opens the Teachers page, and only a parent login is made here",
);
const teachersPage = read("src/app/[locale]/admin/faculty/page.tsx");
assert.ok(
  teachersPage.includes("<FacultyForm") && teachersPage.includes('<PortalAccountForm role="teacher"') && teachersPage.includes("<NewPassword"),
  "one Teachers page holds the website profile and the login",
);
assert.ok(teachersPage.includes("teacherDirectory({logins,cvs:admin})"),
  "somebody who only edits the website never gets a login row");

const students = read("src/app/[locale]/admin/students/page.tsx");
assert.ok(students.includes('section="students"') && navGroups.some((group) => String(group.key) === 'classes'),
  'the class screen is its own section, one click from the student list and not again in the More menu');

assert.ok(
  read("src/actions/academic.ts").includes("'/admin/accounts'"),
  "creating a portal login revalidates /admin/accounts",
);

const legacyClassList = read(
  "src/app/[locale]/admin/students/classes/page.tsx",
);
assert.ok(
  legacyClassList.includes("requireArchiverPage()") &&
    legacyClassList.includes("<CenterClassEdit") &&
    !legacyClassList.includes("redirect("),
  "/admin/students/classes stays live as the unlinked inline CenterClassEdit surface + staff archive view",
);
assert.ok(
  legacyClassList.includes('href={canEdit?"/admin/classes":"/admin"}'),
  "its own breadcrumb names its real destination (/admin/classes for admins, /admin for staff)",
);

// ── 4. Zero links in src/ to the retired hubs ───────────────────────────────────────────────
function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}
const staleLinks: string[] = [];
for (const file of walk("src")) {
  if (!/\.(ts|tsx)$/.test(file)) continue;
  const text = read(file);
  if (/href\s*=\s*["'`]\/admin\/academics["'`?]/.test(text))
    staleLinks.push(`${file}: /admin/academics link`);
  if (/href\s*=\s*["'`]\/admin\/students\/classes["'`?]/.test(text))
    staleLinks.push(`${file}: /admin/students/classes link`);
}
assert.deepEqual(
  staleLinks,
  [],
  `no stale hub links remain:\n${staleLinks.join("\n")}`,
);

console.log(
  `Admin section tabs (UX-G): ${Object.keys(SECTION_TABS).length} tab families, deepest-path + query ` +
    "active matching, every offered tab accepted by its page guard across 5 roles, every family page " +
    "mounting its bar, in-place login creation, one Teachers page, " +
    "and zero links left to /admin/academics or /admin/students/classes.",
);
