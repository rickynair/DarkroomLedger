import { test, expect, type Page } from "@playwright/test";
import { uid } from "./helpers";
import { createClient, deleteDoc, fillItem, kl, markSent, openNewDoc, parseRm, quickInvoice, recordPay, saveDoc } from "./docs";
import { sql } from "./dbx";
import { createBooking, deleteBooking } from "./bk";
import { createGig, deleteGig, gigId } from "./gigs-util";

// Home is now a module launcher. These tests track created data through its summary, badges and tile lines (deltas, because the
// database is shared with other specs).
test.describe.configure({ mode: "serial" });

const num = (s: string) => Number(s.match(/\d+/)?.[0] ?? 0);

async function home(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Home" })).toBeVisible();
  const od = page.getByTestId("home-overdue");
  const hasOd = (await od.count()) > 0;
  const badge = async (id: string) => {
    const b = page.getByTestId(`tile-${id}-badge`);
    return (await b.count()) ? num(await b.innerText()) : 0;
  };
  const line = async (id: string) => (await page.getByTestId(`tile-${id}`).innerText()).replace(/\s+/g, " ");
  const inv = await line("invoices");
  const qt = await line("quotes");
  const cl = await line("clients");
  return {
    paid: parseRm(await page.getByTestId("stat-paid-month").innerText()),
    overdueCount: hasOd ? num((await od.innerText()).split("·")[1]) : 0,
    overdueAmount: hasOd ? parseRm((await od.innerText()).split("overdue")[0]) : 0,
    invBadge: await badge("invoices"),
    bookBadge: await badge("bookings"),
    unpaidInvoices: /All paid up/.test(inv) ? 0 : num(inv.match(/(\d+) unpaid/)![1]),
    quotesWaiting: /Nothing waiting/.test(qt) ? 0 : num(qt.match(/(\d+) awaiting/)![1]),
    clients: num(cl.match(/(\d+) client/)![1]),
    earningsLine: await line("earnings"),
  };
}

test("home: received this month, overdue link and invoices badge track created data; drafts excluded", async ({ page }) => {
  const base = await home(page);
  const client = await createClient(page, { name: uid("Dash"), name2: "Board" });

  // A: sent 1000, B: draft 700, C: overdue 500
  const a = await quickInvoice(page, { client: client.label, rate: 1000, category: "Wedding Photography", send: true });
  const b = await quickInvoice(page, { client: client.label, rate: 700 });
  const c = await quickInvoice(page, { client: client.label, rate: 500, category: "Product Photography" });
  await page.getByTestId("doc-edit").click();
  await page.getByTestId("doc-issue-date").fill(kl(-20));
  await page.getByTestId("doc-due-date").fill(kl(-5));
  await page.getByTestId("doc-save").click();
  await page.waitForURL(new RegExp(`/invoices/${c.id}$`));
  await page.getByTestId("doc-mark-sent").click();
  await expect(page.getByTestId("doc-status")).toHaveText("Overdue");

  let s = await home(page);
  expect(s.paid).toBeCloseTo(base.paid, 2); // nothing paid yet
  expect(s.unpaidInvoices).toBe(base.unpaidInvoices + 2); // A and C open, draft B excluded
  expect(s.overdueCount).toBe(base.overdueCount + 1);
  expect(s.overdueAmount).toBeCloseTo(base.overdueAmount + 500, 2);
  expect(s.invBadge).toBe(base.overdueCount + 1); // badge = overdue invoices
  await expect(page.getByTestId("home-overdue")).toHaveAttribute("href", "/invoices?status=Overdue");
  await expect(page.getByTestId("tile-invoices-badge")).toHaveAttribute("aria-label", /overdue/);

  // the overdue link lands on the filtered invoice list: C is there, A (merely sent) is not
  await page.getByTestId("home-overdue").click();
  await expect(page).toHaveURL(/\/invoices\?status=Overdue$/);
  await expect(page.getByTestId(`doc-card-${c.id}`)).toContainText("Overdue");
  await expect(page.getByTestId(`doc-card-${a.id}`)).toHaveCount(0);
  await expect(page.getByTestId(`doc-card-${b.id}`)).toHaveCount(0);

  // partial payment of 250 on A counts as received this month; A is not overdue so the overdue figures do not move
  await page.goto(`/invoices/${a.id}`);
  await recordPay(page, 250);
  await expect(page.getByTestId("payment-ok")).toBeVisible();
  s = await home(page);
  expect(s.paid).toBeCloseTo(base.paid + 250, 2);
  expect(s.unpaidInvoices).toBe(base.unpaidInvoices + 2); // A still has a balance
  expect(s.overdueAmount).toBeCloseTo(base.overdueAmount + 500, 2);

  // a payment dated last month is not "this month"
  await page.goto(`/invoices/${a.id}`);
  await recordPay(page, 50, { date: kl(-45) });
  await expect(page.getByTestId("payment-ok")).toBeVisible();
  s = await home(page);
  expect(s.paid).toBeCloseTo(base.paid + 250, 2);

  // paying the overdue invoice in full clears it from the overdue figures and the badge
  await page.goto(`/invoices/${c.id}`);
  await recordPay(page, 500);
  await expect(page.getByTestId("doc-status")).toHaveText("Paid"); // fully paid: the payment form is gone
  s = await home(page);
  expect(s.paid).toBeCloseTo(base.paid + 750, 2);
  expect(s.overdueCount).toBe(base.overdueCount);
  expect(s.overdueAmount).toBeCloseTo(base.overdueAmount, 2);
  expect(s.invBadge).toBe(base.overdueCount);
  expect(s.unpaidInvoices).toBe(base.unpaidInvoices + 1); // only A is still open
  if (base.overdueCount === 0) {
    await expect(page.getByTestId("home-overdue")).toHaveCount(0);
    await expect(page.getByTestId("tile-invoices-badge")).toHaveCount(0);
    await expect(page.getByTestId("home-summary")).toContainText("Nothing overdue.");
  }
  await deleteDoc(page, "invoice", b.id);
  for (const id of [a.id, c.id]) await sql("delete from documents where id = $1", [id]); // keep the shared data tidy
});

test("home: Earnings tile repeats the received-this-month figure; freelance paid jobs count, unpaid ones do not", async ({ page }) => {
  const base = await home(page);
  const rmFmt = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  expect(base.earningsLine).toContain(`RM ${rmFmt(base.paid)} this month`);
  const paidName = uid("HomePaidGig"), unpaidName = uid("HomeUnpaidGig");
  await createGig(page, { name: paidName, amount: "321.50", paid: true, date: kl(0) });
  await createGig(page, { name: unpaidName, amount: "999", date: kl(0) });
  const s = await home(page);
  expect(s.paid).toBeCloseTo(base.paid + 321.5, 2);
  expect(s.earningsLine).toContain(`RM ${rmFmt(s.paid)} this month`);
  await deleteGig(page, await gigId(page, paidName));
  await deleteGig(page, await gigId(page, unpaidName));
  expect((await home(page)).paid).toBeCloseTo(base.paid, 2);
});

test("home: Bookings badge counts late deliveries of active jobs only", async ({ page }) => {
  const base = await home(page);
  const ids = [
    await createBooking(page, { title: uid("LateActive"), status: "confirmed", dueDate: kl(-3) }), // late, still active -> counts
    await createBooking(page, { title: uid("LateDone"), status: "delivered", dueDate: kl(-3) }), // finished -> not late
    await createBooking(page, { title: uid("NotYetDue"), status: "editing", dueDate: kl(10) }), // due in future -> not late
  ];
  const s = await home(page);
  expect(s.bookBadge).toBe(base.bookBadge + 1);
  if (base.bookBadge === 0) await expect(page.getByTestId("tile-bookings-badge")).toHaveAttribute("aria-label", "1 late deliveries");
  // finishing the late job removes it from the count
  await page.goto(`/bookings/${ids[0]}/edit`);
  await page.getByTestId("booking-status").selectOption("delivered");
  await page.getByTestId("booking-save").click();
  await page.waitForURL(new RegExp(`/bookings/${ids[0]}$`));
  expect((await home(page)).bookBadge).toBe(base.bookBadge);
  if (base.bookBadge === 0) await expect(page.getByTestId("tile-bookings-badge")).toHaveCount(0);
  for (const id of ids) await deleteBooking(page, id);
});

test("home: Quotes tile counts sent quotes awaiting a reply; Clients tile counts clients", async ({ page }) => {
  const base = await home(page);
  const client = await createClient(page, { name: uid("HomeQ"), name2: "" });
  await openNewDoc(page, "quote", { client: client.label, category: "Wedding Photography" });
  await fillItem(page, 0, "Quote line", 1, 800);
  const q = await saveDoc(page, "quote");
  let s = await home(page);
  expect(s.quotesWaiting).toBe(base.quotesWaiting); // a draft is not waiting
  expect(s.clients).toBe(base.clients + 1);
  await page.goto(`/quotes/${q.id}`);
  await markSent(page);
  s = await home(page);
  expect(s.quotesWaiting).toBe(base.quotesWaiting + 1);
  await expect(page.getByTestId("tile-quotes")).toContainText("awaiting reply");
  // no badge on quotes: a quote waiting is information, not an alarm
  await expect(page.getByTestId("tile-quotes-badge")).toHaveCount(0);
  await sql("delete from documents where id = $1", [q.id]); // keep the shared data tidy
});

test("home: six tiles open their module; New invoice button; old dashboard parts are gone", async ({ page }) => {
  await page.goto("/");
  const tiles: [string, RegExp, RegExp | string][] = [
    ["bookings", /\/bookings$/, "Bookings"], ["earnings", /\/earnings$/, "Earnings"], ["invoices", /\/invoices$/, "Invoices"],
    ["quotes", /\/quotes$/, "Quotes"], ["clients", /\/clients$/, "Clients"], ["services", /\/catalog$/, /Services/],
  ];
  await expect(page.locator('[data-testid^="tile-"]:not([data-testid$="-badge"])')).toHaveCount(6);
  for (const [id, url, h1] of tiles) {
    await page.goto("/");
    await page.getByTestId(`tile-${id}`).click();
    await expect(page).toHaveURL(url);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(h1);
  }
  await page.goto("/");
  await page.getByTestId("new-invoice").click();
  await expect(page).toHaveURL(/\/invoices\/new$/);
  // things that moved off Home
  await page.goto("/");
  for (const gone of ["stat-outstanding", "new-quote", "filter-status", "filter-category", "filter-apply"]) await expect(page.getByTestId(gone)).toHaveCount(0);
  await expect(page.locator('[data-testid^="invoice-row-"]')).toHaveCount(0);
  await expect(page.locator('[data-testid^="upcoming-event-"]')).toHaveCount(0);
  await expect(page.getByTestId("new-invoice")).toHaveCount(1);
  // the heading is "Home", the date line shows today in Malaysia
  const today = new Date(`${kl(0)}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  await expect(page.getByTestId("home-date")).toHaveText(today);
});

test("home: unknown query params are ignored; /?status=Draft still renders Home", async ({ page }) => {
  await page.goto("/?status=Bogus");
  await expect(page.getByRole("heading", { level: 1, name: "Home" })).toBeVisible();
  await page.goto("/?status=Draft");
  await expect(page.getByRole("heading", { level: 1, name: "Home" })).toBeVisible();
});

test("Home shows this-week, money, pipeline and freelance cards; a freelance job today appears this week", async ({ page }) => {
  const name = uid("Wk");
  await createGig(page, { name, owner: "Weekly Co", date: kl(0), amount: "300" });
  const id = await gigId(page, name);
  await page.goto("/");
  const week = page.getByTestId("home-week");
  await expect(week).toBeVisible();
  await expect(week.getByText(name)).toBeVisible();
  await expect(week.getByText(/Freelance/).first()).toBeVisible();
  await expect(page.getByTestId("home-money")).toContainText("Last month");
  for (const s of ["enquiry", "confirmed", "shot", "editing"]) await expect(page.getByTestId(`pipe-${s}`)).toBeVisible();
  await expect(page.getByTestId("home-freelance")).toContainText("upcoming job");
  await deleteGig(page, id);
});

test("Home Today card lists a job happening today", async ({ page }) => {
  const name = uid("Td");
  await createGig(page, { name, owner: "Today Co", date: kl(0), amount: "100" });
  const id = await gigId(page, name);
  await page.goto("/");
  await expect(page.getByTestId("home-today")).toContainText(name);
  await deleteGig(page, id);
});

test("Home year bar, cash bar and yearly target", async ({ page }) => {
  await sql("update business_profile set yearly_target = null where id = 1");
  await page.goto("/");
  await expect(page.getByTestId("year-progress")).toContainText("so far");
  await expect(page.getByTestId("cash-bar")).toContainText("Still owed");
  await expect(page.getByTestId("year-target-line")).toHaveCount(0);
  await page.getByTestId("target-open").click();
  await page.getByTestId("target-input").fill("99999999");
  await page.getByTestId("target-save").click();
  await expect(page.getByTestId("year-progress")).toContainText("of RM 99,999,999");
  await expect(page.getByTestId("year-target-line")).toContainText("to go");
  await page.getByTestId("target-open").click();
  await page.getByTestId("target-input").fill("");
  await page.getByTestId("target-save").click();
  await expect(page.getByTestId("year-target-line")).toHaveCount(0);
});

test("Unpaid invoices are grouped by days late on Home", async ({ page }) => {
  const c = uid("Age");
  const cl = await createClient(page, { name: c, name2: "" });
  await quickInvoice(page, { client: cl.label, rate: 200, send: true });
  await page.goto("/");
  await expect(page.getByTestId("home-ageing")).toBeVisible();
});

test("Quick-add button opens the add menu", async ({ page }) => {
  await page.goto("/bookings");
  await page.getByTestId("quick-add-btn").click();
  await page.getByTestId("quick-bookings").click();
  await expect(page).toHaveURL(/\/bookings\/new/);
  await page.goto("/bookings/new");
  await expect(page.getByTestId("quick-add")).toHaveCount(0);
});
