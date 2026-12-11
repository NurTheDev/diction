import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (path: string) => readFileSync(path, "utf8");
const home = read("src/app/[locale]/page.tsx");
const css = read("src/styles/public/home-premium.css");
const video = read("src/components/public/hero-tools.tsx");
const reveals = read("src/components/public/home-reveals.tsx");
for (const section of [
  "hero",
  "stats",
  "home-features",
  "home-classes",
  "home-faculty",
  "home-demo",
  "home-community",
  "home-faq",
  "cta-section",
]) {
  assert.ok(home.includes(section), `homepage keeps ${section}`);
}
assert.match(
  home,
  /featuredVideo\?\.imageUrl \|\| "\/brand\/about-illustration_v2\.jpg"/,
  "real published thumbnail or existing local class photo",
);
assert.match(
  home,
  /loading="eager"/,
  "video poster is visible in full-page captures as well as on scroll",
);
assert.match(
  video,
  /if\(!videoId\)return;/,
  "without a video the original demo classes link remains available",
);
assert.match(
  video,
  /youtube-nocookie\.com\/embed/,
  "published video opens in the privacy-conscious existing player",
);
for (const locale of ["bn", "en"]) {
  const messages = JSON.parse(read(`src/messages/${locale}.json`));
  for (const key of ["primaryFocus", "secondaryFocus", "higherFocus"])
    assert.ok(
      messages.classes[key],
      `${locale} class card has meaningful information`,
    );
}
assert.match(
  css,
  /body:has\(\.home-page\) \.header\.is-scrolled/,
  "sticky header gets a distinct scroll state",
);
assert.match(css, /@media \(max-width: 700px\)/, "homepage has a phone layout");
assert.match(
  css,
  /@media \(prefers-reduced-motion: reduce\)/,
  "decorative effects yield to reduced-motion",
);
assert.match(
  reveals,
  /opacity:\s*(?:0\.9|\.9)/,
  "reveal never hides content before hydration",
);
assert.match(reveals, /prefers-reduced-motion: reduce/);
assert.doesNotMatch(
  css,
  /opacity:\s*0\s*[;,]/,
  "no content is hidden until JavaScript runs",
);
console.log(
  "Homepage polish: existing sections, real content, responsive treatment and accessible motion preserved.",
);
