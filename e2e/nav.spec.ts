import { test, expect, type Page } from "@playwright/test";

const hideDevOverlay = (p: Page) => p.addStyleTag({ content: "nextjs-portal{display:none!important}" });
const overflow = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const more = (p: Page) => p.getByTestId("nav-more");
const sheet = (p: Page) => p.getByTestId("nav-more-sheet");
const bottom = (p: Page) => p.locator("nav.fixed");
const top = (p: Page) => p.locator("header nav");
const focusedTestId = (p: Page) => p.evaluate(() => document.activeElement?.getAttribute("data-testid") ?? document.activeElement?.textContent?.trim() ?? "");

test.describe("More sheet (390px)", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test.beforeEach(async ({ page }) => {
    await page.goto("/invoices");
    await hideDevOverlay(page);
  });

  test("bottom bar: 4 tabs + More, top bar hidden", async ({ page }) => {
    await expect(bottom(page)).toBeVisible();
    await expect(top(page)).toBeHidden();
    await expect(bottom(page).getByRole("link")).toHaveText(["Home", "Bookings", "Invoices", "Clients"]);
    await expect(more(page)).toBeVisible();
    await expect(more(page)).toHaveText("More");
    await expect(more(page)).toHaveAttribute("aria-expanded", "false");
    await expect(sheet(page)).toHaveCount(0);
    for (const el of [...(await bottom(page).getByRole("link").all()), more(page)]) {
      const b = (await el.boundingBox())!;
      expect(b.height).toBeGreaterThanOrEqual(44);
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(390.5);
    }
  });

  test("opens with Quotes, Services, Gigs, Settings and Log out; moves focus into the sheet", async ({ page }) => {
    await more(page).click();
    await expect(sheet(page)).toBeVisible();
    await expect(sheet(page)).toHaveAttribute("role", "dialog");
    await expect(sheet(page)).toHaveAttribute("aria-modal", "true");
    await expect(more(page)).toHaveAttribute("aria-expanded", "true");
    await expect(sheet(page).getByRole("link")).toHaveText([/Quotes/, /Services/, /Gigs/, /Settings/]);
    await expect(page.getByTestId("nav-more-logout")).toBeVisible();
    await expect(page.getByTestId("nav-more-logout")).toHaveText(/Log out/);
    await expect.poll(() => focusedTestId(page)).toBe("Close"); // first focusable element: the Close button
    const b = (await sheet(page).boundingBox())!;
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width).toBeLessThanOrEqual(390.5);
    expect(b.y + b.height).toBeLessThanOrEqual(844.5);
    for (const l of await sheet(page).getByRole("link").all()) expect((await l.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });

  test("Escape closes and focus returns to More", async ({ page }) => {
    await more(page).click();
    await expect(sheet(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet(page)).toHaveCount(0);
    await expect(more(page)).toBeFocused();
    await expect(more(page)).toHaveAttribute("aria-expanded", "false");
    // reopen works and Escape again works
    await more(page).click();
    await expect(sheet(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet(page)).toHaveCount(0);
  });

  test("backdrop tap closes and focus returns to More", async ({ page }) => {
    await more(page).click();
    await expect(sheet(page)).toBeVisible();
    await page.mouse.click(195, 80); // above the sheet
    await expect(sheet(page)).toHaveCount(0);
    await expect(more(page)).toBeFocused();
    expect(page.url()).toMatch(/\/invoices$/); // the backdrop tap must not click through to the page
  });

  test("Close button closes and focus returns to More", async ({ page }) => {
    await more(page).click();
    await sheet(page).getByRole("button", { name: "Close" }).click();
    await expect(sheet(page)).toHaveCount(0);
    await expect(more(page)).toBeFocused();
  });

  test("Tab key is trapped inside the sheet (forward and backward)", async ({ page }) => {
    await more(page).click();
    await expect.poll(() => focusedTestId(page)).toBe("Close");
    await page.keyboard.press("Shift+Tab");
    await expect.poll(() => focusedTestId(page)).toBe("nav-more-logout");
    await page.keyboard.press("Tab");
    await expect.poll(() => focusedTestId(page)).toBe("Close");
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press("Tab");
      expect(await sheet(page).evaluate((s) => s.contains(document.activeElement))).toBe(true);
    }
  });

  for (const [id, url, h1] of [
    ["quotes", /\/quotes$/, "Quotes"], ["services", /\/catalog$/, /Services/], ["gigs", /\/gigs$/, /Freelance jobs/], ["settings", /\/settings$/, "Settings"],
  ] as const) {
    test(`More > ${id} navigates and closes the sheet`, async ({ page }) => {
      await more(page).click();
      await page.getByTestId(`nav-more-${id}`).click();
      await expect(page).toHaveURL(url);
      await expect(page.getByRole("heading", { level: 1 })).toContainText(h1);
      await expect(sheet(page)).toHaveCount(0);
      await hideDevOverlay(page);
      // More shows as active while on one of its pages, and the entry is marked current
      await expect(more(page)).toHaveClass(/text-amber/);
      await more(page).click();
      await expect(page.getByTestId(`nav-more-${id}`)).toHaveAttribute("aria-current", "page");
      await page.keyboard.press("Escape");
    });
  }

  test("More is not highlighted on primary pages", async ({ page }) => {
    await expect(more(page)).not.toHaveClass(/text-amber/);
    await expect(bottom(page).getByRole("link", { name: "Invoices" })).toHaveAttribute("aria-current", "page");
  });

  test("sheet closes by itself when the route changes (browser back)", async ({ page }) => {
    await page.goto("/gigs");
    await hideDevOverlay(page);
    await more(page).click();
    await expect(sheet(page)).toBeVisible();
    await page.goBack();
    await expect(sheet(page)).toHaveCount(0);
  });

  test("Log out from the sheet ends the session", async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, storageState: { cookies: [], origins: [] } });
    const page = await ctx.newPage();
    await page.goto("/login");
    await page.getByLabel("Email").fill("owner@darkroom.test");
    await page.getByLabel("Password").fill("develop-1234");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).not.toHaveURL(/\/login/);
    await hideDevOverlay(page);
    await more(page).click();
    await page.getByTestId("nav-more-logout").click();
    await expect(page).toHaveURL(/\/login/);
    await page.goto("/clients");
    await expect(page).toHaveURL(/\/login/);
    await ctx.close();
  });

  test("no horizontal overflow on app pages, with the sheet open and closed", async ({ page }) => {
    for (const path of ["/", "/bookings", "/bookings/new", "/invoices", "/quotes", "/clients", "/catalog", "/catalog?manage=1", "/gigs", "/gigs/new", "/settings"]) {
      await page.goto(path);
      await expect(page.locator("main")).toBeVisible();
      expect(await overflow(page), `closed ${path}`).toBeLessThanOrEqual(0);
    }
    await page.goto("/gigs");
    await hideDevOverlay(page);
    await more(page).click();
    await expect(sheet(page)).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });

  test("last page content is not hidden by the bottom bar", async ({ page }) => {
    await page.goto("/bookings/new");
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const save = (await page.getByTestId("booking-save").boundingBox())!;
    const nav = (await bottom(page).boundingBox())!;
    expect(save.y + save.height).toBeLessThanOrEqual(nav.y + 1);
  });
});

test.describe("breakpoints", () => {
  test("1280px: top bar with all 8 links, no bottom bar, no More", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/gigs");
    await expect(top(page)).toBeVisible();
    await expect(top(page).getByRole("link")).toHaveText(["Home", "Bookings", "Invoices", "Quotes", "Clients", "Services", "Gigs", "Settings"]);
    await expect(top(page).getByRole("link", { name: "Gigs" })).toHaveAttribute("aria-current", "page");
    await expect(top(page).getByRole("link", { name: "Home" })).not.toHaveAttribute("aria-current", "page");
    await expect(bottom(page)).toBeHidden();
    await expect(more(page)).toBeHidden();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await top(page).getByRole("link", { name: "Bookings" }).click();
    await expect(page).toHaveURL(/\/bookings$/);
    await page.goto("/");
    await expect(top(page).getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("button", { name: "Log out" })).toBeVisible();
  });

  test("1024px (lg): top bar already shows, no overflow in the header", async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.goto("/");
    await expect(top(page)).toBeVisible();
    await expect(bottom(page)).toBeHidden();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    const links = await top(page).getByRole("link").all();
    const right = (await top(page).boundingBox())!;
    expect(right.x + right.width).toBeLessThanOrEqual(1024);
    for (const l of links) { const b = (await l.boundingBox())!; expect(b.x + b.width).toBeLessThanOrEqual(1024); }
    await expect(page.getByRole("button", { name: "Log out" })).toBeInViewport();
  });

  test("1023px: bottom bar", async ({ page }) => {
    await page.setViewportSize({ width: 1023, height: 768 });
    await page.goto("/");
    await expect(bottom(page)).toBeVisible();
    await expect(top(page)).toBeHidden();
  });

  test("800px (tablet): bottom bar with More, top bar hidden, content not covered, sheet works", async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 900 });
    await page.goto("/gigs/new");
    await hideDevOverlay(page);
    await expect(bottom(page)).toBeVisible();
    await expect(top(page)).toBeHidden();
    await expect(more(page)).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const save = (await page.getByTestId("gig-save").boundingBox())!;
    const nav = (await bottom(page).boundingBox())!;
    expect(save.y + save.height).toBeLessThanOrEqual(nav.y + 1);
    await more(page).click();
    await expect(sheet(page)).toBeVisible();
    await page.getByTestId("nav-more-settings").click();
    await expect(page).toHaveURL(/\/settings$/);
    // the sheet is a full-width bottom sheet but stays within the viewport
    await hideDevOverlay(page);
    await more(page).click();
    const b = (await sheet(page).boundingBox())!;
    expect(b.x + b.width).toBeLessThanOrEqual(800.5);
    await page.keyboard.press("Escape");
  });

  test("resizing from phone to desktop while the sheet is open hides it", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/clients");
    await hideDevOverlay(page);
    await more(page).click();
    await expect(sheet(page)).toBeVisible();
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(sheet(page)).toBeHidden();
  });
});
