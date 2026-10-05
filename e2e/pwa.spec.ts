import { test, expect } from "@playwright/test";
import { OWNER } from "./helpers";

// PWA plumbing. The manifest/icon/offline-page checks run in any mode; the service worker only registers in a
// production build (E2E_MODE=build), so those tests skip in dev.
const prod = process.env.E2E_MODE === "build";

test.describe("public PWA files (no login)", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("manifest is served and valid", async ({ request }) => {
    const res = await request.get("/manifest.webmanifest");
    expect(res.status()).toBe(200);
    const m = await res.json();
    expect(m).toMatchObject({ name: "Darkroom Ledger", short_name: "Ledger", start_url: "/", display: "standalone", background_color: "#0f0e0e", theme_color: "#0f0e0e" });
    const purposes = m.icons.map((i: { sizes: string; purpose: string }) => `${i.sizes}:${i.purpose}`);
    expect(purposes).toEqual(expect.arrayContaining(["192x192:any", "512x512:any", "512x512:maskable"]));
    for (const i of m.icons) {
      const r = await request.get(i.src);
      expect(r.status()).toBe(200);
      expect(r.headers()["content-type"]).toContain("image/png");
    }
  });

  test("apple touch icon, offline page and sw.js are reachable; layout links them", async ({ request, page }) => {
    expect((await request.get("/icons/apple-touch-icon.png")).status()).toBe(200);
    const sw = await request.get("/sw.js", { maxRedirects: 0 });
    expect(sw.status()).toBe(200);
    expect(sw.headers()["cache-control"]).toContain("no-cache");
    await page.goto("/offline");
    await expect(page).not.toHaveURL(/\/login/);
    await expect(page.getByText("You're offline — reconnect to see your latest data.")).toBeVisible();
    await page.goto("/login");
    await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute("href", /apple-touch-icon\.png/);
    await expect(page.locator('meta[name="mobile-web-app-capable"], meta[name="apple-mobile-web-app-capable"]').first()).toBeAttached();
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", /manifest\.webmanifest/);
  });
});

test.describe("service worker (production build)", () => {
  test.skip(!prod, "service worker registers only in production builds");
  test.use({ storageState: { cookies: [], origins: [] } });

  test("registers, shows the offline page for failed navigations, never serves stale data", async ({ page, context }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(OWNER.email);
    await page.getByLabel("Password").fill(OWNER.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).not.toHaveURL(/\/login/);
    await page.goto("/clients");
    await page.evaluate(() => navigator.serviceWorker.ready);
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

    // only static assets + the offline page are cached; no page or API responses
    const cached = await page.evaluate(async () => {
      const out: string[] = [];
      for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) out.push(new URL(r.url).pathname);
      return out;
    });
    expect(cached).toContain("/offline");
    expect(cached.filter((p) => !p.startsWith("/_next/static/") && !p.startsWith("/icons/") && p !== "/offline")).toEqual([]);

    await context.setOffline(true);
    await page.goto("/clients");
    await expect(page.getByText("You're offline — reconnect to see your latest data.")).toBeVisible();
    // (Chromium's offline emulation only reliably fails the first SW-initiated fetch, so one offline navigation is asserted.)

    await context.setOffline(false);
    await page.goto("/clients");
    await expect(page.getByText("You're offline")).toHaveCount(0);
    await expect(page).toHaveURL(/\/clients$/);
  });
});
