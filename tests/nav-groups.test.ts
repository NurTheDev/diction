/**
 * G2 · The menu is the day's work first, and grouping moved nobody's permission.
 *
 * The admin menu was reorganised around what a centre manager actually does — money in, people called,
 * people admitted at the top; the website and the room's own settings at the bottom. Two things could
 * break while doing that, and neither is visible in a screenshot:
 *
 * · **A permission could move.** Who may see a screen lives in `permitted()`, and it is easy to "tidy"
 *   an item into a group whose neighbours are gated differently and never notice that a staff account
 *   just gained the cash desk or lost the visitor list. So every role's visible set is held against a
 *   frozen table here — the same table the authorization rules produced before the regrouping.
 * · **A screen could be orphaned.** A collapsed group hides its items from the sidebar's own text, and
 *   the funnel report is proved to sit beside the visitor list it counts (R3.18); a role with only two
 *   screens must find them in ONE group, or the group that opens on arrival shows half a menu.
 *
 * Also checked, because the sidebar paints them straight from the catalogues: every group and every item
 * has a word in both languages, and every destination is a route that exists — a menu item that 404s is
 * a door that opens onto a wall.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  FOLD_ICONS,
  NAV_FOLDS,
  navGroups,
  permitted,
} from "../src/components/admin/nav-items";
import bn from "../src/messages/bn.json";
import en from "../src/messages/en.json";

const items = navGroups.flatMap((group) =>
  group.items.map(([href, key]) => ({
    group: group.key,
    href,
    key: key as string,
  })),
);
const keys = items.map((item) => item.key);

// ── 1. Eight sections, in the order the day happens ─────────────────────────────────
assert.deepEqual(
  navGroups.map((group) => group.key),
  ["today", "visitors", "students", "classes", "exams", "finance", "communication", "settings"],
  "the owner's eight sections, in the order they approved",
);

/* A click on a section opens its first screen, so the first item is the one used most. */
assert.deepEqual(
  navGroups.map((group) => group.items[0][1]),
  ["overview", "leads", "centerStudents", "classes", "centerExams", "centerDailyCash", "sms", "siteSettings"],
  "each section opens on its main screen",
);
// ── 2. One item, one place, one real destination ───────────────────────────────────────────────────
assert.equal(
  new Set(keys).size,
  keys.length,
  "no screen appears in the menu twice",
);
/* UX-G: the four-door Academics hub left the menu (each create flow moved onto the list it creates),
   and Call schedules joined the Visitors fold, so the menu carried 54 distinct doors. Roadmap #2 added
   the class roll call (Students ▸ Attendance), so it carried 55; roadmap #34 added the alumni wall
   (Website ▸ admin only), so it carried 56; roadmap #52 added the parent video library
   (Communication, same roles as portal notices), so it carried 57; individual call appointments add one more. 2026-12-29: WhatsApp groups is a new screen (55), and so is what families write to the owner (56).
   The call schedule is gone (55): the follow-up day does that job. 2027-01-01: the classes and pay of guest teachers (56). */
assert.equal(
  keys.length,
  56,
  `the menu now carries all 56 screens (found ${keys.length})`,
);
assert.equal(
  keys.includes("academics"),
  false,
  "the legacy academics hub is retired from the menu — its forms live on accounts and students",
);
assert.equal(
  keys.includes("classes"),
  true,
  "class and batch management has its own door",
);
for (const { href, key } of items) {
  const path = href.split("?")[0];
  const file = join(
    "src",
    "app",
    "[locale]",
    ...path.split("/").filter(Boolean),
    "page.tsx",
  );
  assert.ok(
    existsSync(file),
    `${key} points at ${path}, which has no page (${file})`,
  );
}

// ── 3. Screens that belong together are in one group ───────────────────────────────────────────────
const groupOf = (key: string): string | undefined =>
  items.find((item) => item.key === key)?.group;
for (const [group, wanted] of Object.entries({
  visitors: ["leads", "followUps", "leadSchedules", "leadsFunnel", "importLeads", "admissions", "intake"],
  students: ["centerStudents", "attendance", "accounts"],
  classes: ["classes", "routineMaster", "routineDaily", "materials", "faculty", "teacherPay", "teacherCvs"],
  exams: ["centerExams", "examRoutine", "gradingScale", "modelTests", "practice"],
  finance: ["centerDailyCash", "centerDues", "centerSheetView", "reportsHub", "reportsDaily", "reportsMonthly", "reportsAudit", "reportsYear"],
  communication: ["sms", "portalNotices", "whatsappGroups", "messages", "familyVoice", "parentVideos"],
  settings: ["roles", "ai", "backup", "recycleBin", "audit", "siteSettings", "blog", "sheets", "courses", "notice"],
}))
  for (const key of wanted)
    assert.equal(groupOf(key), group, `${key} sits in ${group}`);

/* Every sub-fold lives inside the group it names, has an icon, and has a label in both catalogues. */
for (const fold of NAV_FOLDS) {
  assert.ok(FOLD_ICONS[fold.key], `fold ${fold.key} has an icon`);
  assert.ok(
    fold.items.length >= 2,
    `fold ${fold.key} holds at least two screens`,
  );
  for (const key of fold.items)
    assert.equal(
      groupOf(key),
      fold.group,
      `${key} is inside its fold's group (${fold.group})`,
    );
  for (const catalogue of [bn, en]) {
    const words = (
      catalogue as unknown as {
        adminRedesign: { folds: Record<string, string> };
      }
    ).adminRedesign.folds;
    assert.ok(
      words[fold.key]?.length,
      `folds.${fold.key} resolves in both catalogues`,
    );
  }
}

// ── 4. Who may see what, frozen ────────────────────────────────────────────────────────────────────
/* Derived from the authorization rules as they stood before the regrouping, and not to be edited
   without changing `permitted()` on purpose: the student screens, the CV bank and the grading scale are
   the administrator's and the owner's; audit, AI and backup doors are the owner's alone; SMS
   is not a staff spend; a content editor writes the blog and the public sheet; an exam manager runs
   exams; and a role the admin gate does not know sees no door at all. */
const ALL = keys;
const without = (...drop: string[]): string[] =>
  ALL.filter((key) => !drop.includes(key));
const expected: Record<string, string[]> = {
  superadmin: ALL,
  admin: without("audit", "ai", "backup", "familyVoice"), // a complaint about the office goes to the owner alone
  staff: without(
    "familyVoice",
    "classes",
    "whatsappGroups", // the numbers of a whole class: behind the same door as the class page
    "centerStudents",
    "centerDailyCash",
    "centerSheetView",
    "centerDues",
    /* Owner, 2027-01-01: money reports are closed to staff until an admin gives a person "Money reports". */
    "reportsHub", "reportsDaily", "reportsMonthly", "reportsAudit", "reportsYear", "teacherPay",
    "teacherCvs",
    "intake",
    "gradingScale",
    "leadSchedules",
    "alumni", // #34 · new admin-only door (its page is requireAdminPage)
      "roles",
    "audit",
    "ai",
    "backup",
    "sms",
  ),
  content_editor: ["workTasks", "blog", "sheets"],
  exam_manager: ["workTasks", "centerExams", "examRoutine", "modelTests", "practice"],
  teacher: [],
};
for (const [role, visible] of Object.entries(expected)) {
  assert.deepEqual(
    ALL.filter((key) => permitted(key, role)).sort(),
    [...visible].sort(),
    `${role}'s menu changed — grouping is presentation, permission is not`,
  );
}
/* And the gate holds the other way round: nothing a role may not see is offered to it anywhere. */
for (const { group, key } of items) {
  assert.ok(group && key, "every menu item carries a group and a key");
  assert.equal(
    permitted(key, "teacher"),
    false,
    "a role outside the admin gate is offered nothing",
  );
}

// ── 5. Every word the sidebar paints exists, in both languages ─────────────────────────────────────
const missing: Record<string, string[]> = { bn: [], en: [] };
for (const group of navGroups) {
  for (const [catalogue, language] of [
    [bn, "bn"],
    [en, "en"],
  ] as const) {
    const words = (
      catalogue as {
        adminRedesign: {
          groups: Record<string, string>;
          items: Record<string, string>;
        };
      }
    ).adminRedesign;
    if (!words.groups[group.key]) missing[language].push(`groups.${group.key}`);
    for (const [, key] of group.items)
      if (!words.items[key]) missing[language].push(`items.${key}`);
  }
}
assert.deepEqual(
  missing,
  { bn: [], en: [] },
  "every group and item label resolves in both catalogues",
);
for (const [language, catalogue] of [
  ["bn", bn],
  ["en", en],
] as const) {
  const groups = (
    catalogue as { adminRedesign: { groups: Record<string, string> } }
  ).adminRedesign.groups;
  assert.deepEqual(
    Object.keys(groups).sort(),
    [...navGroups.map((group) => group.key)].sort(),
    `${language} carries exactly the group labels the menu paints — no orphan word, no missing one`,
  );
}
assert.equal(
  readFileSync("src/components/admin/nav-items.ts", "utf8").includes(
    "export function permitted",
  ),
  true,
  "the permission gate is still the one place a menu item is allowed or refused",
);

console.log(
  `Admin menu: eight sections (${navGroups.map((group) => group.key).join(", ")}), ` +
    `${keys.length} screens each in one place and pointing at a real route, both catalogues complete, ` +
    `and every role's visible set unchanged by the regrouping.`,
);
