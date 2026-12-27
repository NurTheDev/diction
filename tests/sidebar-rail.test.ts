/**
 * UX-C · Compact sidebar & icon-only rail guard.
 *
 * Holds the Phase (c) contract without needing a browser:
 *   - every operator group has an icon, permissions and item lists still come only from nav-items.ts;
 *   - one group opens at a time (accordion) so all eight section headers stay on one screen;
 *   - icon-only rail is driven by one CSS variable shared by the aside and shell, persisted, and
 *     reachable by mouse and keyboard ("[" toggles, "/" opens search, Escape / ArrowRight in flyout);
 *   - flyouts are clamped inside the viewport;
 *   - phone drawers ignore the desktop rail and keep 44px targets;
 *   - one canonical sidebar stylesheet lives in src/styles/admin/sidebar.css (no dead v1 duplicate).
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import {
  FOLD_ICONS,
  NAV_FOLDS,
  foldOfItem,
  navGroups,
} from "../src/components/admin/nav-items";
import {
  activeGroupState,
  flyoutTop,
  nextGroupState,
} from "../src/components/admin/sidebar-state";
import bn from "../src/messages/bn.json";
import en from "../src/messages/en.json";

const keys = navGroups.map((g) => g.key);

// 1. Accordion: opening a section folds the rest; clicking it again folds it too.
let state = activeGroupState(keys, "today");
assert.deepEqual(
  Object.entries(state)
    .filter(([, closed]) => !closed)
    .map(([k]) => k),
  ["today"],
  "only the active route's group starts open",
);
state = nextGroupState(keys, state, "students");
assert.equal(state.students, false, "tapping a closed group opens it");
assert.equal(state.today, true, "and folds the group that was open before it");
assert.equal(
  Object.values(state).filter((closed) => !closed).length,
  1,
  "at most one group is open at any time",
);
state = nextGroupState(keys, state, "students");
assert.ok(
  Object.values(state).every(Boolean),
  "tapping the open group folds every group",
);
assert.deepEqual(
  activeGroupState(keys, undefined),
  Object.fromEntries(keys.map((k) => [k, true])),
);

// 2. Flyout placement stays on screen near the top, middle and bottom of short and tall viewports.
for (const height of [600, 800, 1080]) {
  for (const trigger of [-20, 0, 120, height / 2, height - 40, height + 50]) {
    const top = flyoutTop(trigger, height);
    assert.ok(
      top >= 8,
      `flyout top ${top} stays below the top edge at ${height}px`,
    );
    assert.ok(
      top + Math.min(height * 0.76, 320) <= height - 8 + 1e-9,
      `flyout from trigger ${trigger} fits inside a ${height}px viewport`,
    );
  }
}
assert.equal(
  flyoutTop(140, 900),
  140,
  "a flyout with room below opens right beside its icon",
);

// 3. Component wiring: group icons, shortcuts, persistence and the exam fold contract.
const sidebar = readFileSync("src/components/admin/sidebar.tsx", "utf8");
for (const key of keys) {
  assert.ok(
    new RegExp(`\\b${key}:\\s*[A-Z][A-Za-z0-9]+,`).test(sidebar),
    `GROUP_ICONS covers the "${key}" group`,
  );
}
assert.ok(sidebar.includes('e.key === "["'), '"[" toggles the icon-only rail');
assert.ok(sidebar.includes('e.key === "/"'), '"/" still jumps to menu search');
assert.ok(
  sidebar.includes('e.key === "ArrowRight"'),
  "ArrowRight opens a rail flyout from the keyboard",
);
assert.ok(
  sidebar.includes('e.key === "Escape"'),
  "Escape closes the flyout / drawer",
);
assert.ok(
  sidebar.includes('"diction-admin-rail"'),
  "rail preference persists across visits",
);
assert.ok(
  sidebar.includes('shell.setAttribute("data-rail", "collapsed")'),
  "rail width syncs onto .admin-shell",
);
assert.equal(
  (sidebar.match(/function renderGroupItems\(/g) || []).length,
  1,
  "expanded groups and rail flyouts share one renderGroupItems",
);
assert.equal(
  sidebar.includes("EXAM_FOLD"),
  false,
  "no hardcoded exam-only fold survives — sub-folds come from NAV_FOLDS",
);
assert.ok(
  sidebar.includes("data-fold={fold.key}"),
  "each sub-fold renders with data-fold from NAV_FOLDS",
);
for (const fold of NAV_FOLDS) {
  assert.ok(FOLD_ICONS[fold.key], `FOLD_ICONS covers ${fold.key}`);
  for (const key of fold.items)
    assert.equal(
      foldOfItem(key)?.key,
      fold.key,
      `${key} resolves to fold ${fold.key}`,
    );
}
assert.ok(
  !/\.css["']/.test(sidebar),
  "sidebar no longer side-imports a second stylesheet",
);

for (const dict of [bn.adminRedesign, en.adminRedesign]) {
  for (const k of [
    "collapseSidebar",
    "expandSidebar",
    "sectionItems",
  ] as const) {
    assert.ok(dict[k].length > 0, `adminRedesign.${k} exists in both catalogs`);
  }
}

// 4. CSS: one canonical partial, shared width variable, desktop-only rail, phone targets untouched.
assert.ok(
  existsSync("src/styles/admin/sidebar.css"),
  "canonical sidebar partial exists",
);
assert.equal(
  existsSync("src/styles/admin/sidebar-merged.css"),
  false,
  "dead v1 merged copy is gone",
);
assert.equal(
  existsSync("src/sidebar.css"),
  false,
  "root-level duplicate stylesheet is gone",
);

const css = readFileSync("src/styles/admin/sidebar.css", "utf8");
const clarity = readFileSync("src/styles/admin/clarity-typography.css", "utf8");
assert.ok(
  /width:\s*var\(--admin-rail-w,\s*264px\)/.test(clarity),
  "the aside width reads --admin-rail-w",
);
const desktopBlock = css.slice(css.indexOf("@media (min-width: 761px)"));
assert.ok(
  /\.admin-shell\[data-rail="collapsed"\]\s*\{\s*--admin-rail-w:\s*var\(--admin-rail-collapsed-w\);/.test(
    desktopBlock,
  ),
  "collapsed rail width only applies on desktop (>= 761px)",
);
assert.ok(
  desktopBlock.includes(".sbx.sbx .sbx-group-body"),
  "open groups use a bounded internal scroll pane",
);
// A fixed flyout cannot outrank a page button if its sticky aside's stacking context
// sits below the workspace. Compare the parent layer, not only the flyout's z-index.
const railRule = /\.admin-shell\[data-rail="collapsed"\] \.admin-sidebar\.sbx\s*\{([^}]*)\}/.exec(desktopBlock)?.[1] ?? "";
const flyoutRule = /\.sbx\.sbx \.sbx-flyout\s*\{([^}]*)\}/.exec(desktopBlock)?.[1] ?? "";
const headerRule = /\.admin-top\.tph\s*\{([^}]*)\}/.exec(readFileSync("src/styles/admin/top-header.css", "utf8"))?.[1] ?? "";
const layer = (rule: string) => Number(/z-index:\s*(\d+)/.exec(rule)?.[1] ?? 0);
assert.ok(layer(railRule) > layer(headerRule) && layer(flyoutRule) > layer(railRule),
  "the collapsed aside and its flyout stay above positioned workspace controls and the header");
const phoneBlock = css.slice(css.lastIndexOf("@media (max-width: 760px)"));
assert.ok(
  !/data-rail/.test(phoneBlock),
  "the phone drawer never collapses into a 76px rail",
);
assert.ok(
  clarity.includes("min-height: 44px") && css.includes("padding-block: 9px"),
  "44px phone drawer targets from clarity-typography.css and mobile sbx-link stay intact",
);
assert.ok(
  /@media \(prefers-reduced-motion: reduce\)[\s\S]*\.sbx-flyout\s*\{\s*animation:\s*none !important;/.test(
    css,
  ),
  "rail and flyout motion respect prefers-reduced-motion",
);

console.log(
  `Sidebar rail: ${keys.length} groups mapped to icons, one open at a time, flyout clamped at 600/800/1080px, ` +
    "single canonical stylesheet, desktop-only 76px rail, 44px phone targets preserved.",
);
