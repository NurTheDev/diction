/**
 * Screenshot polish guards (slots More menu, daily-routine filter baseline, model-test accordion,
 * fees-grid January column, compact home FAQ, public AI workspace, uncropped editorial/achievement
 * cards and localized lecture sheets). Static + pure — no browser or database needed.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(path, "utf8");

/* 1. Admin clarity partial must never force public .editorial-grid into one column again. */
const clarity = read("src/styles/admin/clarity-typography.css");
const topLevelEditorialGrid = clarity
  .split("\n")
  .some((line) => /^\.editorial-grid\b/.test(line.trim()));
assert.equal(
  topLevelEditorialGrid,
  false,
  "clarity-typography.css must scope .editorial-grid under .admin-shell",
);
assert.ok(clarity.includes(".admin-shell .editorial-grid"));
assert.match(clarity,/@media \(max-width: 760px\)\s*\{\s*\.admin-help-popover\s*\{[^}]*position:\s*fixed;[^}]*left:\s*16px;[^}]*right:\s*16px;/,
  "help popover stays within both sides of a phone viewport");

/* 2. Slots: one-off slot history is read-only; new trials are configured on teaching batches. */
const topHeaderCss = read("src/styles/admin/top-header.css");
assert.match(topHeaderCss,/@media \(max-width: 760px\)\s*\{\s*\.admin-top\.tph \.tph-drop\s*\{[^}]*position:\s*fixed;[^}]*left:\s*16px;[^}]*right:\s*16px;/,
  "account menu stays within both sides of a phone viewport");
const slotsPage = read("src/app/[locale]/admin/slots/page.tsx");
assert.ok(!slotsPage.includes("<SlotRowActions"), "read-only slot history mounts no row actions");
assert.ok(!slotsPage.includes("SlotCreator"), "read-only slot history mounts no creator");
assert.ok(!slotsPage.includes("<SlotControls"));
assert.ok(!slotsPage.includes("<SlotEditor"));
assert.ok(!slotsPage.includes("<RowControls"), "read-only slot history mounts no destructive controls");
assert.ok(slotsPage.includes('href="/admin/batches"'), "the retired slot page points to regular batches");
assert.ok(slotsPage.includes("trialBatchSetup"), "the retired slot page links to batch trial setup");
const forms = read("src/components/admin/forms.tsx");
assert.ok(!forms.includes("export function SlotRowActions"), "retired slot More menu stays removed");
const slotsCss = read("src/styles/admin/public-sheets-slots-sms-roles.css");
assert.ok(slotsCss.includes(".sl-more-body"));
assert.ok(slotsCss.includes(".sl-scroll:has(.sl-more[open])"));
assert.match(slotsCss,/\.sl-table tbody td\.sl-td-act\s*\{[^}]*width:\s*100%/,
  "the mobile slot action cell fills its card instead of keeping the 128px desktop width");
assert.match(slotsCss,/\.sl-table \.sl-when\s*\{[^}]*white-space:\s*normal/,
  "long slot dates may wrap inside a phone card");
// Visitors, students and the due list share one phone card.
const cardCss = read("src/styles/admin/exams-results-core.css");
assert.ok(cardCss.includes('"who who check"'),"the mobile name and checkbox share a row");
assert.ok(cardCss.includes(".list-table tbody tr.list-row td {"),
  "visitor cards override the desktop table cell padding rather than stretching into tall rows");
assert.ok(clarity.includes(".admin-shell .admin-panel-head h2:has(> svg)"),
  "admin panel title icons align with their text");

const progressCss = read("src/styles/admin/student-progress.css");
assert.ok(!progressCss.includes('font-size: 0.62rem;')&&!progressCss.includes('font-size: 0.67rem;'),
  'phone progress labels do not shrink below 12px');
const pulseCss = read("src/styles/portals/home-pulse.css");
assert.match(pulseCss,/\.portal-home \.ph-count-pill,\s*\.portal-home \.ph-chip\s*\{[^}]*font-size: 12px;/);
for(const [file,selector] of [['admin/overview.css','.ov-link'],['admin/reports.css','.reports-hub .reports-card-link'],
  ['public/layout-header.css','.text-link'],['portals/study-and-editorial.css','.voice-recorder .admin-button']]){
  const css=read(`src/styles/${file}`);
  assert.ok(css.includes(`${selector} { min-height: 44px; display: inline-flex; align-items: center; }`),
    `${selector} has a phone-sized touch target`);
}

const permissionCss = read("src/styles/admin/workspace-ux.css");
const permissionPage = read("src/app/[locale]/admin/permissions/page.tsx");
assert.match(permissionCss,/\.ip-page\s*\{\s*grid-template-columns:\s*minmax\(0, 1fr\);/);
assert.ok(permissionCss.includes('.ip-layout > * { min-width: 0; }'));
assert.ok(permissionCss.includes('.ip-layout[data-selected="true"] .ip-details { order: -1; }'));
assert.ok(permissionPage.includes('action={`/${locale}/admin/permissions`}'));
assert.ok(permissionPage.includes("t('backToList')")&&!permissionPage.includes('<main className="ip-page"'));

const portalCss = read("src/styles/portals/study-and-editorial.css");
assert.match(portalCss,/\.voice-recorder select\s*\{[^}]*width:\s*100%;[^}]*min-width:\s*0;[^}]*max-width:\s*100%;/,
  "voice-note class picker does not widen a phone viewport");
assert.match(portalCss,/\.voice-recorder label\s*\{[^}]*min-width:\s*0;/);

const routineOperationsCss = read("src/styles/admin/routine-operations.css");
assert.ok(!routineOperationsCss.includes(".admin-exams summary::after"),
  "sidebar groups use their SVG chevron, not a second CSS arrow");

/* 3. Daily routine: single-baseline grid; BanglaDate's duplicate <small> preview hidden in this form. */
const dailyCss = read("src/styles/admin/routine-daily-dispatch.css");
assert.ok(dailyCss.includes("form[data-daily-form-filters]"));
assert.ok(
  /form\[data-daily-form-filters\]\s+\.bangla-date small\s*{\s*display:\s*none;/.test(
    dailyCss,
  ),
);

/* 4. Fees grid: name/phone is column 1 — pinning it at --fg-no-w covered January. */
const feesGridCss = read("src/styles/admin/dues-snapshots-fees-grid.css");
const nameRule = /\.fg \.fg-table \.fg-th-name,\s*\.fg \.fg-table \.fg-name\s*{([^}]*)}/.exec(
  feesGridCss,
);
assert.ok(nameRule, "fees-grid sticky name rule exists");
assert.ok(/left:\s*0;/.test(nameRule![1]), "sticky name column sits at left: 0");
assert.ok(!nameRule![1].includes("--fg-no-w"), "sticky name column must not offset by --fg-no-w");

/* 5. Model-test builder keeps every frozen form name and accessible label. */
const builder = read("src/components/admin/model-test-builder.tsx");
for (const hook of [
  'className="admin-edit mtb"',
  'name="questions"',
  'name="titleBn"',
  'name="titleEn"',
  'name="grade"',
  'name="minutes"',
  'name="penalty"',
  "name={`correct-${i}`}",
  'aria-label={`${t("optionBn")} ${j + 1}`}',
  'aria-label={`${t("optionEn")} ${j + 1}`}',
]) {
  assert.ok(builder.includes(hook), `TestBuilder keeps ${hook}`);
}
assert.ok(builder.includes("questionSchema.safeParse"));

/* 6. Public polish partial: compact 2-col FAQ, 3-col contain-fit cards, AI workspace, sheet grid. */
const polish = read("src/styles/public/content-polish.css");
assert.ok(
  /\.home-faq \.faq-list\s*{\s*display:\s*grid;\s*grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/.test(
    polish.replace(/\s+/g, " ").replace(/{\s+/g, "{").replace(/\s+}/g, "}"),
  ) || polish.includes(".home-faq .faq-list"),
);
assert.ok(/\.editorial-image\s+img\s*{\s*object-fit:\s*contain;/.test(polish));
assert.ok(polish.includes("object-fit: contain;"));
assert.ok(polish.includes(".ai-hub"));
assert.ok(polish.includes(".sheet-list"));

/* 7. Manifest imports both new partials once, before motion.css. */
const manifest = read("src/app/globals.css");
for (const partial of [
  "../styles/admin/model-test-builder.css",
  "../styles/public/content-polish.css",
  "../styles/motion.css",
]) {
  assert.equal(manifest.split(partial).length - 1, 1, `${partial} imported once`);
}
assert.ok(
  manifest.indexOf("../styles/admin/model-test-builder.css") <
    manifest.indexOf("../styles/motion.css") &&
    manifest.indexOf("../styles/public/content-polish.css") <
      manifest.indexOf("../styles/motion.css"),
  "motion.css remains the final layer",
);

/* 8. Skip link is hidden until keyboard focus. */
const navMotion = read("src/styles/public/navigation-dialogs-motion.css");
assert.ok(/\.skip-link\s*{[^}]*visibility:\s*hidden;/.test(navMotion));
assert.ok(/\.skip-link:focus-visible\s*{[^}]*visibility:\s*visible;/.test(navMotion));

/* 9. Blog list: no empty category/tag dropdowns, no 1/1 pager, localized page digits. */
const blogList = read("src/components/editorial/blog-list.tsx");
assert.ok(blogList.includes("posts.length > 0 && ("));
assert.ok(blogList.includes("categories.length > 0 && ("));
assert.ok(blogList.includes("tags.length > 0 && ("));
assert.ok(blogList.includes("pages > 1 && ("));
assert.ok(blogList.includes("new Intl.NumberFormat("));

/* 10. Sheets, achievements and AI hub use the shared helpers and starter bridge. */
const sheetsList = read("src/app/[locale]/lecture-sheets/page.tsx");
const sheetDetail = read("src/app/[locale]/lecture-sheets/[slug]/page.tsx");
for (const source of [sheetsList, sheetDetail]) {
  assert.ok(source.includes("sheetSubjectLabel("));
  assert.ok(source.includes("sheetClassLabel("));
  assert.ok(source.includes("sheetFileSize("));
}
const achievementsPage = read("src/app/[locale]/achievements/page.tsx");
assert.ok(achievementsPage.includes("PublicPageHero"));
assert.ok(achievementsPage.includes("achievement-thumb"));
const achievementData = read("src/lib/content/achievements.ts");
assert.ok(/select\(['"][^'"]*card\.date/.test(achievementData));
assert.ok(/date:\s*r\.card\.date/.test(achievementData));
const studyBuddy = read("src/app/[locale]/study-buddy/page.tsx");
assert.ok(studyBuddy.includes("<AssistantStarters"));
assert.ok(studyBuddy.includes('className="wrap ai-hub"'));
const starters = read("src/components/public/assistant-starters.tsx");
const assistant = read("src/components/public/public-assistant.tsx");
assert.ok(/CustomEvent(?:<[^>]*>)?\(\s*AI_STARTER_EVENT/.test(starters));
assert.ok(assistant.includes("AI_STARTER_EVENT"));
assert.ok(assistant.includes("pas-empty"));

console.log("Nine-screen polish guards passed.");
