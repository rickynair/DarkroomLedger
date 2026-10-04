import { test, expect } from "@playwright/test";
import { uid } from "./helpers";
import { kl } from "./docs";
import { createBooking, deleteBooking } from "./bk";
import { createGig, deleteGig, gigId } from "./gigs-util";

test.describe("Bookings: My jobs | Freelance", () => {
  test("switch between the tabs; header button and URL follow", async ({ page }) => {
    await page.goto("/bookings");
    const mine = page.getByTestId("tab-mine"), free = page.getByTestId("tab-freelance");
    await expect(page.getByRole("tablist", { name: "Job type" })).toBeVisible();
    await expect(mine).toHaveText("My jobs");
    await expect(free).toHaveText("Freelance");
    await expect(mine).toHaveAttribute("role", "tab");
    await expect(mine).toHaveAttribute("aria-selected", "true");
    await expect(free).toHaveAttribute("aria-selected", "false");
    await expect(page.getByTestId("booking-new")).toBeVisible();
    await expect(page.getByTestId("gigs-new")).toHaveCount(0);
    await expect(page.getByTestId("booking-search")).toBeVisible();
    await expect(page.getByTestId("gigs-unpaid-total")).toHaveCount(0);

    await free.click();
    await expect(page).toHaveURL(/\/bookings\?tab=freelance$/);
    await expect(free).toHaveAttribute("aria-selected", "true");
    await expect(mine).toHaveAttribute("aria-selected", "false");
    await expect(page.getByTestId("gigs-new")).toBeVisible();
    await expect(page.getByTestId("booking-new")).toHaveCount(0);
    await expect(page.getByTestId("booking-search")).toHaveCount(0);
    for (const t of ["gigs-unpaid-total", "gigs-month-total", "gigs-count", "gigs-chip-all", "gigs-chip-unpaid", "gigs-chip-handover", "gigs-chip-month"])
      await expect(page.getByTestId(t), t).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Bookings");

    await page.getByTestId("gigs-new").click();
    await expect(page).toHaveURL(/\/gigs\/new$/);
    await page.goBack();
    await mine.click();
    await expect(page).toHaveURL(/\/bookings$/);
    await expect(mine).toHaveAttribute("aria-selected", "true");
    await page.getByTestId("booking-new").click();
    await expect(page).toHaveURL(/\/bookings\/new$/);
  });

  test("an unknown tab value falls back to My jobs", async ({ page }) => {
    await page.goto("/bookings?tab=bogus");
    await expect(page.getByTestId("tab-mine")).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("booking-search")).toBeVisible();
  });

  test("tabs are keyboard reachable and meet the 44px touch target", async ({ page }) => {
    await page.goto("/bookings");
    for (const id of ["tab-mine", "tab-freelance"]) {
      const b = (await page.getByTestId(id).boundingBox())!;
      expect(b.height).toBeGreaterThanOrEqual(44);
    }
    await page.getByTestId("tab-freelance").focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/tab=freelance/);
  });

  test("My jobs groups: This week / Later / Finished, with counts; edge dates land in the right group", async ({ page }) => {
    const tag = uid("Grp");
    const ev = (d: string) => [{ label: "Shoot", date: d }];
    const ids = {
      today: await createBooking(page, { title: `${tag} today`, status: "confirmed", events: ev(kl(0)) }),
      day7: await createBooking(page, { title: `${tag} day7`, status: "confirmed", events: ev(kl(7)) }), // last day of "this week"
      day8: await createBooking(page, { title: `${tag} day8`, status: "confirmed", events: ev(kl(8)) }), // first day of "later"
      past: await createBooking(page, { title: `${tag} past`, status: "editing", events: ev(kl(-2)) }), // active but already shot: not "this week"
      nodate: await createBooking(page, { title: `${tag} nodate`, status: "enquiry" }),
      done: await createBooking(page, { title: `${tag} done`, status: "delivered", events: ev(kl(1)) }), // finished beats date
      cancelled: await createBooking(page, { title: `${tag} cancelled`, status: "cancelled", events: ev(kl(2)) }),
    };
    await page.goto(`/bookings?q=${encodeURIComponent(tag)}`);
    const sec = (n: string) => page.locator(`section[aria-label="${n}"]`);
    const inSec = async (n: string, ...keys: (keyof typeof ids)[]) => {
      await expect(sec(n)).toBeVisible();
      await expect(sec(n).locator('[data-testid^="booking-card-"]:not([data-testid*="status"]):not([data-testid*="progress"])')).toHaveCount(keys.length);
      for (const k of keys) await expect(sec(n).getByTestId(`booking-card-${ids[k]}`), `${k} in ${n}`).toBeVisible();
      await expect(sec(n).locator("h2")).toContainText(`· ${keys.length}`);
    };
    await inSec("This week", "today", "day7");
    await inSec("Later", "day8", "past", "nodate");
    await inSec("Finished", "done", "cancelled");
    // order of the groups on the page, and soonest first inside "This week"
    const heads = await page.locator("[data-testid=booking-list] h2").allInnerTexts();
    expect(heads.map((h) => h.split(" ·")[0].toLowerCase())).toEqual(["this week", "later", "finished"]);
    const wk = await sec("This week").locator('[data-testid^="booking-card-"]:not([data-testid*="status"]):not([data-testid*="progress"])').evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")));
    expect(wk).toEqual([`booking-card-${ids.today}`, `booking-card-${ids.day7}`]);
    // a card links to its booking and shows its status
    await expect(page.getByTestId(`booking-card-status-${ids.cancelled}`)).toHaveText("Cancelled");
    await page.getByTestId(`booking-card-${ids.today}`).click();
    await expect(page).toHaveURL(new RegExp(`/bookings/${ids.today}$`));
    // empty groups are not rendered: search narrows to one group
    await page.goto(`/bookings?q=${encodeURIComponent(tag + " done")}`);
    await expect(sec("Finished")).toBeVisible();
    await expect(sec("This week")).toHaveCount(0);
    await expect(sec("Later")).toHaveCount(0);
    for (const id of Object.values(ids)) await deleteBooking(page, id);
  });
});

test.describe("/gigs redirects into Bookings > Freelance", () => {
  test("plain /gigs", async ({ page }) => {
    await page.goto("/gigs");
    await expect(page).toHaveURL(/\/bookings\?tab=freelance$/);
    await expect(page.getByTestId("tab-freelance")).toHaveAttribute("aria-selected", "true");
  });

  test("old ?month=&year= maps to &ym=YYYY-MM and really filters", async ({ page }) => {
    const y = new Date().getFullYear() + 6;
    const tag = uid("Redir");
    await createGig(page, { name: `${tag} in`, amount: "10", date: `${y}-03-09` });
    await createGig(page, { name: `${tag} out`, amount: "20", date: `${y}-04-09` });
    await page.goto(`/gigs?month=3&year=${y}`);
    await expect(page).toHaveURL(new RegExp(`/bookings\\?tab=freelance&ym=${y}-03$`));
    await expect(page.getByTestId("gigs-ym")).toContainText(`March ${y}`);
    await expect(page.locator('[data-testid^="gig-card-"]').filter({ hasText: `${tag} in` })).toHaveCount(1);
    await expect(page.locator('[data-testid^="gig-card-"]').filter({ hasText: `${tag} out` })).toHaveCount(0);
    // single digit and zero-padded months both work; december wraps to the right label
    await page.goto(`/gigs?month=04&year=${y}`);
    await expect(page).toHaveURL(new RegExp(`ym=${y}-04$`));
    await expect(page.locator('[data-testid^="gig-card-"]').filter({ hasText: `${tag} out` })).toHaveCount(1);
    await page.goto("/gigs?month=12&year=2031");
    await expect(page).toHaveURL(/ym=2031-12$/);
    await expect(page.getByTestId("gigs-ym")).toContainText("December 2031");
    await deleteGig(page, await gigId(page, `${tag} in`));
    await deleteGig(page, await gigId(page, `${tag} out`));
  });

  test("incomplete or junk month/year are dropped, not turned into a broken filter", async ({ page }) => {
    for (const qs of ["month=3", "year=2031", "month=13&year=2031", "month=0&year=2031", "month=abc&year=2031", "month=3&year=abc", "month=3&year=99999"]) {
      await page.goto(`/gigs?${qs}`);
      await expect(page, qs).toHaveURL(/\/bookings\?tab=freelance$/);
      await expect(page.getByTestId("gigs-ym")).toHaveCount(0);
    }
  });

  test("/gigs/new and /gigs/[id]/edit still exist", async ({ page }) => {
    expect((await page.goto("/gigs/new"))?.status()).toBe(200);
    await expect(page.getByTestId("gig-name")).toBeVisible();
    expect((await page.goto("/gigs/99999999/edit"))?.status()).toBe(404);
  });
});

test.describe("Invoices | Quotes switch", () => {
  test("both list pages show the switch and move between each other", async ({ page }) => {
    await page.goto("/invoices");
    const inv = page.getByTestId("doc-tab-invoice"), quo = page.getByTestId("doc-tab-quote");
    await expect(page.getByRole("tablist", { name: "Document type" })).toBeVisible();
    await expect(inv).toHaveText("Invoices");
    await expect(quo).toHaveText("Quotes");
    await expect(inv).toHaveAttribute("aria-selected", "true");
    await expect(quo).toHaveAttribute("aria-selected", "false");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Invoices");
    await expect(page.getByTestId("doc-new")).toHaveText("New invoice");

    await quo.click();
    await expect(page).toHaveURL(/\/quotes$/);
    await expect(page.getByTestId("doc-tab-quote")).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("doc-tab-invoice")).toHaveAttribute("aria-selected", "false");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Quotes");
    await expect(page.getByTestId("doc-new")).toHaveText("New quote");
    await page.getByTestId("doc-new").click();
    await expect(page).toHaveURL(/\/quotes\/new$/);

    await page.goto("/quotes");
    await page.getByTestId("doc-tab-invoice").click();
    await expect(page).toHaveURL(/\/invoices$/);
    await expect(page.getByTestId("doc-tab-invoice")).toHaveAttribute("aria-selected", "true");
    await page.getByTestId("doc-new").click();
    await expect(page).toHaveURL(/\/invoices\/new$/);
  });

  test("lists only show their own type; status chips differ per type", async ({ page }) => {
    await page.goto("/invoices");
    await expect(page.locator('[data-testid^="doc-card-"]').filter({ hasText: /QUO-/ })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Partially Paid", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Accepted", exact: true })).toHaveCount(0);
    await page.goto("/quotes");
    await expect(page.locator('[data-testid^="doc-card-"]').filter({ hasText: /INV-/ })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Accepted", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Converted", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Partially Paid", exact: true })).toHaveCount(0);
  });

  test("tabs are 44px tall and fit at 390px", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const path of ["/invoices", "/quotes"]) {
      await page.goto(path);
      for (const id of ["doc-tab-invoice", "doc-tab-quote"]) {
        const b = (await page.getByTestId(id).boundingBox())!;
        expect(b.height).toBeGreaterThanOrEqual(44);
        expect(b.x + b.width).toBeLessThanOrEqual(390.5);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    }
  });
});
