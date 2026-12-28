import { test, expect, type Page } from "@playwright/test";
import { createClient, fmt, kl, parseRm, quickInvoice, recordPay } from "./docs";
import { sql } from "./dbx";
import { createGig, deleteGig, expectSaved, gigId } from "./gigs-util";

// Earnings = invoice payments by paid date (void invoices excluded) + freelance jobs marked paid (paid date, else shoot date).
// Maths are checked in long-past months (2015/2016) that no other spec touches, so the figures are exact. Everything is tagged "ERN"
// and removed again by SQL, so reruns start clean.
test.describe.configure({ mode: "serial" });

const TAG = "ERN";
const M = (ym: string) => `/earnings?view=month&m=${ym}`;
const Y = (y: number) => `/earnings?view=year&y=${y}`;
const num = (s: string) => parseRm(s);

async function cleanup() {
  await sql("delete from documents where client_id in (select id from clients where name like $1)", [`${TAG}%`]);
  await sql("delete from clients where name like $1", [`${TAG}%`]);
  await sql("delete from freelance_gigs where name like $1", [`${TAG}%`]);
}
test.beforeAll(cleanup);
test.afterAll(cleanup);

const received = (p: Page) => p.getByTestId("earnings-received");
const trend = (p: Page) => p.getByTestId("earnings-trend");
const readout = (p: Page) => p.getByTestId("earnings-readout");

async function collect(page: Page) {
  await page.goto("/earnings");
  const t = (await page.getByTestId("earnings-collect").innerText()).replace(/\s+/g, " ");
  return {
    total: num(await page.getByTestId("earnings-collect-total").innerText()),
    invoices: num(t.match(/Invoices (RM [\d,.]+)/)![1]),
    freelance: num(t.match(/Freelance jobs (RM [\d,.]+)/)![1]),
    overdue: t.match(/(RM [\d,.]+) overdue/) ? num(t.match(/(RM [\d,.]+) overdue/)![1]) : 0,
  };
}

let base = { total: 0, invoices: 0, freelance: 0, overdue: 0 };
let invB = 0;
const ids: Record<string, number> = {};

test("setup: known payments and freelance jobs in 2015/2016", async ({ page }) => {
  await cleanup();
  base = await collect(page);
  const client = await createClient(page, { name: `${TAG} ${Date.now()}`, name2: "" });

  // Invoice A (Wedding, RM 1000): 445 in Dec 2015, 200 in Feb 2016, 300 in Mar 2016 -> RM 55 still owing
  await quickInvoice(page, { client: client.label, rate: 1000, category: "Wedding Photography", send: true });
  await recordPay(page, 445, { date: "2015-12-10" });
  await expect(page.getByTestId("payment-ok")).toBeVisible();
  await recordPay(page, 200, { date: "2016-02-20" });
  await expect(page.getByTestId("doc-paid")).toHaveText(fmt(645));
  await recordPay(page, 300, { date: "2016-03-05" });
  await expect(page.getByTestId("doc-paid")).toHaveText(fmt(945));
  await expect(page.getByTestId("doc-balance")).toHaveText(fmt(55));

  // Invoice B (Product, RM 600) fully paid in Mar 2016 - voided later in the void test
  invB = (await quickInvoice(page, { client: client.label, rate: 600, category: "Product Photography", send: true })).id;
  await recordPay(page, 600, { date: "2016-03-08" });
  await expect(page.getByTestId("doc-status")).toHaveText("Paid");

  // Freelance jobs
  await createGig(page, { name: `${TAG} paid mar`, amount: "250", date: "2016-03-12", paid: true, paidDate: "2016-03-15" });
  await createGig(page, { name: `${TAG} unpaid mar`, amount: "700", date: "2016-03-20" });
  await createGig(page, { name: `${TAG} legacy apr`, amount: "80", date: "2016-04-02", paid: true, paidDate: "2016-04-02" });
  await createGig(page, { name: `${TAG} late pay`, amount: "60", date: "2016-03-25", paid: true, paidDate: "2016-05-02" }); // shot in Mar, paid in May
  for (const k of ["paid mar", "unpaid mar", "legacy apr", "late pay"]) ids[k] = await gigId(page, `${TAG} ${k}`, "?ym=" + (k === "late pay" || k === "paid mar" || k === "unpaid mar" ? "2016-03" : "2016-04"));
  // an older job that was marked paid before paid dates existed: no paid_date, so it counts in its shoot month
  await sql("update freelance_gigs set paid_date = null where id = $1", [ids["legacy apr"]]);
});

test("month view: received = my jobs + freelance by paid date (unpaid job and job paid later not in March)", async ({ page }) => {
  await page.goto(M("2016-03"));
  await expect(page.getByTestId("earnings-period")).toHaveText("March 2016");
  // 300 (A) + 600 (B, not voided yet) + 250 (paid job, by paid date 15 Mar); the 700 unpaid job and the 60 job paid in May are not here
  await expect(received(page)).toHaveText(fmt(1150));
  await expect(readout(page)).toContainText("Mar 2016");
  await expect(readout(page)).toContainText(fmt(1150));
  await expect(readout(page)).toContainText(`My jobs ${fmt(900)}`);
  await expect(readout(page)).toContainText(`Freelance ${fmt(250)}`);
});

test("void invoice is excluded from earnings (month, year, sources) and from Home", async ({ page }) => {
  await page.goto("/");
  const homeBefore = num(await page.getByTestId("stat-paid-month").innerText());
  // a void invoice with a payment this month must not count on Home either
  const today = await quickInvoice(page, { client: (await sql<{ name: string }>("select name from clients where name like $1 limit 1", [`${TAG}%`]))[0].name, rate: 40, send: true });
  await recordPay(page, 40);
  await expect(page.getByTestId("doc-status")).toHaveText("Paid");
  await page.goto("/");
  expect(num(await page.getByTestId("stat-paid-month").innerText())).toBeCloseTo(homeBefore + 40, 2);
  await sql("update documents set status = 'void' where id = $1", [today.id]);
  await page.goto("/");
  expect(num(await page.getByTestId("stat-paid-month").innerText())).toBeCloseTo(homeBefore, 2);

  await sql("update documents set status = 'void' where id = $1", [invB]);
  await page.goto(M("2016-03"));
  await expect(received(page)).toHaveText(fmt(550)); // 300 + 250, the voided RM 600 is gone
  await expect(readout(page)).toContainText(`My jobs ${fmt(300)}`);
  await page.goto(Y(2016));
  await expect(page.getByTestId("earnings-sources")).not.toContainText("Product Photography");
  await expect(received(page)).toHaveText(fmt(890));
  await sql("delete from documents where id = $1", [today.id]);
});

test("trend: whole-number % vs the previous month, 'no earnings to compare' when it was zero, month in progress for this month", async ({ page }) => {
  await page.goto(M("2016-03")); // 550 vs Feb 200
  await expect(trend(page)).toContainText("+175%");
  await expect(trend(page)).toContainText("vs Feb 2016");
  await expect(trend(page).locator(".text-ok")).toHaveText("+175%");
  await page.goto(M("2016-04")); // 80 vs 550 = -85.45 -> -85%
  await expect(received(page)).toHaveText(fmt(80));
  await expect(trend(page)).toContainText("-85%");
  await expect(trend(page).locator(".text-badtext")).toHaveText("-85%");
  await page.goto(M("2016-05")); // 60 vs 80
  await expect(received(page)).toHaveText(fmt(60));
  await expect(trend(page)).toContainText("-25%");
  await page.goto(M("2016-02")); // 200 vs Jan 0 -> nothing to compare, never a % or Infinity
  await expect(received(page)).toHaveText(fmt(200));
  await expect(trend(page)).toContainText("No earnings Jan 2016 to compare");
  await expect(trend(page)).not.toContainText("%");
  await page.goto(M("2016-01")); // 0 vs Dec 2015 (445) = -100%
  await expect(received(page)).toHaveText(fmt(0));
  await expect(trend(page)).toContainText("-100%");
  // the current month is still in progress: no misleading %
  await page.goto("/earnings");
  const now = kl(0).slice(0, 7);
  const [y, m] = now.split("-").map(Number);
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const pd = new Date(Date.UTC(y, m - 2, 1));
  const prev = `${MON[pd.getUTCMonth()]} ${pd.getUTCFullYear()}`;
  await expect(trend(page)).toContainText("Month in progress");
  await expect(trend(page)).toContainText(` in ${prev}`);
  await expect(trend(page)).not.toContainText("%");
});

test("month navigation: previous/next, period label, no next past the current month, Month/Year tabs", async ({ page }) => {
  await page.goto(M("2016-03"));
  await page.getByTestId("earnings-prev").click();
  await expect(page).toHaveURL(/m=2016-02/);
  await expect(page.getByTestId("earnings-period")).toHaveText("February 2016");
  await expect(received(page)).toHaveText(fmt(200));
  const period = page.getByTestId("earnings-period");
  await page.getByTestId("earnings-prev").click();
  await expect(period).toHaveText("January 2016");
  await page.getByTestId("earnings-prev").click();
  await expect(period).toHaveText("December 2015"); // across the year boundary
  await expect(received(page)).toHaveText(fmt(445));
  for (const label of ["January 2016", "February 2016", "March 2016"]) {
    await page.getByTestId("earnings-next").click();
    await expect(period).toHaveText(label);
  }
  await expect(page.getByTestId("earnings-period")).toHaveText("March 2016");
  await expect(received(page)).toHaveText(fmt(550));
  // the current month has no Next arrow; a future month in the URL is clamped by the same rule (still renders)
  await page.goto("/earnings");
  await expect(page.getByTestId("earnings-next")).toHaveCount(0);
  await expect(page.getByTestId("earnings-prev")).toBeVisible();
  await expect(page.getByTestId("earnings-tab-month")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("earnings-tab-year")).toHaveAttribute("aria-selected", "false");
  await page.getByTestId("earnings-tab-year").click();
  await expect(page).toHaveURL(/view=year/);
  await expect(page.getByTestId("earnings-tab-year")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("earnings-period")).toHaveText(kl(0).slice(0, 4));
  await page.getByTestId("earnings-tab-month").click();
  await expect(page.getByTestId("earnings-tab-month")).toHaveAttribute("aria-selected", "true");
  await page.goto("/earnings?view=month&m=garbage");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Money"); // junk month ignored
  await expect(page.getByTestId("earnings-next")).toHaveCount(0);
});

test("year view: total, trend vs last year, month chart, top sources, navigation", async ({ page }) => {
  await page.goto(Y(2016));
  await expect(page.getByTestId("earnings-period")).toHaveText("2016");
  // Feb 200 + Mar 550 + Apr 80 + May 60
  await expect(received(page)).toHaveText(fmt(890));
  // 2015 only has the 445 from December -> exactly +100%
  await expect(trend(page)).toContainText("+100%");
  await expect(trend(page)).toContainText("vs 2015");
  // twelve bars, one per month; the readout starts on the last month with money (May)
  await expect(page.locator('[data-testid^="bar-2016-"]')).toHaveCount(12);
  await expect(readout(page)).toContainText("May 2016");
  await expect(readout(page)).toContainText(fmt(60));
  // top sources: invoice categories + Freelance, biggest first; voided Product Photography missing
  const src = page.getByTestId("earnings-sources");
  await expect(src).toContainText("Wedding Photography");
  await expect(src).toContainText(fmt(500)); // A: 200 + 300 in 2016
  await expect(src).toContainText("Freelance");
  await expect(src).toContainText(fmt(390)); // 250 + 80 + 60
  const names = await src.locator("li .flex span:first-child").allInnerTexts();
  expect(names.slice(0, 2)).toEqual(["Wedding Photography", "Freelance"]);
  // previous / next year
  await page.getByTestId("earnings-prev").click();
  await expect(page.getByTestId("earnings-period")).toHaveText("2015");
  await expect(received(page)).toHaveText(fmt(445));
  await expect(trend(page)).toContainText("No earnings");
  await page.getByTestId("earnings-next").click();
  await expect(page.getByTestId("earnings-period")).toHaveText("2016");
  await page.getByTestId("earnings-next").click();
  await expect(page.getByTestId("earnings-period")).toHaveText("2017");
  await expect(received(page)).toHaveText(fmt(0));
  await expect(page.getByTestId("earnings-sources")).toHaveCount(0); // nothing received, no sources card
  // this year: no Next, still-to-collect card present; past years have no still-to-collect card
  await page.goto(`/earnings?view=year`);
  await expect(page.getByTestId("earnings-next")).toHaveCount(0);
  await expect(page.getByTestId("earnings-collect")).toBeVisible();
  await page.goto(Y(2016));
  await expect(page.getByTestId("earnings-collect")).toHaveCount(0);
  await page.goto(M("2016-03"));
  await expect(page.getByTestId("earnings-collect")).toHaveCount(0);
  // a year outside the allowed range falls back to this year
  await page.goto(`/earnings?view=year&y=1999`);
  await expect(page.getByTestId("earnings-period")).toHaveText(kl(0).slice(0, 4));
});

test("chart: bars are buttons; clicking (or pressing Enter on) a bar updates the readout", async ({ page }) => {
  await page.goto(M("2016-03"));
  await expect(page.getByTestId("earnings-chart")).toBeVisible();
  const bars = page.locator('[data-testid^="bar-"]');
  await expect(bars).toHaveCount(7); // Sep 2015 .. Mar 2016
  await expect(bars.first()).toHaveAttribute("data-testid", "bar-2015-09");
  await expect(bars.last()).toHaveAttribute("data-testid", "bar-2016-03");
  for (const b of await bars.all()) await expect(b).toHaveAttribute("role", "button");
  await expect(page.getByTestId("bar-2016-03")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("bar-2016-02")).toHaveAttribute("aria-pressed", "false");
  await expect(readout(page)).toContainText("Mar 2016");

  await page.getByTestId("bar-2016-02").click();
  await expect(readout(page)).toContainText("Feb 2016");
  await expect(readout(page)).toContainText(fmt(200));
  await expect(readout(page)).toContainText(`My jobs ${fmt(200)}`);
  await expect(readout(page)).toContainText(`Freelance ${fmt(0)}`);
  await expect(page.getByTestId("bar-2016-02")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("bar-2016-03")).toHaveAttribute("aria-pressed", "false");

  await page.getByTestId("bar-2015-12").click();
  await expect(readout(page)).toContainText("Dec 2015");
  await expect(readout(page)).toContainText(fmt(445));

  await page.getByTestId("bar-2016-03").focus();
  await page.keyboard.press("Enter");
  await expect(readout(page)).toContainText("Mar 2016");
  await expect(readout(page)).toContainText(fmt(550));
  await expect(readout(page)).toContainText(`Freelance ${fmt(250)}`);
  await page.getByTestId("bar-2015-09").focus();
  await page.keyboard.press("Space");
  await expect(readout(page)).toContainText("Sep 2015");
  await expect(readout(page)).toContainText(fmt(0));
  // each bar has an accessible description with the same figures
  await expect(page.getByTestId("bar-2016-03")).toHaveAttribute("aria-label", new RegExp(`Mar 2016: ${fmt(550).replace(/[.]/g, "\\.")}`));
  // the readout does not change when the period changes: navigating resets it to the selected month
  await page.getByTestId("earnings-prev").click();
  await expect(readout(page)).toContainText("Feb 2016");
  // year view: click a month bar
  await page.goto(Y(2016));
  await page.getByTestId("bar-2016-04").click();
  await expect(readout(page)).toContainText("Apr 2016");
  await expect(readout(page)).toContainText(`Freelance ${fmt(80)}`);
  await page.getByTestId("bar-2016-01").click();
  await expect(readout(page)).toContainText(fmt(0));
  // stacked: both series are drawn for a month with both kinds of income
  await page.goto(M("2016-03"));
  const rects = await page.getByTestId("bar-2016-03").locator("rect").evaluateAll((rs) => rs.map((r) => r.getAttribute("fill")));
  expect(rects).toContain("var(--chart-a)");
  expect(rects).toContain("var(--chart-b)");
  await page.goto(M("2016-04"));
  const rects2 = await page.getByTestId("bar-2016-04").locator("rect").evaluateAll((rs) => rs.map((r) => r.getAttribute("fill")));
  expect(rects2).toContain("var(--chart-a)"); // Freelance, same as Home
  expect(rects2).not.toContain("var(--chart-b)");
});

test("'View as table': collapsed by default, rows match the figures", async ({ page }) => {
  await page.goto(M("2016-03"));
  const table = page.getByTestId("earnings-table");
  await expect(table.locator("table")).toBeHidden();
  await table.locator("summary").click();
  await expect(table.locator("table")).toBeVisible();
  await expect(table.locator("tbody tr")).toHaveCount(7);
  await expect(table.locator("thead")).toContainText("My jobs");
  await expect(table.locator("thead")).toContainText("Freelance");
  const row = (label: string) => table.locator("tbody tr").filter({ hasText: label });
  const cells = async (label: string) => (await row(label).locator("td").allInnerTexts()).map((t) => t.trim());
  expect(await cells("Mar 2016")).toEqual(["Mar 2016", fmt(300), fmt(250), fmt(550)]);
  expect(await cells("Feb 2016")).toEqual(["Feb 2016", fmt(200), fmt(0), fmt(200)]);
  expect(await cells("Dec 2015")).toEqual(["Dec 2015", fmt(445), fmt(0), fmt(445)]);
  expect(await cells("Jan 2016")).toEqual(["Jan 2016", fmt(0), fmt(0), fmt(0)]);
  // year view: 12 rows, April's job counted by shoot date (no paid date)
  await page.goto(Y(2016));
  await page.getByTestId("earnings-table").locator("summary").click();
  await expect(page.getByTestId("earnings-table").locator("tbody tr")).toHaveCount(12);
  const ycells = (await page.getByTestId("earnings-table").locator("tbody tr").filter({ hasText: "Apr 2016" }).locator("td").allInnerTexts()).map((t) => t.trim());
  expect(ycells).toEqual(["Apr 2016", fmt(0), fmt(80), fmt(80)]);
  const may = (await page.getByTestId("earnings-table").locator("tbody tr").filter({ hasText: "May 2016" }).locator("td").allInnerTexts()).map((t) => t.trim());
  expect(may).toEqual(["May 2016", fmt(0), fmt(60), fmt(60)]); // paid in May even though shot in March
});

test("freelance rules: by paid date, else shoot date; unpaid never counts as received", async ({ page }) => {
  // the RM 700 unpaid job (Mar) and the RM 60 job (shot Mar, paid May) are not in March; the 80 job without a paid date is in April
  await page.goto(M("2016-03"));
  await expect(readout(page)).toContainText(`Freelance ${fmt(250)}`);
  await page.goto(M("2016-04"));
  await expect(readout(page)).toContainText(`Freelance ${fmt(80)}`);
  await page.goto(M("2016-05"));
  await expect(readout(page)).toContainText(`Freelance ${fmt(60)}`);
  // marking the unpaid job paid (UI, paid date Jun 2016) moves RM 700 into June and out of nowhere else
  await page.goto(`/gigs/${ids["unpaid mar"]}/edit`);
  await page.waitForFunction(() => Object.keys(document.querySelector("[data-testid=gig-name]")!).some((k) => k.startsWith("__reactProps")));
  await page.getByTestId("gig-paid").check();
  await page.getByTestId("gig-paid-date").fill("2016-06-09");
  await page.getByTestId("gig-save").click();
  await expectSaved(page);
  await page.goto(M("2016-06"));
  await expect(received(page)).toHaveText(fmt(700));
  await page.goto(M("2016-03"));
  await expect(readout(page)).toContainText(`Freelance ${fmt(250)}`);
  // and back to unpaid: it leaves June again
  await page.goto(`/gigs/${ids["unpaid mar"]}/edit`);
  await page.waitForFunction(() => Object.keys(document.querySelector("[data-testid=gig-name]")!).some((k) => k.startsWith("__reactProps")));
  await page.getByTestId("gig-paid").uncheck();
  await page.getByTestId("gig-save").click();
  await expectSaved(page);
  await page.goto(M("2016-06"));
  await expect(received(page)).toHaveText(fmt(0));
});

test("still to collect: sent invoice balances + unpaid freelance jobs; drafts, void and paid are excluded", async ({ page }) => {
  // invoice A still owes 55; the RM 700 job is unpaid; B is void; paid jobs do not count
  const c = await collect(page);
  expect(c.invoices).toBeCloseTo(base.invoices + 55, 2);
  expect(c.freelance).toBeCloseTo(base.freelance + 700, 2);
  expect(c.total).toBeCloseTo(base.total + 755, 2);
  expect(c.total).toBeCloseTo(c.invoices + c.freelance, 2);
  // a draft invoice is not money to collect
  const client = (await sql<{ name: string }>("select name from clients where name like $1 limit 1", [`${TAG}%`]))[0].name;
  const draft = await quickInvoice(page, { client, rate: 333 });
  expect((await collect(page)).total).toBeCloseTo(base.total + 755, 2);
  // sending it makes it collectable; making it overdue shows in the overdue breakdown
  await page.goto(`/invoices/${draft.id}`);
  await page.getByTestId("doc-mark-sent").click();
  await expect(page.getByTestId("doc-status")).not.toHaveText("Draft");
  await sql("update documents set issue_date = current_date - 30, due_date = current_date - 10 where id = $1", [draft.id]);
  const o = await collect(page);
  expect(o.invoices).toBeCloseTo(base.invoices + 55 + 333, 2);
  expect(o.overdue).toBeCloseTo(base.overdue + 333, 2);
  await expect(page.getByTestId("earnings-collect")).toContainText("overdue");
  // a new unpaid job dated this month is collectable but not "received"; paying it flips that
  await page.goto("/earnings");
  const recBefore = num(await received(page).innerText());
  await createGig(page, { name: `${TAG} not shot yet`, amount: "999", date: kl(0) }); // Upcoming, not "to collect"
  expect((await collect(page)).total).toBeCloseTo(o.total, 2);
  await deleteGig(page, await gigId(page, `${TAG} not shot yet`));
  await createGig(page, { name: `${TAG} this month`, amount: "123.45", date: kl(-1) });
  const g = await collect(page);
  expect(g.freelance).toBeCloseTo(o.freelance + 123.45, 2);
  expect(g.total).toBeCloseTo(o.total + 123.45, 2);
  expect(num(await received(page).innerText())).toBeCloseTo(recBefore, 2);
  const gid = await gigId(page, `${TAG} this month`);
  await page.goto(`/gigs/${gid}/edit`);
  await page.waitForFunction(() => Object.keys(document.querySelector("[data-testid=gig-name]")!).some((k) => k.startsWith("__reactProps")));
  await page.getByTestId("gig-paid").check();
  await page.getByTestId("gig-save").click();
  await expectSaved(page);
  const g2 = await collect(page);
  expect(g2.freelance).toBeCloseTo(o.freelance, 2);
  expect(num(await received(page).innerText())).toBeCloseTo(recBefore + 123.45, 2);
  // the card links to the places where the money is
  await page.getByTestId("earnings-collect").getByRole("link", { name: "Invoices" }).click();
  await expect(page).toHaveURL(/\/money\?tab=invoices$/);
  await page.goto("/earnings");
  await page.getByTestId("earnings-collect").getByRole("link", { name: "Freelance jobs" }).click();
  await expect(page).toHaveURL(/\/freelance\?filter=unpaid$/);
  await deleteGig(page, gid);
});

test("a payment dated today is in the current month and survives the month/year switch consistently", async ({ page }) => {
  await page.goto("/earnings");
  const m0 = num(await received(page).innerText());
  const client = (await sql<{ name: string }>("select name from clients where name like $1 limit 1", [`${TAG}%`]))[0].name;
  const inv = await quickInvoice(page, { client, rate: 75, send: true });
  await recordPay(page, 75);
  await expect(page.getByTestId("doc-status")).toHaveText("Paid");
  await page.goto("/earnings");
  expect(num(await received(page).innerText())).toBeCloseTo(m0 + 75, 2);
  await page.getByTestId("earnings-tab-year").click();
  const y1 = num(await received(page).innerText());
  expect(y1).toBeGreaterThanOrEqual(m0 + 75); // the year always contains the month
  // same figure as Home's summary card
  await page.goto("/");
  expect(num(await page.getByTestId("stat-paid-month").innerText())).toBeCloseTo(m0 + 75, 2);
  await sql("delete from documents where id = $1", [inv.id]);
});

test("no horizontal overflow at 390px on both views; chart fits", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of [M("2016-03"), Y(2016), "/earnings"]) {
    await page.goto(path);
    await expect(page.getByTestId("earnings-chart")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), path).toBeLessThanOrEqual(0);
    const b = (await page.getByTestId("earnings-chart").boundingBox())!;
    expect(b.x + b.width).toBeLessThanOrEqual(390.5);
  }
  for (const id of ["earnings-tab-month", "earnings-tab-year", "earnings-prev"]) {
    const b = (await page.getByTestId(id).boundingBox())!;
    expect(b.height).toBeGreaterThanOrEqual(44);
  }
});
