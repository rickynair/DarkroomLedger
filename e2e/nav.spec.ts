import { test, expect, type Page } from "@playwright/test";

const hideDevOverlay = (p: Page) => p.addStyleTag({ content: "nextjs-portal{display:none!important}" });
const overflow = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const bottom = (p: Page) => p.locator("nav.fixed");
const top = (p: Page) => p.locator("header nav");
const gear = (p: Page) => p.getByTestId("settings-gear");
const ask = (p: Page) => p.getByTestId("assistant-open");

const TABS = ["Home", "Bookings", "Earnings", "Invoices", "Clients"];
const TAB_URLS = [new RegExp(`localhost:${process.env.E2E_PORT ?? 3100}/$`), /\/bookings$/, /\/earnings$/, /\/invoices$/, /\/clients$/];
const APP_PAGES = ["/", "/bookings", "/bookings?tab=freelance", "/bookings/new", "/earnings", "/earnings?view=year", "/invoices", "/quotes", "/clients", "/catalog", "/gigs/new", "/settings"];

test.describe("mobile bottom bar (390px)", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test.beforeEach(async ({ page }) => {
    await page.goto("/invoices");
    await hideDevOverlay(page);
  });

  test("5 tabs Home/Bookings/Earnings/Invoices/Clients, no More button, top bar hidden", async ({ page }) => {
    await expect(bottom(page)).toBeVisible();
    await expect(top(page)).toBeHidden();
    await expect(bottom(page).getByRole("link")).toHaveText(TABS);
    await expect(bottom(page).locator("svg")).toHaveCount(5);
    await expect(page.getByTestId("nav-more")).toHaveCount(0);
    await expect(page.getByTestId("nav-more-sheet")).toHaveCount(0);
    await expect(bottom(page).getByRole("button")).toHaveCount(0);
    for (const el of await bottom(page).getByRole("link").all()) {
      const b = (await el.boundingBox())!;
      expect(b.height).toBeGreaterThanOrEqual(44);
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(390.5);
      expect(b.width).toBeGreaterThanOrEqual(70); // five equal columns
    }
  });

  test("every tab navigates and becomes the current page", async ({ page }) => {
    for (const [i, label] of TABS.entries()) {
      await bottom(page).getByRole("link", { name: label }).click();
      await expect(page).toHaveURL(TAB_URLS[i]);
      await hideDevOverlay(page);
      for (const other of TABS) {
        const l = bottom(page).getByRole("link", { name: other });
        if (other === label) await expect(l).toHaveAttribute("aria-current", "page");
        else await expect(l).not.toHaveAttribute("aria-current", "page");
      }
    }
  });

  test("related pages keep their tab highlighted; Services and Settings highlight none", async ({ page }) => {
    const cur = async (path: string) => {
      await page.goto(path);
      return bottom(page).locator("a[aria-current=page]").allInnerTexts().then((a) => a.map((t) => t.trim()));
    };
    expect(await cur("/quotes")).toEqual(["Invoices"]); // Invoices | Quotes share one tab
    expect(await cur("/quotes/new")).toEqual(["Invoices"]);
    expect(await cur("/bookings?tab=freelance")).toEqual(["Bookings"]);
    expect(await cur("/gigs/new")).toEqual(["Bookings"]); // freelance job form belongs to Bookings
    expect(await cur("/earnings?view=year")).toEqual(["Earnings"]);
    expect(await cur("/catalog")).toEqual([]);
    expect(await cur("/settings")).toEqual([]);
    expect(await cur("/")).toEqual(["Home"]);
  });

  test("header has Ask (icon only) and Settings gear on every page; no Log out in the header", async ({ page }) => {
    for (const path of APP_PAGES) {
      await page.goto(path);
      await hideDevOverlay(page);
      await expect(ask(page), path).toBeVisible();
      await expect(gear(page), path).toBeVisible();
      await expect(ask(page)).toHaveAccessibleName("Ask Darkroom");
      await expect(ask(page).getByText("Ask", { exact: true })).toBeHidden(); // label hidden below lg: icon only
      await expect(gear(page)).toHaveAccessibleName("Settings");
      await expect(gear(page)).toHaveAttribute("href", "/settings");
      for (const el of [ask(page), gear(page)]) {
        const b = (await el.boundingBox())!;
        expect(b.height).toBeGreaterThanOrEqual(44);
        expect(b.width).toBeGreaterThanOrEqual(44);
        expect(b.x + b.width).toBeLessThanOrEqual(390.5);
      }
      await expect(page.locator("header").getByRole("button", { name: "Log out" })).toHaveCount(0);
    }
  });

  test("Settings gear opens Settings, where Log out lives", async ({ page }) => {
    await gear(page).click();
    await expect(page).toHaveURL(/\/settings$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Settings");
    await expect(page.getByTestId("settings-logout")).toBeVisible();
  });

  test("Ask button opens the assistant dialog and Close dismisses it", async ({ page }) => {
    await ask(page).click();
    await expect(page.getByTestId("assistant-panel")).toBeVisible();
    await expect(page.getByTestId("assistant-panel")).toHaveAttribute("role", "dialog");
    await page.getByTestId("assistant-close").click();
    await expect(page.getByTestId("assistant-panel")).toHaveCount(0);
  });

  test("Quotes and Services are reached from Home tiles (they have no tab)", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("tile-quotes").click();
    await expect(page).toHaveURL(/\/quotes$/);
    await page.goto("/");
    await page.getByTestId("tile-services").click();
    await expect(page).toHaveURL(/\/catalog$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(/Services/);
  });

  test("no horizontal overflow on any app page", async ({ page }) => {
    for (const path of APP_PAGES) {
      await page.goto(path);
      await expect(page.locator("main")).toBeVisible();
      expect(await overflow(page), path).toBeLessThanOrEqual(0);
    }
  });

  test("last page content is not hidden by the bottom bar", async ({ page }) => {
    for (const [path, id] of [["/bookings/new", "booking-save"], ["/gigs/new", "gig-save"], ["/settings", "settings-save"]] as const) {
      await page.goto(path);
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      const save = (await page.getByTestId(id).boundingBox())!;
      const nav = (await bottom(page).boundingBox())!;
      expect(save.y + save.height, path).toBeLessThanOrEqual(nav.y + 1);
    }
  });
});

test.describe("breakpoints", () => {
  test("1280px: top bar with 7 links (incl. Quotes and Services), no bottom bar, no More", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/earnings");
    await expect(top(page)).toBeVisible();
    await expect(top(page).getByRole("link")).toHaveText(["Home", "Bookings", "Earnings", "Invoices", "Quotes", "Clients", "Services"]);
    await expect(top(page).getByRole("link", { name: "Earnings" })).toHaveAttribute("aria-current", "page");
    await expect(top(page).getByRole("link", { name: "Home" })).not.toHaveAttribute("aria-current", "page");
    await expect(bottom(page)).toBeHidden();
    await expect(page.getByTestId("nav-more")).toHaveCount(0);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    // desktop shows the Ask label next to its icon; the gear sits on the right
    await expect(ask(page).getByText("Ask", { exact: true })).toBeVisible();
    await expect(gear(page)).toBeVisible();
    await top(page).getByRole("link", { name: "Bookings" }).click();
    await expect(page).toHaveURL(/\/bookings$/);
    await expect(top(page).getByRole("link", { name: "Bookings" })).toHaveAttribute("aria-current", "page");
    await page.goto("/");
    await expect(top(page).getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("button", { name: "Log out" })).toHaveCount(0); // moved to Settings
  });

  test("1280px: Invoices and Quotes are separate top-bar entries and highlight independently", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/quotes");
    await expect(top(page).getByRole("link", { name: "Quotes" })).toHaveAttribute("aria-current", "page");
    await expect(top(page).getByRole("link", { name: "Invoices" })).not.toHaveAttribute("aria-current", "page");
    await page.goto("/invoices");
    await expect(top(page).getByRole("link", { name: "Invoices" })).toHaveAttribute("aria-current", "page");
    await expect(top(page).getByRole("link", { name: "Quotes" })).not.toHaveAttribute("aria-current", "page");
    await page.goto("/catalog");
    await expect(top(page).getByRole("link", { name: "Services" })).toHaveAttribute("aria-current", "page");
  });

  test("1024px (lg): top bar already shows with Ask + gear, no overflow in the header", async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.goto("/");
    await expect(top(page)).toBeVisible();
    await expect(bottom(page)).toBeHidden();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    const links = await top(page).getByRole("link").all();
    expect(links).toHaveLength(7);
    for (const l of links) { const b = (await l.boundingBox())!; expect(b.x + b.width).toBeLessThanOrEqual(1024); }
    await expect(ask(page)).toBeInViewport({ ratio: 1 });
    await expect(gear(page)).toBeInViewport({ ratio: 1 });
    // the nav must not run into the Ask button
    const lastLink = (await links[links.length - 1].boundingBox())!;
    const askBox = (await ask(page).boundingBox())!;
    expect(lastLink.x + lastLink.width).toBeLessThanOrEqual(askBox.x);
  });

  test("1023px: bottom bar", async ({ page }) => {
    await page.setViewportSize({ width: 1023, height: 768 });
    await page.goto("/");
    await expect(bottom(page)).toBeVisible();
    await expect(top(page)).toBeHidden();
    await expect(bottom(page).getByRole("link")).toHaveCount(5);
    await expect(ask(page).getByText("Ask", { exact: true })).toBeHidden();
  });

  test("800px (tablet): bottom bar, top bar hidden, content not covered", async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 900 });
    await page.goto("/gigs/new");
    await hideDevOverlay(page);
    await expect(bottom(page)).toBeVisible();
    await expect(top(page)).toBeHidden();
    await expect(bottom(page).getByRole("link")).toHaveText(TABS);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const save = (await page.getByTestId("gig-save").boundingBox())!;
    const nav = (await bottom(page).boundingBox())!;
    expect(save.y + save.height).toBeLessThanOrEqual(nav.y + 1);
    await gear(page).click();
    await expect(page).toHaveURL(/\/settings$/);
  });

  test("resizing from phone to desktop swaps the bottom bar for the top bar", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/clients");
    await expect(bottom(page)).toBeVisible();
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(bottom(page)).toBeHidden();
    await expect(top(page)).toBeVisible();
  });
});
