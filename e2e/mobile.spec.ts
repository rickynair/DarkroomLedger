import { test, expect } from "@playwright/test";

const PAGES = ["/clients", "/clients/new", "/catalog", "/catalog/terms", "/settings"];

test.describe("mobile 390px", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  for (const path of PAGES) {
    test(`no horizontal overflow on ${path}`, async ({ page }) => {
      await page.goto(path);
      const { sw, cw } = await page.evaluate(() => ({
        sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth,
      }));
      expect(sw).toBeLessThanOrEqual(cw);
    });
  }

  test("login page has no overflow", async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    await page.goto("http://localhost:3100/login");
    const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(o).toBeLessThanOrEqual(0);
    await ctx.close();
  });

  test("catalog page with open item forms has no overflow", async ({ page }) => {
    await page.goto("/catalog");
    for (const d of await page.locator("details").all()) await d.evaluate((el: HTMLDetailsElement) => (el.open = true));
    const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(o).toBeLessThanOrEqual(0);
  });

  test("bottom nav visible, top nav hidden, nav links work", async ({ page }) => {
    await page.goto("/clients");
    const bottom = page.getByRole("navigation", { name: "Main" }).and(page.locator("nav.fixed"));
    await expect(bottom).toBeVisible();
    await expect(page.locator("nav.hidden")).toBeHidden();
    for (const [label, url] of [["Services", /\/catalog/], ["Settings", /\/settings/], ["Clients", /\/clients/]] as const) {
      await bottom.getByRole("link", { name: label }).click();
      await expect(page).toHaveURL(url);
    }
    // nav items are tappable (>= 40px high) and within viewport
    for (const a of await bottom.getByRole("link").all()) {
      const b = await a.boundingBox();
      expect(b!.height).toBeGreaterThanOrEqual(40);
      expect(b!.x + b!.width).toBeLessThanOrEqual(390.5);
    }
  });

  test("nav does not cover last content (bottom padding) and logout reachable", async ({ page }) => {
    await page.goto("/settings");
    await page.getByTestId("settings-save").scrollIntoViewIfNeeded();
    const save = await page.getByTestId("settings-save").boundingBox();
    const nav = await page.locator("nav.fixed").boundingBox();
    expect(save!.y + save!.height).toBeLessThanOrEqual(nav!.y + 1);
    await expect(page.getByRole("button", { name: "Log out" })).toBeVisible();
  });

  test("touch targets on clients list/forms >= 40px", async ({ page }) => {
    await page.goto("/clients/new");
    for (const id of ["client-name", "client-save"]) {
      const b = await page.getByTestId(id).boundingBox();
      expect(b!.height).toBeGreaterThanOrEqual(40);
    }
  });
});

test.describe("desktop-layout nav at 1280", () => {
  test.use({ viewport: { width: 1280, height: 800 } });
  test("top nav visible, bottom nav hidden", async ({ page }) => {
    await page.goto("/clients");
    await expect(page.locator("nav.hidden.md\\:flex")).toBeVisible();
    await expect(page.locator("nav.fixed")).toBeHidden();
  });
});
