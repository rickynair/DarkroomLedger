import { test, expect } from "@playwright/test";
import { uid } from "./helpers";
import { fmt, kl } from "./docs";
import { createGig, deleteGig, fillGig, FREELANCE, gigId, gigNames, gigStats, hydratedGig, openMore, openNewGig, saveGigForm } from "./gigs-util";

test("create, edit and delete a job with every field", async ({ page }) => {
  const name = uid("Gig Wedding");
  await createGig(page, {
    name, owner: "Mr Lim Studio", contact: "012-3456789", date: kl(15), time: "PM", location: "Ipoh Convention Hall",
    role: "2nd Shooter", amount: "800.50", handover: "Incomplete", next: "Send previews", due: kl(20), dueTime: "AM", notes: "Bring 2 flashes",
  });
  const id = await gigId(page, name);
  const card = page.getByTestId(`gig-card-${id}`);
  await expect(card).toContainText("Mr Lim Studio");
  await expect(card).toContainText("2nd Shooter");
  await expect(card).toContainText("RM 800.50");
  await expect(card).toContainText("Unpaid");
  await expect(card).toContainText("Photos to hand over");
  await expect(card).toContainText("PM");
  // edit round-trip: every field (incl. the ones in "More details") persisted
  await card.click();
  await expect(page).toHaveURL(new RegExp(`/gigs/${id}/edit$`));
  await hydratedGig(page);
  await expect(page.getByTestId("gig-name")).toHaveValue(name);
  await expect(page.getByTestId("gig-owner")).toHaveValue("Mr Lim Studio");
  await expect(page.getByTestId("gig-date")).toHaveValue(kl(15));
  await expect(page.getByTestId("gig-time")).toHaveValue("PM");
  await expect(page.getByTestId("gig-role")).toHaveValue("2nd Shooter");
  await expect(page.getByTestId("gig-amount")).toHaveValue("800.50");
  await expect(page.getByTestId("gig-paid-date")).toHaveCount(0);
  // a job that has extra details opens "More details" by itself
  await expect(page.getByTestId("gig-contact")).toBeVisible();
  await expect(page.getByTestId("gig-contact")).toHaveValue("012-3456789");
  await expect(page.getByTestId("gig-location")).toHaveValue("Ipoh Convention Hall");
  await expect(page.getByTestId("gig-handover")).toHaveValue("Incomplete");
  await expect(page.getByTestId("gig-next-action")).toHaveValue("Send previews");
  await expect(page.getByTestId("gig-due-date")).toHaveValue(kl(20));
  await expect(page.getByTestId("gig-due-time")).toHaveValue("AM");
  await expect(page.getByTestId("gig-notes")).toHaveValue("Bring 2 flashes");
  await page.getByTestId("gig-name").fill(name + " v2");
  await page.getByTestId("gig-role").selectOption("Main");
  await page.getByTestId("gig-handover").selectOption("Complete");
  await page.getByTestId("gig-amount").fill("900");
  await saveGigForm(page);
  await expect(page).toHaveURL(/\/bookings\?tab=freelance&saved=1/);
  await expect(page.getByTestId("gigs-saved")).toBeVisible();
  const card2 = page.getByTestId(`gig-card-${id}`);
  await expect(card2).toContainText(name + " v2");
  await expect(card2).toContainText("RM 900.00");
  await expect(card2).toContainText("Main");
  await expect(card2).not.toContainText("Photos to hand over"); // handover now Complete
  await deleteGig(page, id);
  await expect(page.getByText(name + " v2")).toHaveCount(0);
  expect((await page.goto(`/gigs/${id}/edit`))?.status()).toBe(404);
});

test("new job form: short main card, secondary fields collapsed under More details", async ({ page }) => {
  await openNewGig(page);
  for (const t of ["gig-name", "gig-owner", "gig-date", "gig-time", "gig-role", "gig-amount", "gig-paid"]) await expect(page.getByTestId(t)).toBeVisible();
  const more = page.getByTestId("gig-more");
  for (const t of ["gig-contact", "gig-location", "gig-handover", "gig-next-action", "gig-due-date", "gig-due-time", "gig-notes"]) await expect(page.getByTestId(t)).toBeHidden();
  await more.click();
  for (const t of ["gig-contact", "gig-location", "gig-handover", "gig-next-action", "gig-due-date", "gig-due-time", "gig-notes"]) await expect(page.getByTestId(t)).toBeVisible();
  await more.click();
  await expect(page.getByTestId("gig-notes")).toBeHidden();
  // values typed in the collapsed section are still submitted
  const name = uid("MoreCollapsed");
  await fillGig(page, { name, amount: "10", notes: "kept while collapsed", location: "Penang" });
  await more.click(); // collapse again
  await saveGigForm(page);
  await expect(page.getByTestId("gigs-saved")).toBeVisible();
  const id = await gigId(page, name);
  await page.goto(`/gigs/${id}/edit`);
  await hydratedGig(page);
  await expect(page.getByTestId("gig-notes")).toHaveValue("kept while collapsed");
  await expect(page.getByTestId("gig-location")).toHaveValue("Penang");
  await deleteGig(page, id);
});

test("Cancel on the job form returns to the Freelance tab", async ({ page }) => {
  await openNewGig(page);
  await page.getByRole("link", { name: "Cancel" }).click();
  await expect(page).toHaveURL(/\/bookings\?tab=freelance$/);
  await expect(page.getByTestId("tab-freelance")).toHaveAttribute("aria-selected", "true");
});

test("stats: To collect, This month and job count follow the jobs (deltas)", async ({ page }) => {
  const base = await gigStats(page);
  const n1 = uid("Tot1"), n2 = uid("Tot2");
  await createGig(page, { name: n1, amount: "800", date: kl(0) }); // unpaid, this month
  await createGig(page, { name: n2, amount: "500.50", paid: true, date: kl(0) }); // paid, this month
  const t = await gigStats(page);
  expect(t.unpaid).toBeCloseTo(base.unpaid + 800, 2); // only the unpaid job is "to collect"
  expect(t.month).toBeCloseTo(base.month + 1300.5, 2); // this month = every job shot this month
  expect(t.count).toBe(base.count + 2);
  await expect(page.getByTestId("gigs-unpaid-total")).toHaveText(fmt(t.unpaid));
  await expect(page.getByTestId("gigs-count")).toContainText(`${t.count} job`);
  // marking the unpaid one paid moves it out of To collect
  const id1 = await gigId(page, n1);
  await page.goto(`/gigs/${id1}/edit`);
  await hydratedGig(page);
  await page.getByTestId("gig-paid").check();
  await saveGigForm(page);
  await expect(page.getByTestId("gigs-saved")).toBeVisible();
  expect((await gigStats(page)).unpaid).toBeCloseTo(base.unpaid, 2);
  await deleteGig(page, id1);
  await deleteGig(page, await gigId(page, n2));
  const end = await gigStats(page);
  expect(end.unpaid).toBeCloseTo(base.unpaid, 2);
  expect(end.month).toBeCloseTo(base.month, 2);
  expect(end.count).toBe(base.count);
});

test("freelance filters: chips (All / Unpaid / Photos to hand over / This month), ym filter, order, empty state", async ({ page }) => {
  const tag = uid("Filt");
  const y = new Date().getFullYear() + 5;
  const mk = (s: string, d: string | undefined, amt: string, o: { paid?: boolean; handover?: string } = {}) => ({ name: `${tag} ${s}`, date: d, amount: amt, ...o });
  await createGig(page, mk("A", `${y}-03-10`, "100", { handover: "Incomplete" }));
  await createGig(page, mk("B", `${y}-04-05`, "200", { paid: true, handover: "Complete" }));
  await createGig(page, mk("C", `${y + 1}-03-01`, "400", { handover: "Complete" }));
  await createGig(page, mk("D", undefined, "50"));
  await createGig(page, mk("E", kl(0), "75", { handover: "Complete" })); // this month
  const ids = { A: await gigId(page, `${tag} A`), B: await gigId(page, `${tag} B`), C: await gigId(page, `${tag} C`), D: await gigId(page, `${tag} D`), E: await gigId(page, `${tag} E`) };
  const mine = async () => (await gigNames(page)).filter((n) => n.startsWith(tag)).map((n) => n.slice(-1));
  const has = async (...ks: (keyof typeof ids)[]) => {
    for (const k of Object.keys(ids) as (keyof typeof ids)[]) await expect(page.getByTestId(`gig-card-${ids[k]}`), k).toHaveCount(ks.includes(k) ? 1 : 0);
  };

  // newest first (future first), undated last
  await page.goto(FREELANCE);
  expect(await mine()).toEqual(["C", "B", "A", "E", "D"]);
  await has("A", "B", "C", "D", "E");
  await expect(page.getByTestId("gigs-chip-all")).toHaveClass(/border-amber/);

  // Unpaid chip (paid job B disappears)
  await page.getByTestId("gigs-chip-unpaid").click();
  await expect(page).toHaveURL(/filter=unpaid/);
  await has("A", "C", "D", "E");
  await expect(page.getByTestId("gigs-chip-unpaid")).toHaveClass(/border-amber/);
  await expect(page.getByTestId("gigs-chip-all")).not.toHaveClass(/border-amber/);

  // Photos-to-hand-over chip: only Incomplete (A, D default Incomplete)
  await page.getByTestId("gigs-chip-handover").click();
  await expect(page).toHaveURL(/filter=handover/);
  await has("A", "D");

  // ym via URL narrows by shoot month; combines with a chip
  await page.goto(`${FREELANCE}&ym=${y}-03`);
  await has("A");
  await expect(page.getByTestId("gigs-ym")).toContainText(`March ${y}`);
  await page.goto(`${FREELANCE}&ym=${y}-04`);
  await has("B");
  await page.goto(`${FREELANCE}&ym=${y}-03&filter=unpaid`);
  await has("A");
  await page.goto(`${FREELANCE}&ym=${y}-04&filter=unpaid`);
  await has(); // B is paid
  await expect(page.locator("main")).toContainText("No freelance jobs match this filter");

  // This month chip toggles the current month on and off
  await page.goto(FREELANCE);
  await page.getByTestId("gigs-chip-month").click();
  await expect(page).toHaveURL(/ym=\d{4}-\d{2}/);
  await has("E");
  await expect(page.getByTestId("gigs-chip-month")).toHaveClass(/border-amber/);
  await page.getByTestId("gigs-chip-month").click();
  await expect(page).not.toHaveURL(/ym=/);
  await has("A", "B", "C", "D", "E");

  // "Clear" on an arbitrary month, and All chip resets everything
  await page.goto(`${FREELANCE}&ym=${y}-03&filter=unpaid`);
  await page.getByTestId("gigs-chip-all").click();
  await expect(page).toHaveURL(/\/bookings\?tab=freelance$/);
  await has("A", "B", "C", "D", "E");
  await page.goto(`${FREELANCE}&ym=${y}-03`);
  await page.getByTestId("gigs-ym").getByRole("link", { name: "Clear" }).click();
  await expect(page).not.toHaveURL(/ym=/);

  // junk ym ignored (page renders everything)
  await page.goto(`${FREELANCE}&ym=2031-13`);
  await has("A", "B", "C", "D", "E");
  await page.goto(`${FREELANCE}&ym=abc&filter=bogus`);
  await has("A", "B", "C", "D", "E");
  // far-future month: empty state
  await page.goto(`${FREELANCE}&ym=${y + 20}-07`);
  await expect(page.locator("main")).toContainText("No freelance jobs match this filter");

  for (const k of Object.values(ids)) await deleteGig(page, k);
});

test("ticking Paid reveals the paid date, defaults it to today (Malaysia), keeps a chosen date, clears on untick", async ({ page }) => {
  const name = uid("PaidToggle");
  await createGig(page, { name, amount: "300" });
  const id = await gigId(page, name);
  await page.goto(`/gigs/${id}/edit`);
  await hydratedGig(page);
  await expect(page.getByTestId("gig-paid-date")).toHaveCount(0);
  await page.getByTestId("gig-paid").check();
  await expect(page.getByTestId("gig-paid-date")).toBeVisible();
  await saveGigForm(page);
  await expect(page.getByTestId("gigs-saved")).toBeVisible();
  await expect(page.getByTestId(`gig-card-${id}`)).toContainText("Paid");
  await expect(page.getByTestId(`gig-card-${id}`)).not.toContainText("Unpaid");
  await page.goto(`/gigs/${id}/edit`);
  await hydratedGig(page);
  await expect(page.getByTestId("gig-paid")).toBeChecked();
  await expect(page.getByTestId("gig-paid-date")).toHaveValue(kl(0));
  // a chosen date is kept
  await page.getByTestId("gig-paid-date").fill(kl(-5));
  await saveGigForm(page);
  await expect(page.getByTestId("gigs-saved")).toBeVisible();
  await page.goto(`/gigs/${id}/edit`);
  await hydratedGig(page);
  await expect(page.getByTestId("gig-paid-date")).toHaveValue(kl(-5));
  // unticking clears the date and unpaid shows again
  await page.getByTestId("gig-paid").uncheck();
  await expect(page.getByTestId("gig-paid-date")).toHaveCount(0);
  await saveGigForm(page);
  await expect(page.getByTestId("gigs-saved")).toBeVisible();
  await expect(page.getByTestId(`gig-card-${id}`)).toContainText("Unpaid");
  await page.goto(`/gigs/${id}/edit`);
  await hydratedGig(page);
  await expect(page.getByTestId("gig-paid")).not.toBeChecked();
  await page.getByTestId("gig-paid").check();
  await expect(page.getByTestId("gig-paid-date")).toHaveValue("");
  await deleteGig(page, id);
});

test("validation errors keep everything the user typed", async ({ page }) => {
  await openNewGig(page);
  await fillGig(page, { name: "   ", owner: "Keep Owner", location: "Keep Place", amount: "abc", notes: "Keep notes", date: kl(3), paid: true, paidDate: kl(1) });
  await saveGigForm(page);
  await expect(page.getByTestId("gig-error")).toBeVisible();
  await expect(page.locator("p.text-xs[role=alert]").filter({ hasText: /Job name is required/ })).toBeVisible();
  await expect(page.locator("p.text-xs[role=alert]").filter({ hasText: /Payment must be an amount/ })).toBeVisible();
  await expect(page.getByTestId("gig-owner")).toHaveValue("Keep Owner");
  await openMore(page);
  await expect(page.getByTestId("gig-location")).toHaveValue("Keep Place");
  await expect(page.getByTestId("gig-notes")).toHaveValue("Keep notes");
  await expect(page.getByTestId("gig-date")).toHaveValue(kl(3));
  await expect(page.getByTestId("gig-paid")).toBeChecked();
  await expect(page.getByTestId("gig-paid-date")).toHaveValue(kl(1));
  await expect(page).toHaveURL(/\/gigs\/new$/);
  for (const bad of ["12.345", "-5", "1e3", "", "RM 5"]) {
    await page.getByTestId("gig-name").fill("Valid name");
    await page.getByTestId("gig-amount").fill(bad);
    await Promise.all([page.waitForResponse((r) => r.request().method() === "POST"), saveGigForm(page)]);
    await expect(page.getByTestId("gig-error"), `amount '${bad}'`).toBeVisible();
    await expect(page.getByTestId("gig-save")).toBeEnabled();
    await expect(page.getByTestId("gig-owner")).toHaveValue("Keep Owner");
  }
  await page.getByTestId("gig-name").evaluate((el: HTMLInputElement) => el.removeAttribute("maxlength")); // native limit would truncate
  await page.getByTestId("gig-name").fill("x".repeat(201));
  await page.getByTestId("gig-amount").fill("10");
  await Promise.all([page.waitForResponse((r) => r.request().method() === "POST"), saveGigForm(page)]);
  await expect(page.getByTestId("gig-error")).toContainText(/too long/i);
  // amount 0 and integers are fine
  const name = uid("ZeroOk");
  await page.getByTestId("gig-name").fill(name);
  await page.getByTestId("gig-amount").fill("0");
  await saveGigForm(page);
  await expect(page.getByTestId("gigs-saved")).toBeVisible();
  await deleteGig(page, await gigId(page, name));
});

test("an invalid date in More details opens the section and shows the error", async ({ page }) => {
  await openNewGig(page);
  await fillGig(page, { name: uid("BadDue"), amount: "10" });
  // bypass the native date input: force an invalid due date into the (collapsed) section
  await page.getByTestId("gig-due-date").evaluate((el: HTMLInputElement) => {
    el.type = "text"; el.value = "31/02/2030";
  });
  await Promise.all([page.waitForResponse((r) => r.request().method() === "POST"), saveGigForm(page)]);
  await expect(page.getByTestId("gig-error")).toContainText(/valid date/i);
  await expect(page.getByTestId("gig-due-date")).toBeVisible(); // the section with the problem is opened
});

test("edit form keeps values after a validation error too", async ({ page }) => {
  const name = uid("EditErr");
  await createGig(page, { name, amount: "100", owner: "Owner X" });
  const id = await gigId(page, name);
  await page.goto(`/gigs/${id}/edit`);
  await hydratedGig(page);
  await page.getByTestId("gig-amount").fill("oops");
  await openMore(page);
  await page.getByTestId("gig-notes").fill("typed notes");
  await saveGigForm(page);
  await expect(page.getByTestId("gig-error")).toBeVisible();
  await expect(page.getByTestId("gig-notes")).toHaveValue("typed notes");
  await expect(page.getByTestId("gig-amount")).toHaveValue("oops");
  await expect(page.getByTestId("gig-name")).toHaveValue(name);
  await deleteGig(page, id);
});

test("freelance tab has no horizontal overflow at 390px and 1280px with long text", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const name = uid("Long") + " " + "W".repeat(60);
  await createGig(page, { name, owner: "O".repeat(50), location: "L".repeat(50), amount: "123456789.99", next: "N".repeat(70) });
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  await page.goto(FREELANCE);
  expect(await overflow()).toBeLessThanOrEqual(0);
  await expect(page.locator('[data-testid^="gig-card-"]').first()).toBeVisible();
  await page.goto("/gigs/new");
  expect(await overflow()).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(FREELANCE);
  expect(await overflow()).toBeLessThanOrEqual(0);
  await expect(page.locator('[data-testid^="gig-card-"]').first()).toBeVisible();
  await deleteGig(page, await gigId(page, "WWWWWWWWWW"));
});

test("gig unknown id 404", async ({ page }) => {
  expect((await page.goto("/gigs/99999999/edit"))?.status()).toBe(404);
});

test("unpaid job can be saved with a plain click (new and edit)", async ({ page }) => {
  const name = uid("PlainUnpaid");
  await openNewGig(page);
  await fillGig(page, { name, amount: "250" });
  await page.getByTestId("gig-save").click(); // real click, no injected field
  await expect(page.getByTestId("gigs-saved")).toBeVisible();
  const id = await gigId(page, name);
  await page.goto(`/gigs/${id}/edit`);
  await hydratedGig(page);
  await page.getByTestId("gig-amount").fill("260");
  await page.getByTestId("gig-save").click();
  await expect(page.getByTestId("gigs-saved")).toBeVisible();
  await expect(page.getByTestId(`gig-card-${id}`)).toContainText("RM 260.00");
  await deleteGig(page, id);
});
