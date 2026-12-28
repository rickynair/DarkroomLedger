import { test, expect, type Page } from "@playwright/test";

const hideDevOverlay = (p: Page) => p.addStyleTag({ content: "nextjs-portal{display:none!important}" });
const overflow = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const bottom = (p: Page) => p.getByTestId("nav-bottom");
const side = (p: Page) => p.getByTestId("nav-sidebar");
const gear = (p: Page) => p.getByTestId("settings-gear");
const ask = (p: Page) => p.getByTestId("assistant-open");

const TABS = ["Home", "Freelance", "Own jobs", "Money", "More"];
const TAB_URLS = [new RegExp(`localhost:${process.env.E2E_PORT ?? 3100}/$`), /\/freelance$/, /\/own$/, /\/money$/, /\/more$/];
const APP_PAGES = ["/", "/freelance", "/own", "/jobs/new", "/bookings/new", "/money", "/money?tab=invoices", "/money?tab=quotes", "/clients", "/more", "/catalog", "/gigs/new", "/settings"];

test.describe("mobile bottom bar (390px)", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test.beforeEach(async ({ page }) => {
    await page.goto("/money?tab=invoices");
    await hideDevOverlay(page);
  });

  test("5 tabs Home/Freelance/Own jobs/Money/More, sidebar hidden", async ({ page }) => {
    await expect(bottom(page)).toBeVisible();
    await expect(side(page)).toBeHidden();
    await expect(bottom(page).getByRole("link")).toHaveText(TABS);
    await expect(bottom(page).locator("svg")).toHaveCount(5);
    await expect(bottom(page).getByRole("button")).toHaveCount(0); // More is a page, not a sheet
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

  test("related pages keep their tab highlighted; Services and Settings sit under More", async ({ page }) => {
    const cur = async (path: string) => {
      await page.goto(path);
      return bottom(page).locator("a[aria-current=page]").allInnerTexts().then((a) => a.map((t) => t.trim()));
    };
    expect(await cur("/quotes")).toEqual(["Money"]); // Earnings | Invoices | Quotes share one tab
    expect(await cur("/quotes/new")).toEqual(["Money"]);
    expect(await cur("/invoices/new")).toEqual(["Money"]);
    expect(await cur("/freelance")).toEqual(["Freelance"]);
    expect(await cur("/gigs/new")).toEqual(["Freelance"]); // the freelance job form belongs to Freelance
    expect(await cur("/own")).toEqual(["Own jobs"]);
    expect(await cur("/bookings/new")).toEqual(["Own jobs"]);
    expect(await cur("/clients")).toEqual(["More"]);
    expect(await cur("/earnings?view=year")).toEqual(["Money"]);
    expect(await cur("/catalog")).toEqual(["More"]);
    expect(await cur("/settings")).toEqual(["More"]);
    expect(await cur("/")).toEqual(["Home"]);
  });

  test("header has Ask (icon only) and Settings gear on every page; no Log out in the header", async ({ page }) => {
    for (const path of APP_PAGES) {
      await page.goto(path);
      await hideDevOverlay(page);
      await expect(ask(page), path).toBeVisible();
      await expect(gear(page), path).toBeVisible();
      await expect(ask(page)).toHaveAccessibleName("Ask Darkroom");
      await expect(ask(page).getByText("Ask", { exact: true })).toBeHidden(); // label hidden below md: icon only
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

  test("Settings gear opens Settings; Log out is under Advanced and on the More page", async ({ page }) => {
    await gear(page).click();
    await expect(page).toHaveURL(/\/settings$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Settings");
    await expect(page.getByTestId("settings-logout")).toBeHidden();
    await page.getByTestId("settings-advanced").getByText("Advanced").click();
    await expect(page.getByTestId("settings-logout")).toBeVisible();
    await page.goto("/more");
    await expect(page.getByTestId("more-logout")).toBeVisible();
  });

  test("Ask button opens the assistant dialog and Close dismisses it", async ({ page }) => {
    await ask(page).click();
    await expect(page.getByTestId("assistant-panel")).toBeVisible();
    await expect(page.getByTestId("assistant-panel")).toHaveAttribute("role", "dialog");
    await page.getByTestId("assistant-close").click();
    await expect(page.getByTestId("assistant-panel")).toHaveCount(0);
  });

  test("Services and the rarely used tools are reached from More; Quotes from Money", async ({ page }) => {
    await page.goto("/more");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("More");
    for (const id of ["clients", "services", "settings", "todos", "expenses", "board", "vendors", "terms"]) await expect(page.getByTestId(`more-${id}`), id).toBeVisible();
    await expect(page.locator('[data-testid^="more-"]:not([data-testid="more-logout"])')).toHaveCount(8);
    await page.getByTestId("more-services").click();
    await expect(page).toHaveURL(/\/catalog$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(/Services/);
    await page.goto("/money");
    await page.getByTestId("doc-tab-quote").click();
    await expect(page).toHaveURL(/\/money\?tab=quotes$/);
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
  test("1280px: sidebar with 5 links (Home, Freelance, Own jobs, Money, More), no bottom bar", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/money");
    await expect(side(page)).toBeVisible();
    await expect(side(page).getByRole("link")).toHaveText(TABS);
    await expect(side(page).getByRole("link", { name: "Money" })).toHaveAttribute("aria-current", "page");
    await expect(side(page).getByRole("link", { name: "Home" })).not.toHaveAttribute("aria-current", "page");
    await expect(page.locator("header nav")).toHaveCount(0); // no top nav any more
    await expect(bottom(page)).toBeHidden();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    // desktop shows the Ask label next to its icon; the gear sits on the right
    await expect(ask(page).getByText("Ask", { exact: true })).toBeVisible();
    await expect(gear(page)).toBeVisible();
    for (const [i, label] of TABS.entries()) {
      await side(page).getByRole("link", { name: label }).click();
      await expect(page).toHaveURL(TAB_URLS[i]);
      await expect(side(page).getByRole("link", { name: label })).toHaveAttribute("aria-current", "page");
      await expect(side(page).locator("a[aria-current=page]")).toHaveCount(1);
    }
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Log out" })).toHaveCount(0); // moved to Settings
  });

  test("1280px: Quotes and Invoices highlight Money; Services highlight More", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    for (const path of ["/money?tab=quotes", "/money?tab=invoices", "/quotes/new"]) {
      await page.goto(path);
      await expect(side(page).getByRole("link", { name: "Money" }), path).toHaveAttribute("aria-current", "page");
      for (const other of ["Freelance", "Own jobs"]) await expect(side(page).getByRole("link", { name: other })).not.toHaveAttribute("aria-current", "page");
    }
    await page.goto("/catalog");
    await expect(side(page).getByRole("link", { name: "More" })).toHaveAttribute("aria-current", "page");
  });

  test("768px (md): sidebar already shows with Ask + gear, no overflow in the header", async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto("/");
    await expect(side(page)).toBeVisible();
    await expect(bottom(page)).toBeHidden();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    const links = await side(page).getByRole("link").all();
    expect(links).toHaveLength(5);
    for (const l of links) { const b = (await l.boundingBox())!; expect(b.x + b.width).toBeLessThanOrEqual(768); }
    await expect(ask(page)).toBeInViewport({ ratio: 1 });
    await expect(gear(page)).toBeInViewport({ ratio: 1 });
    // the sidebar must not run into the Ask button or the content
    const nav = (await side(page).boundingBox())!;
    expect(nav.x + nav.width).toBeLessThanOrEqual((await ask(page).boundingBox())!.x);
    expect(nav.x + nav.width).toBeLessThanOrEqual((await page.locator("main").boundingBox())!.x);
  });

  test("767px: bottom bar", async ({ page }) => {
    await page.setViewportSize({ width: 767, height: 768 });
    await page.goto("/");
    await expect(bottom(page)).toBeVisible();
    await expect(side(page)).toBeHidden();
    await expect(bottom(page).getByRole("link")).toHaveCount(5);
    await expect(ask(page).getByText("Ask", { exact: true })).toBeHidden();
  });

  for (const [width, phone] of [[767, true], [800, false]] as const) {
    test(`${width}px: ${phone ? "bottom bar" : "sidebar (tablet)"}, content not covered`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/gigs/new");
      await hideDevOverlay(page);
      await expect(bottom(page)).toBeVisible({ visible: phone });
      await expect(side(page)).toBeVisible({ visible: !phone });
      await expect((phone ? bottom(page) : side(page)).getByRole("link")).toHaveText(TABS);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      const save = (await page.getByTestId("gig-save").boundingBox())!;
      if (phone) expect(save.y + save.height).toBeLessThanOrEqual((await bottom(page).boundingBox())!.y + 1);
      else {
        const nav = (await side(page).boundingBox())!;
        expect(save.x).toBeGreaterThanOrEqual(nav.x + nav.width);
        await expect(page.getByTestId("gig-save")).toBeInViewport({ ratio: 1 });
      }
      await gear(page).click();
      await expect(page).toHaveURL(/\/settings$/);
    });
  }

  test("resizing from phone to desktop swaps the bottom bar for the sidebar", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/clients");
    await expect(bottom(page)).toBeVisible();
    await expect(side(page)).toBeHidden();
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(bottom(page)).toBeHidden();
    await expect(side(page)).toBeVisible();
  });
});
