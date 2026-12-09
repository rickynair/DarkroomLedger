import { test, expect } from "@playwright/test";
import { uid } from "./helpers";
import { kl } from "./docs";
import { createBooking, deleteBooking } from "./bk";
import { createGig, deleteGig, gigId } from "./gigs-util";

test.describe("Jobs: All | Own | Freelance", () => {
  test("switch between the kinds; one list, button and URL follow", async ({ page }) => {
    await page.goto("/jobs");
    const all = page.getByTestId("jobs-kind-all"), own = page.getByTestId("jobs-kind-own"), free = page.getByTestId("jobs-kind-freelance");
    await expect(page.getByRole("tablist", { name: "Job type" })).toBeVisible();
    await expect(all).toHaveText("All");
    await expect(own).toHaveText("Own");
    await expect(free).toHaveText("Freelance");
    await expect(all).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Jobs");
    await expect(page.getByTestId("gigs-unpaid-total")).toHaveCount(0);
    await free.click();
    await expect(page).toHaveURL(/\/jobs\?kind=freelance$/);
    await expect(free).toHaveAttribute("aria-selected", "true");
    for (const t of ["gigs-unpaid-total", "gigs-month-total", "gigs-count"]) await expect(page.getByTestId(t), t).toBeVisible();
    await own.click();
    await expect(page).toHaveURL(/\/jobs\?kind=own$/);
    await expect(own).toHaveAttribute("aria-selected", "true");
    await page.getByTestId("job-new").click();
    await expect(page).toHaveURL(/\/jobs\/new$/);
  });

  test("tabs meet the 44px touch target and fit at 390px", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/jobs");
    for (const id of ["jobs-kind-all", "jobs-kind-own", "jobs-kind-freelance"]) {
      const b = (await page.getByTestId(id).boundingBox())!;
      expect(b.height).toBeGreaterThanOrEqual(44);
      expect(b.x + b.width).toBeLessThanOrEqual(390.5);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });

  test("own and freelance jobs share one list in date order with one status label each", async ({ page }) => {
    const tag = uid("Mix");
    const soon = await createBooking(page, { title: `${tag} own soon`, status: "confirmed", events: [{ date: kl(3) }] });
    const later = await createBooking(page, { title: `${tag} own later`, status: "confirmed", events: [{ date: kl(9) }] });
    await createGig(page, { name: `${tag} gig between`, amount: "100", date: kl(6) });
    const gid = await gigId(page, `${tag} gig between`);
    const past = await createBooking(page, { title: `${tag} own past`, status: "delivered", events: [{ date: kl(-4) }] });
    await page.goto(`/jobs?q=${encodeURIComponent(tag)}`);
    const titles = (await page.locator('[data-testid="job-list"] li .font-semibold.break-words').allInnerTexts()).map((t) => t.replace(tag + " ", ""));
    expect(titles).toEqual(["own soon", "gig between", "own later", "own past"]); // upcoming soonest first, then past
    await expect(page.getByTestId(`job-status-b${soon}`)).toHaveText("Upcoming");
    await expect(page.getByTestId(`job-status-g${gid}`)).toHaveText("Upcoming");
    await expect(page.getByTestId(`job-status-b${past}`)).toHaveText("To invoice"); // shot, delivered, nothing invoiced
    await expect(page.getByTestId(`job-kind-g${gid}`)).toHaveText("Freelance");
    await expect(page.getByTestId(`job-kind-b${soon}`)).toHaveText("Own");
    await page.goto(`/jobs?kind=freelance&q=${encodeURIComponent(tag)}`);
    await expect(page.getByTestId(`gig-card-${gid}`)).toBeVisible();
    await expect(page.getByTestId(`booking-card-${soon}`)).toHaveCount(0);
    await page.goto(`/jobs?status=${encodeURIComponent("To invoice")}&q=${encodeURIComponent(tag)}`);
    await expect(page.getByTestId(`booking-card-${past}`)).toBeVisible();
    await expect(page.getByTestId(`booking-card-${soon}`)).toHaveCount(0);
    await page.goto("/jobs?status=bogus");
    await expect(page.getByTestId("jobs-status-all")).toHaveClass(/border-amber/);
    await page.goto(`/jobs?q=${encodeURIComponent(tag)}`);
    await page.getByTestId(`booking-card-${soon}`).click();
    await expect(page).toHaveURL(new RegExp(`/bookings/${soon}$`));
    for (const id of [soon, later, past]) await deleteBooking(page, id);
    await deleteGig(page, gid);
  });
});

test.describe("old list URLs redirect", () => {
  test("/bookings, /gigs, /earnings, /invoices, /quotes land on Jobs and Money", async ({ page }) => {
    await page.goto("/bookings");
    await expect(page).toHaveURL(/\/jobs\?kind=own$/);
    await page.goto("/bookings?tab=freelance");
    await expect(page).toHaveURL(/\/jobs\?kind=freelance$/);
    await page.goto("/bookings?view=board");
    await expect(page).toHaveURL(/\/bookings\/board$/);
    await expect(page.getByTestId("booking-board")).toBeVisible();
    await page.goto("/gigs");
    await expect(page).toHaveURL(/\/jobs\?kind=freelance$/);
    await page.goto("/earnings?view=year");
    await expect(page).toHaveURL(/\/money\?tab=earnings&view=year$/);
    await page.goto("/invoices?status=Paid&q=zzz");
    await expect(page).toHaveURL(/\/money\?tab=invoices&q=zzz&status=Paid$/);
    await page.goto("/quotes");
    await expect(page).toHaveURL(/\/money\?tab=quotes$/);
  });

  test("old /gigs?month=&year= maps to ym and really filters", async ({ page }) => {
    const tag = uid("Mon");
    const y = new Date().getFullYear() + 6;
    await createGig(page, { name: `${tag} in`, amount: "10", date: `${y}-03-09` });
    await createGig(page, { name: `${tag} out`, amount: "20", date: `${y}-04-09` });
    await page.goto(`/gigs?month=3&year=${y}`);
    await expect(page).toHaveURL(new RegExp(`/jobs\\?kind=freelance&ym=${y}-03$`));
    await expect(page.getByTestId("gigs-ym")).toContainText(`March ${y}`);
    await expect(page.locator('[data-testid^="gig-card-"]').filter({ hasText: `${tag} in` })).toHaveCount(1);
    await expect(page.locator('[data-testid^="gig-card-"]').filter({ hasText: `${tag} out` })).toHaveCount(0);
    for (const n of ["in", "out"]) await deleteGig(page, await gigId(page, `${tag} ${n}`));
  });

  test("junk month/year are dropped, not turned into a broken filter", async ({ page }) => {
    for (const qs of ["month=3", "year=2031", "month=13&year=2031", "month=abc&year=2031", "month=3&year=99999"]) {
      await page.goto(`/gigs?${qs}`);
      await expect(page, qs).toHaveURL(/\/jobs\?kind=freelance$/);
      await expect(page.getByTestId("gigs-ym")).toHaveCount(0);
    }
  });

  test("/gigs/new and /gigs/[id]/edit still exist", async ({ page }) => {
    expect((await page.goto("/gigs/new"))?.status()).toBe(200);
    await expect(page.getByTestId("gig-name")).toBeVisible();
    expect((await page.goto("/gigs/99999999/edit"))?.status()).toBe(404);
  });
});

test.describe("Money: Earnings | Invoices | Quotes", () => {
  test("one page, three tabs; New buttons follow the tab", async ({ page }) => {
    await page.goto("/money");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Money");
    await expect(page.getByTestId("money-tab-earnings")).toHaveAttribute("aria-selected", "true");
    await page.getByTestId("doc-tab-invoice").click();
    await expect(page).toHaveURL(/\/money\?tab=invoices$/);
    await expect(page.getByTestId("doc-new")).toHaveText("New invoice");
    await page.getByTestId("doc-tab-quote").click();
    await expect(page).toHaveURL(/\/money\?tab=quotes$/);
    await expect(page.getByTestId("doc-new")).toHaveText("New quote");
    await page.getByTestId("doc-new").click();
    await expect(page).toHaveURL(/\/quotes\/new$/);
    await page.goto("/money?tab=invoices");
    await page.getByTestId("doc-new").click();
    await expect(page).toHaveURL(/\/invoices\/new$/);
  });

  test("lists only show their own type; status chips differ per type", async ({ page }) => {
    await page.goto("/money?tab=invoices");
    await expect(page.locator('[data-testid^="doc-card-"]').filter({ hasText: /QUO-/ })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Partially Paid", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Accepted", exact: true })).toHaveCount(0);
    await page.goto("/money?tab=quotes");
    await expect(page.locator('[data-testid^="doc-card-"]').filter({ hasText: /INV-/ })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Accepted", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Partially Paid", exact: true })).toHaveCount(0);
  });

  test("tabs are 44px tall and fit at 390px", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const tab of ["earnings", "invoices", "quotes"]) {
      await page.goto(`/money?tab=${tab}`);
      for (const id of ["money-tab-earnings", "doc-tab-invoice", "doc-tab-quote"]) {
        const b = (await page.getByTestId(id).boundingBox())!;
        expect(b.height).toBeGreaterThanOrEqual(44);
        expect(b.x + b.width).toBeLessThanOrEqual(390.5);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    }
  });
});
