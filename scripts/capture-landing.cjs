// Re-shoots the guest pictures on the landing page from the live showcase café
// (Pativ Demo): the hero phone (menu top) and the "QR menu" panel (a dish open
// with its Add button), in hy, ru and en. Writes public/landing/*.webp.
//
//   node scripts/capture-landing.cjs [baseUrl]
//
// Uses the Playwright that comes with the browser image (require('playwright')),
// not the repo's @playwright/test. The dish view opens table 5's QR link, which
// starts a table session there; the showcase clean-up frees it after an hour.
// Waiter and kitchen pictures need live orders and staff logins; shoot them by
// hand when those screens change.
const path = require("node:path");
const { chromium } = require("playwright");

const BASE = process.argv[2] ?? "https://pativ.vercel.app";
const TABLE_TOKEN = "AQEWmUq3UzBBVIJ05ZAtdl5lAAAAAT1jpA81asZsohWAHA"; // table 5
const DISH = { hy: "Խոզի խորովածք", ru: "Хоровац из свинины", en: "Pork khorovats" };
const OUT = path.join(__dirname, "..", "public", "landing");

async function shot(page, file) {
  const png = path.join(require("node:os").tmpdir(), `${path.basename(file)}.png`);
  await page.screenshot({ path: png });
  // Playwright writes PNG; convert with the browser itself to keep this script dependency-free.
  const webp = await page.evaluate(async (dataUrl) => {
    const img = new Image();
    img.src = dataUrl;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    c.getContext("2d").drawImage(img, 0, 0);
    return c.toDataURL("image/webp", 0.86);
  }, `data:image/png;base64,${require("node:fs").readFileSync(png).toString("base64")}`);
  require("node:fs").writeFileSync(file, Buffer.from(webp.split(",")[1], "base64"));
  console.log("wrote", path.relative(process.cwd(), file));
}

async function settle(page) {
  await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
  await page.evaluate(async () => {
    await document.fonts.ready;
    // Off-screen lazy images never load, so wait at most 3 s for the rest.
    const pending = [...document.images].filter((i) => !i.complete).map((i) => i.decode().catch(() => {}));
    await Promise.race([Promise.all(pending), new Promise((r) => setTimeout(r, 3000))]);
  });
  await page.waitForTimeout(600);
}

(async () => {
  const browser = await chromium.launch();
  for (const locale of ["hy", "ru", "en"]) {
    const make = async (width, height) => {
      const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, locale, hasTouch: true, isMobile: true });
      // Light palette, as a first visit sees it.
      await ctx.addInitScript(() => { try { localStorage.setItem("pativ-demo-palette", "light"); } catch {} });
      return ctx;
    };

    // Hero: the top of the demo menu, 390 x 625 CSS px -> 780 x 1250.
    let ctx = await make(390, 625);
    let page = await ctx.newPage();
    await page.goto(`${BASE}/${locale}/m/pativ-demo/main`);
    await settle(page);
    await shot(page, path.join(OUT, `hero-menu-${locale}.webp`));
    await ctx.close();

    // QR menu panel: a dish open at a table, 420 x 688 -> 840 x 1376.
    ctx = await make(420, 688);
    page = await ctx.newPage();
    await page.goto(`${BASE}/t/${TABLE_TOKEN}`);
    await page.waitForURL(/\/m\/pativ-demo\/main\?t=/);
    await page.goto(page.url().replace(/\/(hy|ru|en)\/m\//, `/${locale}/m/`));
    await settle(page);
    // The dish row's first button opens its sheet (the same as tapping the name).
    await page.locator('[data-testid="dish"]').filter({ hasText: DISH[locale] }).first().locator("button").first().click();
    await page.getByRole("dialog", { name: DISH[locale] }).waitFor();
    await settle(page);
    await shot(page, path.join(OUT, `show-menu-${locale}-phone.webp`));
    await ctx.close();
  }
  await browser.close();
})();
