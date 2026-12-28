import { test, expect } from "@playwright/test";
import { uid } from "./helpers";
import { createClient, deleteDoc, fillItem, hydrated, kl, openNewDoc, quickInvoice } from "./docs";
import { createBooking, deleteBooking } from "./bk";
import { sql } from "./dbx";

const PAGES = ["/", "/clients", "/clients/new", "/clients/new?kind=freelance", "/clients?kind=freelance", "/catalog", "/catalog/terms", "/settings", "/earnings", "/earnings?view=year", "/own", "/freelance", "/gigs/new", "/more", "/money"];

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
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, storageState: { cookies: [], origins: [] } });
    const page = await ctx.newPage();
    await page.goto(`http://localhost:${process.env.E2E_PORT ?? 3100}/login`);
    await expect(page.getByRole("heading", { name: "Darkroom Ledger" })).toBeVisible();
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

  test("bottom nav visible, sidebar hidden, nav links work", async ({ page }) => {
    await page.goto("/clients");
    const bottom = page.getByTestId("nav-bottom");
    await expect(bottom).toBeVisible();
    await expect(page.getByTestId("nav-sidebar")).toBeHidden();
    for (const [label, url] of [["Freelance", /\/freelance$/], ["Own jobs", /\/own$/], ["Money", /\/money$/], ["More", /\/more$/]] as const) {
      await bottom.getByRole("link", { name: label }).click();
      await expect(page).toHaveURL(url);
      await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
    }
    // Clients now sits under More
    await page.getByTestId("more-clients").click();
    await expect(page).toHaveURL(/\/clients$/);
    // nav items are tappable (>= 44px high) and within viewport
    for (const a of await bottom.getByRole("link").all()) {
      const b = await a.boundingBox();
      expect(b!.height).toBeGreaterThanOrEqual(44);
      expect(b!.x + b!.width).toBeLessThanOrEqual(390.5);
    }
  });

  test("nav does not cover last content (bottom padding) and logout reachable", async ({ page }) => {
    await page.goto("/settings?advanced=1");
    await page.getByTestId("settings-save").scrollIntoViewIfNeeded();
    const save = await page.getByTestId("settings-save").boundingBox();
    const nav = await page.getByTestId("nav-bottom").boundingBox();
    expect(save!.y + save!.height).toBeLessThanOrEqual(nav!.y + 1);
    await page.getByTestId("settings-logout").scrollIntoViewIfNeeded();
    await expect(page.getByRole("button", { name: "Log out", exact: true })).toBeVisible();
  });

  test("client chooser cards and kind tabs have big tap targets", async ({ page }) => {
    await page.goto("/clients/new");
    for (const id of ["kind-own", "kind-freelance"]) {
      const b = await page.getByTestId(id).boundingBox();
      expect(b!.height).toBeGreaterThanOrEqual(88);
      expect(b!.width).toBeGreaterThanOrEqual(300);
    }
    await page.goto("/clients");
    for (const id of ["clients-tab-own", "clients-tab-freelance"]) {
      const b = await page.getByTestId(id).boundingBox();
      expect(b!.height).toBeGreaterThanOrEqual(44);
    }
    await page.getByTestId("clients-tab-freelance").click();
    await expect(page).toHaveURL(/kind=freelance/);
    await expect(page.getByTestId("clients-tab-freelance")).toHaveAttribute("aria-selected", "true");
  });

  test("touch targets on clients list/forms >= 40px", async ({ page }) => {
    await page.goto("/clients/new?kind=own");
    for (const id of ["client-name", "client-save"]) {
      const b = await page.getByTestId(id).boundingBox();
      expect(b!.height).toBeGreaterThanOrEqual(40);
    }
  });
});

test.describe("desktop-layout nav at 1280", () => {
  test.use({ viewport: { width: 1280, height: 800 } });
  test("sidebar visible, bottom nav hidden", async ({ page }) => {
    await page.goto("/clients");
    await expect(page.getByTestId("nav-sidebar")).toBeVisible();
    await expect(page.getByTestId("nav-bottom")).toBeHidden();
  });
});

test.describe("mobile 390px core flows", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test.describe.configure({ mode: "serial" });
  let invId = 0;
  const overflow = (page: import("@playwright/test").Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

  test("setup invoice", async ({ page }) => {
    const c = await createClient(page, { name: uid("Mob"), name2: "Phone" });
    const inv = await quickInvoice(page, {
      client: c.label, rate: 1500, preset: true, send: true, category: "Wedding Photography",
      events: [{ label: "Wedding day", date: kl(25), start: "09:00", end: "18:00", venue: "A fairly long venue name for the Grand Ballroom, Kuala Lumpur City Centre" }],
    });
    invId = inv.id;
  });

  for (const path of ["/invoices", "/invoices/new", "/quotes", "/quotes/new"]) {
    test(`no horizontal overflow on ${path}`, async ({ page }) => {
      await page.goto(path);
      await expect(page.locator("main")).toBeVisible();
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    });
  }

  test("no horizontal overflow on invoice detail, edit and stage pages", async ({ page }) => {
    await page.goto(`/invoices/${invId}`);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await page.goto(`/invoices/${invId}/edit`);
    await hydrated(page);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });

  test("new invoice form with chips, stages and events expanded has no overflow", async ({ page }) => {
    await openNewDoc(page, "invoice", { category: "Wedding Photography" });
    await page.getByTestId("doc-add-event").click();
    await page.getByTestId("doc-add-item").click();
    await page.getByTestId("stage-preset").click();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });

  test("sticky action bar does not hide fields and the Save button is reachable", async ({ page }) => {
    await openNewDoc(page, "invoice");
    const bar = page.locator(".action-bar");
    await expect(bar).toBeVisible();
    // 1) bar sits above the bottom nav, not under it
    const nav = (await page.getByTestId("nav-bottom").boundingBox())!;
    const b0 = (await bar.boundingBox())!;
    expect(b0.y + b0.height).toBeLessThanOrEqual(nav.y + 1);
    // 2) a field focused by keyboard/programmatically from the top is not left under the bar
    for (const id of ["doc-notes", "doc-terms", "doc-tax-rate", "stage-preset"]) {
      await page.evaluate(() => window.scrollTo(0, 0));
      if (id === "doc-tax-rate") await page.getByTestId("doc-tax-toggle").check();
      await page.getByTestId(id).focus();
      await page.waitForTimeout(150);
      const f = (await page.getByTestId(id).boundingBox())!;
      const barBox = (await bar.boundingBox())!;
      const bottomOfField = f.y + f.height;
      expect(bottomOfField, `${id} is hidden behind the action bar`).toBeLessThanOrEqual(barBox.y + 2);
    }
    // 3) at the very bottom, last field is fully above the bar
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const t = (await page.getByTestId("doc-terms").boundingBox())!;
    const bb = (await bar.boundingBox())!;
    expect(t.y + t.height).toBeLessThanOrEqual(bb.y + 1);
    await expect(page.getByTestId("doc-save")).toBeInViewport();
  });

  test("nav labels: Home instead of Dashboard, 5 tabs (Home, Freelance, Own jobs, Money, More), all destinations reachable", async ({ page }) => {
    await page.goto("/money?tab=invoices");
    const hideDev = () => page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
    await hideDev();
    const bottom = page.getByTestId("nav-bottom");
    await expect(bottom.getByText("Home", { exact: true })).toBeVisible();
    await expect(bottom.getByText("Dashboard", { exact: true })).toHaveCount(0);
    await expect(bottom.locator("svg")).toHaveCount(5);
    await expect(bottom.getByRole("link")).toHaveText(["Home", "Freelance", "Own jobs", "Money", "More"]);
    for (const [label, url] of [["Freelance", /\/freelance$/], ["Own jobs", /\/own$/], ["Money", /\/money$/], ["More", /\/more$/], ["Home", new RegExp(`localhost:${process.env.E2E_PORT ?? 3100}/$`)]] as const) {
      await bottom.getByRole("link", { name: label }).click();
      await expect(page).toHaveURL(url);
      await hideDev();
      await expect(bottom.getByRole("link", { name: label })).toHaveAttribute("aria-current", "page");
    }
    // Clients and Services are under More, Settings on the header gear
    await page.goto("/more");
    await page.getByTestId("more-clients").click();
    await expect(page).toHaveURL(/\/clients$/);
    await page.goto("/more");
    await page.getByTestId("more-services").click();
    await expect(page).toHaveURL(/\/catalog$/);
    await page.getByTestId("settings-gear").click();
    await expect(page).toHaveURL(/\/settings$/);
  });

  test("payment form usable on mobile", async ({ page }) => {
    await page.goto(`/invoices/${invId}`);
    await page.getByTestId("payment-amount").scrollIntoViewIfNeeded();
    for (const id of ["payment-amount", "payment-save"]) {
      await page.getByTestId(id).scrollIntoViewIfNeeded();
      const b = (await page.getByTestId(id).boundingBox())!;
      const nav = (await page.getByTestId("nav-bottom").boundingBox())!;
      expect(b.y + b.height).toBeLessThanOrEqual(nav.y + 1);
    }
  });

  test("cleanup", async ({ page }) => { void deleteDoc; void fillItem; });
});

// Separate (non-serial) so a failure here does not hide the other checks above.
test.describe("mobile home", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test("no horizontal overflow on / with an overdue invoice, a late booking and a big amount", async ({ page }) => {
    const c = await createClient(page, { name: "Muhammad Aiman bin Abdullah " + Date.now(), name2: "Nur Aisyah binti Rahman" });
    const inv = await quickInvoice(page, { client: c.label, rate: 987654.32 });
    await page.getByTestId("doc-edit").click();
    await hydrated(page);
    await page.getByTestId("doc-issue-date").fill("2000-01-01");
    await page.getByTestId("doc-due-date").fill("2000-01-02");
    await page.getByTestId("doc-save").click();
    await page.waitForURL(new RegExp(`/invoices/${inv.id}$`));
    await page.getByTestId("doc-mark-sent").click();
    await expect(page.getByTestId("doc-status")).toHaveText("Overdue");
    const bk = await createBooking(page, { title: "Late mobile " + Date.now(), status: "editing", dueDate: kl(-2) });
    await page.goto("/");
    // on a phone Needs you shows the two most urgent; "Show all (n)" opens the rest
    await expect(page.getByTestId("home-needs")).toContainText(/Needs you \(\d+\)/);
    await expect(page.locator('[data-testid="home-needs"] li:visible')).toHaveCount(2);
    const more = page.getByTestId("needs-show-all");
    if (await more.count()) await more.click(); // only there with more than two rows
    await expect(page.getByTestId(`need-inv-${inv.id}`)).toBeVisible();
    await expect(page.getByTestId("need-deliveries")).toBeVisible();
    const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(o).toBeLessThanOrEqual(0);
    // every needs-you row stays inside the viewport and is comfortably tappable; the quick actions are not hidden behind the bar
    for (const el of await page.locator('[data-testid^="need-"]').all()) {
      const b = (await el.boundingBox())!;
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(390.5);
      expect(b.height).toBeGreaterThanOrEqual(44);
    }
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const btn = (await page.getByTestId("new-invoice").boundingBox())!;
    const nav = (await page.getByTestId("nav-bottom").boundingBox())!;
    expect(btn.y + btn.height).toBeLessThanOrEqual(nav.y + 1);
    await deleteBooking(page, bk);
    await sql("delete from documents where id = $1", [inv.id]); // sent invoices cannot be deleted in the UI; keep shared data tidy
  });
});
