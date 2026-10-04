import { test, expect, type Page } from "@playwright/test";
import { uid } from "./helpers";
import { fmt, kl, parseRm } from "./docs";

type G = {
  name: string; owner?: string; contact?: string; date?: string; time?: string; location?: string; role?: string; amount?: string;
  paid?: boolean; paidDate?: string; handover?: string; next?: string; due?: string; dueTime?: string; notes?: string;
};

async function fillGig(page: Page, g: G) {
  await page.getByTestId("gig-name").fill(g.name);
  if (g.owner !== undefined) await page.getByTestId("gig-owner").fill(g.owner);
  if (g.contact !== undefined) await page.getByTestId("gig-contact").fill(g.contact);
  if (g.date !== undefined) await page.getByTestId("gig-date").fill(g.date);
  if (g.time !== undefined) await page.getByTestId("gig-time").selectOption(g.time);
  if (g.location !== undefined) await page.getByTestId("gig-location").fill(g.location);
  if (g.role) await page.getByTestId("gig-role").selectOption(g.role);
  if (g.amount !== undefined) await page.getByTestId("gig-amount").fill(g.amount);
  if (g.paid !== undefined) await page.getByTestId("gig-paid").setChecked(g.paid);
  if (g.paidDate) await page.getByTestId("gig-paid-date").fill(g.paidDate);
  if (g.handover) await page.getByTestId("gig-handover").selectOption(g.handover);
  if (g.next !== undefined) await page.getByTestId("gig-next-action").fill(g.next);
  if (g.due !== undefined) await page.getByTestId("gig-due-date").fill(g.due);
  if (g.dueTime !== undefined) await page.getByTestId("gig-due-time").selectOption(g.dueTime);
  if (g.notes !== undefined) await page.getByTestId("gig-notes").fill(g.notes);
}

/**
 * KNOWN APP BUG (see "unpaid job can be saved without workaround"): when Paid is unticked the paid_date input is not
 * rendered, so the form posts no paid_date and the server rejects it with "Invalid input". Other tests inject the
 * missing empty field so they can still exercise the rest of the module.
 */
async function submit(page: Page) {
  // wait for any previous submission to finish: the Save button is disabled while pending
  await expect(page.getByTestId("gig-save")).toBeEnabled();
  await page.locator("main form").first().evaluate((f: HTMLFormElement) => {
    if (!f.querySelector("[name=paid_date]")) {
      const i = document.createElement("input");
      i.type = "hidden"; i.name = "paid_date"; i.value = "";
      f.appendChild(i);
    }
  });
  await page.getByTestId("gig-save").click();
}

/** React must be hydrated before typing into this controlled form. */
async function openNewGig(page: Page) {
  await page.goto("/gigs/new");
  await page.waitForFunction(() => {
    const el = document.querySelector("[data-testid=gig-name]");
    return !!el && Object.keys(el).some((k) => k.startsWith("__reactProps"));
  });
}

async function createGig(page: Page, g: G) {
  await openNewGig(page);
  await fillGig(page, g);
  await submit(page);
  await expect(page).toHaveURL(/\/gigs\?saved=1/);
  await expect(page.getByTestId("gigs-saved")).toBeVisible();
}

async function gigId(page: Page, name: string, qs = "") {
  await page.goto(`/gigs${qs}`);
  const row = page.locator('tr[data-testid^="gig-row-"]').filter({ hasText: name });
  await expect(row).toHaveCount(1);
  return Number((await row.getAttribute("data-testid"))!.replace("gig-row-", ""));
}

async function deleteGig(page: Page, id: number) {
  await page.goto(`/gigs/${id}/edit`);
  await page.getByTestId("gig-delete").click();
  await expect(page).toHaveURL(/\/gigs\?deleted=1/);
}

async function totals(page: Page, qs = "") {
  await page.goto(`/gigs${qs}`);
  return {
    total: parseRm(await page.getByTestId("gigs-total").innerText()),
    paid: parseRm(await page.getByTestId("gigs-paid-total").innerText()),
    unpaid: parseRm(await page.getByTestId("gigs-unpaid-total").innerText()),
    count: Number((await page.getByTestId("gigs-total").locator("xpath=following-sibling::div").innerText()).match(/(\d+) job/)![1]),
  };
}

const names = (page: Page) => page.locator('tr[data-testid^="gig-row-"] td:nth-child(2) .font-semibold').allInnerTexts();


test("create, edit and delete a job with every field", async ({ page }) => {
  const name = uid("Gig Wedding");
  await createGig(page, {
    name, owner: "Mr Lim Studio", contact: "012-3456789", date: kl(15), time: "PM", location: "Ipoh Convention Hall",
    role: "2nd Shooter", amount: "800.50", handover: "Incomplete", next: "Send previews", due: kl(20), dueTime: "AM", notes: "Bring 2 flashes",
  });
  const id = await gigId(page, name);
  const row = page.getByTestId(`gig-row-${id}`);
  await expect(row).toContainText("Mr Lim Studio");
  await expect(row).toContainText("2nd Shooter");
  await expect(row).toContainText("Ipoh Convention Hall");
  await expect(row).toContainText("RM 800.50");
  await expect(row).toContainText("Unpaid");
  await expect(row).toContainText("Photos Incomplete");
  await expect(row).toContainText("Send previews");
  await expect(row).toContainText("PM");
  // edit round-trip
  await page.getByTestId(`gig-edit-${id}`).click();
  await expect(page).toHaveURL(new RegExp(`/gigs/${id}/edit$`));
  await expect(page.getByTestId("gig-name")).toHaveValue(name);
  await expect(page.getByTestId("gig-owner")).toHaveValue("Mr Lim Studio");
  await expect(page.getByTestId("gig-contact")).toHaveValue("012-3456789");
  await expect(page.getByTestId("gig-date")).toHaveValue(kl(15));
  await expect(page.getByTestId("gig-time")).toHaveValue("PM");
  await expect(page.getByTestId("gig-role")).toHaveValue("2nd Shooter");
  await expect(page.getByTestId("gig-amount")).toHaveValue("800.50");
  await expect(page.getByTestId("gig-due-time")).toHaveValue("AM");
  await expect(page.getByTestId("gig-notes")).toHaveValue("Bring 2 flashes");
  await expect(page.getByTestId("gig-paid-date")).toHaveCount(0);
  await page.waitForFunction(() => Object.keys(document.querySelector("[data-testid=gig-name]")!).some((k) => k.startsWith("__reactProps")));
  await page.getByTestId("gig-name").fill(name + " v2");
  await page.getByTestId("gig-role").selectOption("Main");
  await page.getByTestId("gig-handover").selectOption("Complete");
  await page.getByTestId("gig-amount").fill("900");
  await submit(page);
  await expect(page.getByTestId("gigs-saved")).toBeVisible();
  const row2 = page.getByTestId(`gig-row-${id}`);
  await expect(row2).toContainText(name + " v2");
  await expect(row2).toContainText("RM 900.00");
  await expect(row2).toContainText("Photos Complete");
  await expect(row2).toContainText("Main");
  await deleteGig(page, id);
  await expect(page.getByText(name + " v2")).toHaveCount(0);
  expect((await page.goto(`/gigs/${id}/edit`))?.status()).toBe(404);
});

test("totals: total, paid and unpaid follow the jobs (deltas)", async ({ page }) => {
  const base = await totals(page);
  const n1 = uid("Tot1"), n2 = uid("Tot2");
  await createGig(page, { name: n1, amount: "800", date: kl(30) });
  await createGig(page, { name: n2, amount: "500.50", paid: true, date: kl(31) });
  const t = await totals(page);
  expect(t.total).toBeCloseTo(base.total + 1300.5, 2);
  expect(t.paid).toBeCloseTo(base.paid + 500.5, 2);
  expect(t.unpaid).toBeCloseTo(base.unpaid + 800, 2);
  expect(t.count).toBe(base.count + 2);
  await expect(page.getByTestId("gigs-total")).toHaveText(fmt(t.total));
  await deleteGig(page, await gigId(page, n1));
  await deleteGig(page, await gigId(page, n2));
  const end = await totals(page);
  expect(end.total).toBeCloseTo(base.total, 2);
  expect(end.count).toBe(base.count);
});

test("month / year filters, totals per filter, clear, empty state", async ({ page }) => {
  const tag = uid("Filt");
  const y = new Date().getFullYear() + 5;
  const mk = (s: string, d: string | undefined, amt: string, paid = false) => ({ name: `${tag} ${s}`, date: d, amount: amt, paid });
  const b31 = await totals(page, `?year=${y}&month=3`);
  const by = await totals(page, `?year=${y}`);
  const bm3 = await totals(page, `?month=3`);
  await createGig(page, mk("A", `${y}-03-10`, "100"));
  await createGig(page, mk("B", `${y}-04-05`, "200", true));
  await createGig(page, mk("C", `${y + 1}-03-01`, "400"));
  await createGig(page, mk("D", undefined, "50"));
  const ids = { A: await gigId(page, `${tag} A`), B: await gigId(page, `${tag} B`), C: await gigId(page, `${tag} C`), D: await gigId(page, `${tag} D`) };
  // unfiltered contains all four, undated last
  await page.goto("/gigs");
  for (const k of ["A", "B", "C", "D"]) await expect(page.getByTestId(`gig-row-${ids[k as "A"]}`)).toHaveCount(1);
  // year filter
  const ty = await totals(page, `?year=${y}`);
  expect(ty.total).toBeCloseTo(by.total + 300, 2);
  expect(ty.paid).toBeCloseTo(by.paid + 200, 2);
  expect(ty.unpaid).toBeCloseTo(by.unpaid + 100, 2);
  await expect(page.getByTestId(`gig-row-${ids.C}`)).toHaveCount(0);
  await expect(page.getByTestId(`gig-row-${ids.D}`)).toHaveCount(0);
  // month filter (all years): A and C
  const tm = await totals(page, `?month=3`);
  expect(tm.total).toBeCloseTo(bm3.total + 500, 2);
  await expect(page.getByTestId(`gig-row-${ids.A}`)).toHaveCount(1);
  await expect(page.getByTestId(`gig-row-${ids.C}`)).toHaveCount(1);
  await expect(page.getByTestId(`gig-row-${ids.B}`)).toHaveCount(0);
  // month + year via the UI
  await page.getByTestId("gigs-filter-year").selectOption(String(y));
  await page.getByTestId("gigs-filter-month").selectOption("3");
  await page.getByTestId("gigs-filter-apply").click();
  await expect(page).toHaveURL(new RegExp(`month=3`));
  const t31 = await totals(page, `?year=${y}&month=3`);
  expect(t31.total).toBeCloseTo(b31.total + 100, 2);
  await expect(page.getByTestId(`gig-row-${ids.A}`)).toHaveCount(1);
  await expect(page.getByTestId("gigs-filter-year")).toHaveValue(String(y));
  await expect(page.getByTestId("gigs-filter-month")).toHaveValue("3");
  // clear resets the form selects
  await page.getByTestId("gigs-filter-clear").click();
  await expect(page).not.toHaveURL(/month=|year=/);
  await expect(page.getByTestId("gigs-filter-year")).toHaveValue("");
  await expect(page.getByTestId("gigs-filter-month")).toHaveValue("");
  await expect(page.getByTestId(`gig-row-${ids.D}`)).toHaveCount(1);
  // empty state
  await page.goto(`/gigs?year=${y + 20}&month=7`);
  await expect(page.locator("main")).toContainText("No jobs match this month and year");
  // junk params ignored
  await page.goto("/gigs?month=13&year=abc");
  await expect(page.getByTestId("gigs-filter-month")).toHaveValue("");

  // sort: newest first by default, undated last in both directions
  await page.goto(`/gigs?year=${y}`);
  await page.goto("/gigs");
  const mine = async () => (await names(page)).filter((n) => n.startsWith(tag)).map((n) => n.slice(-1));
  expect(await mine()).toEqual(["C", "B", "A", "D"]);
  await page.getByTestId("gigs-sort").click();
  await expect(page).toHaveURL(/sort=asc/);
  await expect(page.getByTestId("gigs-sort")).toHaveText("Oldest first"); // label shows the current order
  expect(await mine()).toEqual(["A", "B", "C", "D"]);
  await page.getByTestId("gigs-sort").click();
  await expect(page).toHaveURL(/sort=desc/);
  expect(await mine()).toEqual(["C", "B", "A", "D"]);
  // filters survive a sort toggle
  await page.goto(`/gigs?year=${y}&sort=desc`);
  await page.getByTestId("gigs-sort").click();
  await expect(page).toHaveURL(new RegExp(`year=${y}&sort=asc|sort=asc.*year=${y}`));
  expect(await mine()).toEqual(["A", "B"]);

  for (const k of Object.values(ids)) await deleteGig(page, k);
});

test("ticking Paid reveals the paid date, defaults it to today (Malaysia), keeps a chosen date, clears on untick", async ({ page }) => {
  const name = uid("PaidToggle");
  await createGig(page, { name, amount: "300" });
  const id = await gigId(page, name);
  await page.goto(`/gigs/${id}/edit`);
  await page.waitForFunction(() => Object.keys(document.querySelector("[data-testid=gig-name]")!).some((k) => k.startsWith("__reactProps")));
  await expect(page.getByTestId("gig-paid-date")).toHaveCount(0);
  await page.getByTestId("gig-paid").check();
  await expect(page.getByTestId("gig-paid-date")).toBeVisible();
  await submit(page);
  await expect(page.getByTestId("gigs-saved")).toBeVisible();
  await expect(page.getByTestId(`gig-row-${id}`)).toContainText("Paid");
  await page.goto(`/gigs/${id}/edit`);
  await expect(page.getByTestId("gig-paid")).toBeChecked();
  await expect(page.getByTestId("gig-paid-date")).toHaveValue(kl(0));
  // a chosen date is kept
  await page.waitForFunction(() => Object.keys(document.querySelector("[data-testid=gig-name]")!).some((k) => k.startsWith("__reactProps")));
  await page.getByTestId("gig-paid-date").fill(kl(-5));
  await submit(page);
  await expect(page.getByTestId("gigs-saved")).toBeVisible();
  await page.goto(`/gigs/${id}/edit`);
  await expect(page.getByTestId("gig-paid-date")).toHaveValue(kl(-5));
  // unticking clears the date and unpaid shows again
  await page.waitForFunction(() => Object.keys(document.querySelector("[data-testid=gig-name]")!).some((k) => k.startsWith("__reactProps")));
  await page.getByTestId("gig-paid").uncheck();
  await expect(page.getByTestId("gig-paid-date")).toHaveCount(0);
  await submit(page);
  await expect(page.getByTestId("gigs-saved")).toBeVisible();
  await expect(page.getByTestId(`gig-row-${id}`)).toContainText("Unpaid");
  await page.goto(`/gigs/${id}/edit`);
  await expect(page.getByTestId("gig-paid")).not.toBeChecked();
  await page.getByTestId("gig-paid").check();
  await expect(page.getByTestId("gig-paid-date")).toHaveValue("");
  await deleteGig(page, id);
});

test("validation errors keep everything the user typed", async ({ page }) => {
  await openNewGig(page);
  await fillGig(page, { name: "   ", owner: "Keep Owner", location: "Keep Place", amount: "abc", notes: "Keep notes", date: kl(3), paid: true, paidDate: kl(1) });
  await submit(page);
  await expect(page.getByTestId("gig-error")).toBeVisible();
  await expect(page.locator("p.text-xs[role=alert]").filter({ hasText: /Job name is required/ })).toBeVisible();
  await expect(page.locator("p.text-xs[role=alert]").filter({ hasText: /Payment must be an amount/ })).toBeVisible();
  await expect(page.getByTestId("gig-owner")).toHaveValue("Keep Owner");
  await expect(page.getByTestId("gig-location")).toHaveValue("Keep Place");
  await expect(page.getByTestId("gig-notes")).toHaveValue("Keep notes");
  await expect(page.getByTestId("gig-date")).toHaveValue(kl(3));
  await expect(page.getByTestId("gig-paid")).toBeChecked();
  await expect(page.getByTestId("gig-paid-date")).toHaveValue(kl(1));
  await expect(page).toHaveURL(/\/gigs\/new$/);
  for (const bad of ["12.345", "-5", "1e3", "", "RM 5"]) {
    await page.getByTestId("gig-name").fill("Valid name");
    await page.getByTestId("gig-amount").fill(bad);
    await Promise.all([page.waitForResponse((r) => r.request().method() === "POST"), submit(page)]);
    await expect(page.getByTestId("gig-error"), `amount '${bad}'`).toBeVisible();
    await expect(page.getByTestId("gig-save")).toBeEnabled();
    await expect(page.getByTestId("gig-owner")).toHaveValue("Keep Owner");
  }
  await page.getByTestId("gig-name").evaluate((el: HTMLInputElement) => el.removeAttribute("maxlength")); // native limit would truncate
  await page.getByTestId("gig-name").fill("x".repeat(201));
  await page.getByTestId("gig-amount").fill("10");
  await Promise.all([page.waitForResponse((r) => r.request().method() === "POST"), submit(page)]);
  await expect(page.getByTestId("gig-error")).toContainText(/too long/i);
  // amount 0 and integers are fine
  const name = uid("ZeroOk");
  await page.getByTestId("gig-name").fill(name);
  await page.getByTestId("gig-amount").fill("0");
  await submit(page);
  await expect(page.getByTestId("gigs-saved")).toBeVisible();
  await deleteGig(page, await gigId(page, name));
});

test("edit form keeps values after a validation error too", async ({ page }) => {
  const name = uid("EditErr");
  await createGig(page, { name, amount: "100", owner: "Owner X" });
  const id = await gigId(page, name);
  await page.goto(`/gigs/${id}/edit`);
  await page.waitForFunction(() => Object.keys(document.querySelector("[data-testid=gig-name]")!).some((k) => k.startsWith("__reactProps")));
  await page.getByTestId("gig-amount").fill("oops");
  await page.getByTestId("gig-notes").fill("typed notes");
  await submit(page);
  await expect(page.getByTestId("gig-error")).toBeVisible();
  await expect(page.getByTestId("gig-notes")).toHaveValue("typed notes");
  await expect(page.getByTestId("gig-amount")).toHaveValue("oops");
  await expect(page.getByTestId("gig-name")).toHaveValue(name);
  await deleteGig(page, id);
});

test("gigs page has no horizontal overflow at 390px with long text; cards are used", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const name = uid("Long") + " " + "W".repeat(60);
  await createGig(page, { name, owner: "O".repeat(50), location: "L".repeat(50), amount: "123456789.99", next: "N".repeat(70) });
  await page.goto("/gigs");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await expect(page.locator('[data-testid^="gig-card-"]').first()).toBeVisible();
  await expect(page.locator('tr[data-testid^="gig-row-"]').first()).toBeHidden();
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.reload();
  await expect(page.locator('tr[data-testid^="gig-row-"]').first()).toBeVisible();
  const id = await gigId(page, "WWWWWWWWWW");
  await deleteGig(page, id);
});

test("gig unknown id 404", async ({ page }) => {
  expect((await page.goto("/gigs/99999999/edit"))?.status()).toBe(404);
});

test("unpaid job can be saved without workaround (new and edit)", async ({ page }) => {
  const name = uid("PlainUnpaid");
  await openNewGig(page);
  await fillGig(page, { name, amount: "250" });
  await page.getByTestId("gig-save").click(); // real click, no injected field
  await expect(page.getByTestId("gigs-saved")).toBeVisible();
  const id = await gigId(page, name);
  await deleteGig(page, id);
});
