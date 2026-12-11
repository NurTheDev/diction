/** Visual-contract smoke test against a running public preview; no database or login required.
 * HOME_PREVIEW_URL=http://127.0.0.1:3000 HOME_CHROMIUM=/path/to/chromium npx tsx tests/home-premium.browser.ts
 */
import assert from "node:assert/strict";
import { chromium } from "playwright";

async function main() {
  const origin = process.env.HOME_PREVIEW_URL || "http://127.0.0.1:3000";
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.HOME_CHROMIUM || undefined,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--no-zygote"],
  });
  try {
    for (const [locale, width] of [
      ["bn", 360],
      ["bn", 390],
      ["bn", 768],
      ["bn", 1440],
      ["en", 360],
    ] as const) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      await page.addInitScript(() =>
        sessionStorage.setItem("diction-intro-seen-v1", "1"),
      );
      const response = await page.goto(`${origin}/${locale}`, {
        waitUntil: "domcontentloaded",
        timeout: 90000,
      });
      assert.equal(response?.status(), 200);
      await page.locator(".home-page .hero h1").waitFor();
      await page.evaluate(() => document.fonts.ready);
      const layout = await page.evaluate(() => ({
        viewport: innerWidth,
        scroll: document.documentElement.scrollWidth,
        hasCards:
          document.querySelectorAll(".home-classes .class-card").length === 3,
        footer: !!document.querySelector(".footer .socials a"),
        cta: !!document.querySelector('.hero-primary[href$="/trial-class"]'),
      }));
      assert.ok(
        layout.scroll <= layout.viewport + 1,
        `${locale} at ${width}px must not scroll sideways`,
      );
      assert.ok(
        layout.hasCards && layout.footer && layout.cta,
        "classes, contact links and enrollment remain",
      );
      await page.locator(".demo-image").scrollIntoViewIfNeeded();
      await page
        .locator(".demo-image img")
        .evaluate(async (image: HTMLImageElement) => {
          if (!image.complete)
            await new Promise<void>((resolve) => {
              image.addEventListener("load", () => resolve(), { once: true });
              image.addEventListener("error", () => resolve(), { once: true });
            });
        });
      assert.ok(
        await page
          .locator(".demo-image img")
          .evaluate((image: HTMLImageElement) => image.naturalWidth > 0),
        `${locale} ${width}px demo poster must be a visible real image`,
      );
      assert.ok(
        (await page.locator(".demo-play").getAttribute("href"))?.endsWith(
          "/demo-classes",
        ),
      );
      assert.equal(
        await page
          .locator(".demo-poster-label")
          .evaluate((node) => getComputedStyle(node).color),
        "rgb(255, 255, 255)",
        "poster caption has white-on-photo contrast",
      );
      if (width === 1440) {
        const heights = await page
          .locator(".home-classes .class-card")
          .evaluateAll((cards) =>
            cards.map((card) =>
              Math.round(card.getBoundingClientRect().height),
            ),
          );
        assert.ok(
          Math.max(...heights) - Math.min(...heights) < 2,
          "program cards line up on desktop",
        );
        await page.evaluate(() => window.scrollTo(0, 650));
        await page.waitForTimeout(220);
        assert.match(
          (await page.locator(".header").getAttribute("class")) || "",
          /is-scrolled/,
        );
      }
      if (width === 390) {
        await page.locator(".mobile-menu summary").click();
        assert.equal(
          await page
            .locator(".mobile-menu")
            .evaluate((node: HTMLDetailsElement) => node.open),
          true,
        );
        assert.equal(
          await page
            .locator(".mobile-nav")
            .evaluate((node) => getComputedStyle(node).opacity),
          "1",
          "mobile menu opens on an opaque surface, without flashing the page underneath",
        );
        assert.ok(
          await page
            .locator(".mobile-nav a")
            .last()
            .evaluate((node) => node.getBoundingClientRect().height >= 44),
        );
        await page.keyboard.press("Escape");
        assert.equal(
          await page
            .locator(".mobile-menu")
            .evaluate((node: HTMLDetailsElement) => node.open),
          false,
        );
        await page.locator(".home-faq summary").first().click();
        assert.equal(
          await page
            .locator(".home-faq details")
            .first()
            .evaluate((node: HTMLDetailsElement) => node.open),
          true,
        );
      }
      console.log(
        `${locale} ${width}px: no overflow, live poster, cards, CTA and footer`,
      );
      await page.close();
    }
    const reduced = await browser.newPage({
      reducedMotion: "reduce",
      viewport: { width: 390, height: 900 },
    });
    await reduced.addInitScript(() =>
      sessionStorage.setItem("diction-intro-seen-v1", "1"),
    );
    await reduced.goto(`${origin}/bn`, {
      waitUntil: "domcontentloaded",
      timeout: 90000,
    });
    await reduced.locator(".home-features").scrollIntoViewIfNeeded();
    assert.equal(
      await reduced
        .locator(".home-features .section-head")
        .evaluate((node) => node.getAnimations().length),
      0,
      "reduced-motion readers receive no scroll reveal",
    );
    await reduced.close();
    console.log(
      "Homepage desktop/mobile and reduced-motion browser review passed.",
    );
  } finally {
    await browser.close();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
