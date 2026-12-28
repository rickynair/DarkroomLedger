import { test, expect } from "@playwright/test";
import { uid } from "./helpers";
import { kl } from "./docs";
import { createBooking, deleteBooking } from "./bk";
import { createGig, deleteGig, gigId } from "./gigs-util";

test.describe("Freelance and Own jobs sections", () => {
  test("switch between the sections; list, button and URL follow", async ({ page }) => {
    await page.goto("/freelance");
    const nav = page.getByTestId("nav-sidebar");
    const own = nav.getByRole("link", { name: "Own jobs" }), free = nav.getByRole("link", { name: "Freelance" });
    await expect(free).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Freelance");
    for (const t of ["gigs-unpaid-total", "gigs-month-total", "gigs-count"]) await expect(page.getByTestId(t), t).toBeVisible();
    await own.click();
    await expect(page).toHaveURL(/\/own$/);
    await expect(own).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Own jobs");
    await expect(page.getByTestId("gigs-unpaid-total")).toHaveCount(0);
    await expect(page.getByTestId("job-new")).toHaveText("New");
    await expect(page.getByTestId("job-new")).toHaveAttribute("aria-label", "New own job");
    await page.getByTestId("job-new").click();
    await expect(page).toHaveURL(/\/own\/new$/);
    await expect(page.getByTestId("form-sheet")).toBeVisible();
    await page.goto("/own");
    await free.click();
    await expect(page).toHaveURL(/\/freelance$/);
    await page.getByTestId("job-new").filter({ visible: true }).click();
    await expect(page).toHaveURL(/\/freelance\/new$/);
    await expect(page.getByTestId("form-sheet")).toBeVisible();
  });

  test("section tabs meet the 44px touch target and fit at 390px", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const path of ["/freelance", "/own"]) {
      await page.goto(path);
      for (const name of ["Freelance", "Own jobs"]) {
        const b = (await page.getByTestId("nav-bottom").getByRole("link", { name }).boundingBox())!;
        expect(b.height).toBeGreaterThanOrEqual(44);
        expect(b.x + b.width).toBeLessThanOrEqual(390.5);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    }
  });

  test("each section lists its own jobs in date order with one status label each", async ({ page }) => {
    const tag = uid("Mix");
    const soon = await createBooking(page, { title: `${tag} own soon`, status: "confirmed", events: [{ date: kl(3) }] });
    const later = await createBooking(page, { title: `${tag} own later`, status: "confirmed", events: [{ date: kl(9) }] });
    await createGig(page, { name: `${tag} gig between`, amount: "100", date: kl(6) });
    await createGig(page, { name: `${tag} gig past`, amount: "100", date: kl(-4) });
    await createGig(page, { name: `${tag} gig soon`, amount: "100", date: kl(2) });
    const gid = await gigId(page, `${tag} gig between`);
    const gpast = await gigId(page, `${tag} gig past`);
    const gsoon = await gigId(page, `${tag} gig soon`);
    const past = await createBooking(page, { title: `${tag} own past`, status: "delivered", events: [{ date: kl(-4) }] });
    const titles = async () => (await page.locator('[data-testid="job-list"] li .font-semibold.break-words').allInnerTexts()).map((t) => t.replace(tag + " ", ""));
    const q = encodeURIComponent(tag);
    await page.goto(`/own?q=${q}`);
    expect(await titles()).toEqual(["own soon", "own later", "own past"]); // upcoming soonest first, then past
    // upcoming is the normal state: said by the tab, with no badge on the card
    await expect(page.getByTestId(`job-status-b${soon}`)).toHaveCount(0);
    await expect(page.getByTestId("own-tab-upcoming")).toContainText("2");
    await expect(page.getByTestId("own-tab-progress")).toContainText("1");
    await expect(page.getByTestId(`job-status-b${past}`)).toHaveText("To invoice"); // shot, delivered, nothing invoiced
    await page.goto(`/freelance?q=${q}`);
    expect(await titles()).toEqual(["gig soon", "gig between", "gig past"]);
    await expect(page.getByTestId(`job-status-g${gid}`)).toHaveText("Upcoming");
    await expect(page.getByTestId(`job-status-g${gpast}`)).toHaveText("Waiting"); // past, unpaid
    await expect(page.getByTestId(`booking-card-${soon}`)).toHaveCount(0);
    for (const [path, shown, hidden] of [["own", `booking-card-${past}`, `booking-card-${soon}`], ["freelance", `gig-card-${gpast}`, `gig-card-${gid}`]]) {
      await page.goto(`/${path}?status=${encodeURIComponent("To invoice")}&q=${q}`);
      await expect(page.getByTestId(shown)).toBeVisible();
      await expect(page.getByTestId(hidden)).toHaveCount(0);
      await page.goto(`/${path}?status=bogus`);
      if (path === "own") {
        await expect(page.getByTestId("own-tab-upcoming")).toHaveAttribute("aria-current", "page");
        await expect(page.getByTestId("jobs-clear")).toHaveCount(0);
      } else await expect(page.getByTestId("freelance-tab-upcoming")).toHaveAttribute("aria-current", "page");
    }
    await page.goto(`/own?q=${q}`);
    await page.getByTestId(`booking-card-${soon}`).click();
    await expect(page).toHaveURL(new RegExp(`/own/${soon}(\\?q=.*)?$`));
    for (const id of [soon, later, past]) await deleteBooking(page, id);
    for (const id of [gid, gpast, gsoon]) await deleteGig(page, id);
  });
});

test.describe("old list URLs redirect", () => {
  test("/bookings, /gigs, /earnings, /invoices, /quotes land on the sections and Money", async ({ page }) => {
    await page.goto("/bookings");
    await expect(page).toHaveURL(/\/own$/);
    await page.goto("/bookings?tab=freelance");
    await expect(page).toHaveURL(/\/freelance$/);
    await page.goto("/bookings?view=board");
    await expect(page).toHaveURL(/\/bookings\/board$/);
    await expect(page.getByTestId("booking-board")).toBeVisible();
    await page.goto("/gigs");
    await expect(page).toHaveURL(/\/freelance$/);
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
    await expect(page).toHaveURL(new RegExp(`/freelance\\?ym=${y}-03$`));
    await expect(page.getByTestId("gigs-ym")).toContainText(`March ${y}`);
    await expect(page.locator('[data-testid^="gig-card-"]').filter({ hasText: `${tag} in` })).toHaveCount(1);
    await expect(page.locator('[data-testid^="gig-card-"]').filter({ hasText: `${tag} out` })).toHaveCount(0);
    for (const n of ["in", "out"]) await deleteGig(page, await gigId(page, `${tag} ${n}`));
  });

  test("junk month/year are dropped, not turned into a broken filter", async ({ page }) => {
    for (const qs of ["month=3", "year=2031", "month=13&year=2031", "month=abc&year=2031", "month=3&year=99999"]) {
      await page.goto(`/gigs?${qs}`);
      await expect(page, qs).toHaveURL(/\/freelance$/);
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
