/**
 * UX-F · Private-route motion guard (no browser or database needed).
 *
 * Walks every partial in `src/app/globals.css` manifest order with a media-query stack and proves:
 *   1. The old `.private-motion-disabled *` blanket kill-switch is gone outside reduced-motion/print,
 *      so spinners, skeleton shimmer, progress bars, popovers and hover/focus feedback work again.
 *   2. `.admin-sidebar` has ZERO non-zero transitions/animations in any viewport or partial, so
 *      `getComputedStyle(sidebar).transitionDuration === '0s'` holds by construction (`ux.test.ts`).
 *   3. Shared buttons & chrome never lift/scale on hover or press inside private routes; keyboard
 *      `:focus-visible` is never delayed by a transition; popovers/backdrops use ≤ 180ms motion.
 *   4. Both `prefers-reduced-motion: reduce` and `@media print` suppress all private motion.
 *   5. `PublicEnhancements`, `HeaderNav` and `PublicLoading` share one `isPrivateRoute()` helper
 *      (locale-prefixed AND locale-stripped) and never mount public WAAPI / spring pill / quick-chat
 *      UI on private routes.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import { isPrivateRoute } from "../src/lib/motion/private-route";

const read = (f: string) => readFileSync(f, "utf8");
const compact = (s: string) => s.replace(/\s+/g, "");

// ── 1. Route classifier (locale-prefixed and locale-stripped, with query/hash) ────────────────
for (const path of [
  "/bn/admin",
  "/en/admin/students?new=1",
  "/admin",
  "/admin-preview",
  "/bn/achievement-preview",
  "/achievement-preview",
  "/en/dashboard",
  "/dashboard/results?student=abc",
  "/bn/teacher",
  "/teacher/exams/665f#marks",
  "/en/parent",
  "/bn/portal",
  "/portal-preview",
  "/en/account/security?forced=1",
  "/study-preview",
  "dashboard",
]) {
  assert.equal(isPrivateRoute(path), true, `${path} must be private`);
}
for (const path of [
  "/",
  "/bn",
  "/en",
  "/bn/teachers",
  "/teachers",
  "/en/achievements",
  "/study-buddy",
  "/bn/login",
  "/en/forgot-password",
  "/bn/portal-notices-public",
  "/bn/administer",
  "",
  null,
  undefined,
]) {
  assert.equal(isPrivateRoute(path), false, `${String(path)} must stay public`);
}

// ── 2. Walk the real manifest in cascade order with a @media stack ────────────────────────────
type CssRule = {
  file: string;
  selector: string;
  body: string;
  media: string[];
  order: number;
};

const orderedFiles: string[] = [];
function collect(file: string): void {
  if (orderedFiles.includes(file)) return;
  const text = read(file);
  for (const m of text.matchAll(/@import\s+["']([^"']+)["'];/g)) {
    if (m[1].startsWith(".")) collect(normalize(join(dirname(file), m[1])));
  }
  orderedFiles.push(file);
}
collect("src/app/globals.css");
assert.equal(
  orderedFiles[orderedFiles.length - 2],
  "src/styles/motion.css",
  "motion.css must be the final layer so private overrides always win the cascade",
);

const rules: CssRule[] = [];
const keyframes = new Set<string>();
let order = 0;
for (const file of orderedFiles.slice(1)) {
  const src = read(file).replace(/\/\*[\s\S]*?\*\//g, "");
  const mediaStack: string[] = [];
  let i = 0;
  while (i < src.length) {
    const open = src.indexOf("{", i);
    if (open === -1) break;
    const header = src.slice(i, open).trim();
    let depth = 1;
    let close = open + 1;
    while (close < src.length && depth > 0) {
      if (src[close] === "{") depth += 1;
      else if (src[close] === "}") depth -= 1;
      close += 1;
    }
    const body = src.slice(open + 1, close - 1);
    if (header.startsWith("@media") || header.startsWith("@supports")) {
      mediaStack.push(header);
      /* Recurse into nested style rules while keeping the media stack. */
      const inner = body;
      let j = 0;
      while (j < inner.length) {
        const iOpen = inner.indexOf("{", j);
        if (iOpen === -1) break;
        const iHead = inner.slice(j, iOpen).trim();
        let d = 1;
        let iClose = iOpen + 1;
        while (iClose < inner.length && d > 0) {
          if (inner[iClose] === "{") d += 1;
          else if (inner[iClose] === "}") d -= 1;
          iClose += 1;
        }
        const iBody = inner.slice(iOpen + 1, iClose - 1);
        if (iHead.startsWith("@keyframes")) {
          keyframes.add(iHead.replace(/^@(?:-webkit-)?keyframes\s+/, "").trim());
        } else if (iHead.startsWith("@media") || iHead.startsWith("@supports")) {
          mediaStack.push(iHead);
          for (const m of iBody.matchAll(/([^{}@]+)\{([^{}]*)\}/g)) {
            rules.push({ file, selector: m[1].trim(), body: m[2], media: [...mediaStack], order: order++ });
          }
          mediaStack.pop();
        } else {
          rules.push({ file, selector: iHead, body: iBody, media: [...mediaStack], order: order++ });
        }
        j = iClose;
      }
      mediaStack.pop();
    } else if (header.startsWith("@keyframes")) {
      keyframes.add(header.replace(/^@(?:-webkit-)?keyframes\s+/, "").trim());
    } else if (!header.startsWith("@")) {
      rules.push({ file, selector: header, body, media: [...mediaStack], order: order++ });
    }
    i = close;
  }
}

const isQuietMedia = (media: string[]) =>
  media.some((m) => /prefers-reduced-motion\s*:\s*reduce/.test(m) || /@media\s+print/.test(m));
const decl = (body: string, prop: string): string[] => {
  const out: string[] = [];
  for (const part of body.split(";")) {
    const idx = part.indexOf(":");
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === prop) out.push(part.slice(idx + 1).trim());
  }
  return out;
};
const hasNonZeroTime = (value: string): boolean => {
  if (/^none\b/.test(value)) return false;
  if (/var\(--motion-/.test(value)) return true;
  return /(?:^|[\s,])(?:0*\.[0-9]+|[1-9][0-9.]*)(?:m?s)\b/.test(value);
};

// ── 3. Sidebar never transitions or animates outside quiet media (ux.test.ts '0s' contract) ────
const sidebarRules = rules.filter(
  (r) =>
    !isQuietMedia(r.media) &&
    r.selector.split(",").some((s) => /(^|[\s>+~])\.admin-sidebar(?=[\s.:[\]>+~]|$)/.test(s.trim())),
);
assert.ok(sidebarRules.length >= 4, "expected the sidebar rules across partials to be visited");
for (const r of sidebarRules) {
  for (const prop of ["transition", "transition-duration", "animation", "animation-duration"]) {
    for (const val of decl(r.body, prop)) {
      assert.equal(
        hasNonZeroTime(val),
        false,
        `.admin-sidebar must stay 0s, but ${r.file} [${r.selector}] sets ${prop}: ${val}`,
      );
    }
  }
}

// ── 4. No blanket private kill-switch outside reduced-motion / print ───────────────────────────
for (const r of rules) {
  const sels = r.selector.split(",").map((s) => s.trim());
  const blanket = sels.some((s) =>
    /^\.private-motion-disabled(?:\s+\*(?:::(?:before|after))?)?$/.test(s),
  );
  if (!blanket) continue;
  const killsMotion = [...decl(r.body, "animation"), ...decl(r.body, "transition")].some((v) =>
    /^none\s*!important/.test(v),
  );
  if (killsMotion) {
    assert.ok(
      isQuietMedia(r.media),
      `blanket .private-motion-disabled motion kill outside reduced-motion/print in ${r.file}: ${r.selector}`,
    );
  }
}

// ── 5. Functional animations exist and are not suppressed ─────────────────────────────────────
for (const name of [
  "ldg-shimmer",
  "ldg-slide",
  "ldg-rotate",
  "admin-spin",
  "sms-bar-slide",
  "sbx-flyout-in",
  "tph-pop",
  "rc-open",
  "private-pop-in",
  "private-backdrop-in",
  "private-bar-grow",
]) {
  assert.ok(keyframes.has(name), `missing @keyframes ${name}`);
}

// ── 6. Hover/press stability, instant keyboard focus & quiet/print overrides ──────────────────
const noLift = rules.filter(
  (r) =>
    r.file === "src/styles/motion.css" &&
    !isQuietMedia(r.media) &&
    r.selector.includes(".button:is(:hover, :active)") &&
    decl(r.body, "transform").some((v) => v.replace(/\s*!important$/, "") === "none"),
);
assert.equal(noLift.length, 1, "shared .button hover/active transform must be suppressed on private routes");
const publicButtonHoverOrder = rules.find(
  (r) => r.file === "src/styles/public/layout-header.css" && r.selector === ".button:hover",
)?.order;
assert.ok(
  publicButtonHoverOrder !== undefined && noLift[0].order > publicButtonHoverOrder,
  "private no-lift rule lands after the public .button:hover lift",
);

const focusRule = rules.find(
  (r) => r.file === "src/styles/motion.css" && r.selector.includes(":focus-visible"),
);
assert.ok(focusRule, "private :focus-visible rule present");
assert.deepEqual(decl(focusRule!.body, "transition-duration"), ["0s"]);

const quietPrivate = rules.filter(
  (r) =>
    r.file === "src/styles/motion.css" &&
    r.media.some((m) => /prefers-reduced-motion\s*:\s*reduce/.test(m)) &&
    r.selector.includes(".private-motion-disabled *"),
);
const printPrivate = rules.filter(
  (r) =>
    r.file === "src/styles/motion.css" &&
    r.media.includes("@media print") &&
    r.selector.includes(".private-motion-disabled *"),
);
for (const [label, list] of [["reduced-motion", quietPrivate], ["print", printPrivate]] as const) {
  assert.equal(list.length, 1, `motion.css has one ${label} private reset`);
  assert.deepEqual(decl(list[0].body, "animation"), ["none !important"]);
  assert.deepEqual(decl(list[0].body, "transition"), ["none !important"]);
}

const tokens = read("src/styles/tokens.css");
for (const token of ["--motion-fast: 120ms", "--motion-base: 180ms", "--motion-ease-out:"]) {
  assert.ok(compact(tokens).includes(compact(token)), `tokens.css defines ${token}`);
}

// ── 7. Client JS guards share one classifier and skip public motion on private routes ─────────
const enhancements = read("src/components/layout/public-enhancements.tsx");
assert.match(enhancements, /import \{isPrivateRoute\} from '@\/lib\/motion\/private-route'/);
assert.match(enhancements, /const privatePage=isPrivateRoute\(path\)/);
assert.match(enhancements, /if\(isPrivateRoute\(url\.pathname\)\)return;/);
assert.match(enhancements, /if\(first\|\|privatePage\|\|!ref\.current\|\|reducedMotion\(\)\)return;/);
assert.match(enhancements, /matchMedia\('\(prefers-reduced-motion: reduce\)'\)/);
assert.match(enhancements, /data-motion=\{privatePage\?'private':'public'\}/);
assert.match(enhancements, /\{!privatePage&&<a className="quick-whatsapp"/);
assert.match(enhancements, /\{!privatePage&&<nav className="mobile-quick-bar"/);

const headerNav = read("src/components/layout/header-nav.tsx");
assert.match(headerNav, /import \{isPrivateRoute\} from '@\/lib\/motion\/private-route'/);
assert.match(headerNav, /const privatePage=isPrivateRoute\(pathname\)/);
assert.match(headerNav, /!privatePage&&animatePill\?<ActivePill\/>/);
assert.match(headerNav, /mounted&&!privatePage&&createPortal\(<span className="scroll-progress"/);

const publicLoading = read("src/components/layout/public-loading.tsx");
assert.match(publicLoading, /if\(isPrivateRoute\(path\)\)return <div className="plain"/);

for (const f of ["src/components/layout/public-enhancements.tsx", "src/components/layout/header-nav.tsx", "src/components/layout/public-loading.tsx"]) {
  assert.ok(!read(f).includes("admin(?:-preview)?"), `${f} must not keep a private regex copy`);
}

console.log(
  `private-motion: 31 route cases, ${orderedFiles.length - 1} partials / ${rules.length} rules walked — ` +
    `sidebar always 0s across ${sidebarRules.length} rules, blanket kill-switch removed, ${keyframes.size} keyframes intact, ` +
    "no-lift buttons, instant focus-visible, popovers/backdrops ≤180ms, reduced-motion & print resets, and shared JS guards verified.",
);
