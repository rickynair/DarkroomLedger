import { test, expect, type Page } from "@playwright/test";
import { createClient, fmt, kl, parseRm, quickInvoice, recordPay } from "./docs";
import { sql } from "./dbx";
import { createBooking, openMore } from "./bk";
import { createGig } from "./gigs-util";

// Profit = received (jobs + freelance, by paid date) - booking costs paid (by paid date) - expenses (by spent date).
// Maths are checked in June/July 2013, which no other spec uses. Everything is tagged "DPX" and removed by SQL.
test.describe.configure({ mode: "serial" });

const TAG = "DPX";
const UNICODE_NAME = `${TAG} 陈大文`;
const P = (ym: string) => `/earnings?view=month&m=${ym}&mode=profit`;

async function cleanup() {
  await sql("delete from expenses where vendor like $1 or note like $1", [`${TAG}%`]);
  await sql("delete from documents where client_id in (select id from clients where name like $1)", [`${TAG}%`]);
  await sql("delete from bookings where title like $1", [`${TAG}%`]);
  await sql("delete from clients where name like $1", [`${TAG}%`]);
  await sql("delete from freelance_gigs where name like $1", [`${TAG}%`]);
}
test.beforeAll(cleanup);
test.afterAll(cleanup);

const num = (p: Page, id: string) => p.getByTestId(id).innerText().then(parseRm);
const ids: { booking: number; invA: number; invVoid: number; numA: string; numVoid: string } = { booking: 0, invA: 0, invVoid: 0, numA: "", numVoid: "" };

test("expenses: quick-add, validation, edit, delete, month totals", async ({ page }) => {
  await page.goto("/earnings/expenses?m=2013-05");
  await expect(page.getByTestId("expenses-empty")).toBeVisible();
  // a bad amount is refused with a plain message
  await page.getByTestId("expense-amount").first().fill("abc");
  await page.getByTestId("expense-save").first().click();
  await expect(page.getByTestId("expense-error")).toContainText("Amount must be like 45 or 45.50");
  // add two (the date defaults to the 1st of the month being browsed)
  const add = page.getByTestId("expense-add-form");
  await expect(add.getByTestId("expense-date")).toHaveValue("2013-05-01");
  await add.getByTestId("expense-amount").fill("120.50");
  await add.getByTestId("expense-date").fill("2013-05-10");
  await add.getByTestId("expense-category").selectOption("Gear");
  await add.getByTestId("expense-vendor").fill(`${TAG} Camera Shop`);
  await add.getByTestId("expense-save").click();
  await expect(page.getByTestId("expenses-list").locator("li")).toHaveCount(1);
  await expect(add.getByTestId("expense-amount")).toHaveValue(""); // form reset after a successful add
  await add.getByTestId("expense-amount").fill("30");
  await add.getByTestId("expense-date").fill("2013-05-20");
  await add.getByTestId("expense-category").selectOption("Software");
  await add.getByTestId("expense-vendor").fill(`${TAG} Editor app`);
  await add.getByTestId("expense-save").click();
  await expect(page.getByTestId("expenses-list").locator("li")).toHaveCount(2);
  await expect(page.getByTestId("expenses-total")).toHaveText(fmt(150.5));
  await expect(page.getByTestId("expenses-by-category")).toContainText("Gear RM 120.50");
  // newest first
  await expect(page.getByTestId("expenses-list").locator("li").first()).toContainText(`${TAG} Editor app`);

  // edit the camera purchase
  const row = page.getByTestId("expenses-list").locator("li").filter({ hasText: `${TAG} Camera Shop` });
  await row.locator("summary").first().click();
  await row.getByTestId("expense-amount").fill("100");
  await row.getByTestId("expense-category").selectOption("Props");
  await row.getByTestId("expense-save").click();
  await expect(row.getByTestId("expense-saved")).toBeVisible();
  await expect(page.getByTestId("expenses-total")).toHaveText(fmt(130));
  await expect(row).toContainText("Props");

  // delete the software one
  const row2 = page.getByTestId("expenses-list").locator("li").filter({ hasText: `${TAG} Editor app` });
  await row2.locator("summary").first().click();
  page.once("dialog", (d) => d.accept());
  await row2.getByTestId("expense-delete").click();
  await expect(page.getByTestId("expenses-list").locator("li")).toHaveCount(1);
  await expect(page.getByTestId("expenses-total")).toHaveText(fmt(100));
  expect((await sql("select count(*)::int n from expenses where vendor like $1", [`${TAG}%`]))[0].n).toBe(1);

  // month navigation and the DB constraint list
  await page.getByTestId("expenses-next").click();
  await expect(page.getByTestId("expenses-period")).toHaveText("June 2013");
  await expect(page.getByTestId("expenses-empty")).toBeVisible();
  await expect(sql("insert into expenses (amount, category) values (1, 'Nonsense')")).rejects.toThrow();
  await sql("delete from expenses where vendor like $1", [`${TAG}%`]);
});

test("setup: invoices, payments, booking costs, expenses and a freelance job in June/July 2013", async ({ page }) => {
  await cleanup();
  const client = await createClient(page, { name: UNICODE_NAME, name2: "செல்வி" });
  ids.booking = await createBooking(page, { title: `${TAG} wedding` });

  const a = await quickInvoice(page, { client: client.label, rate: 1000, category: "Wedding Photography", send: true });
  ids.invA = a.id; ids.numA = a.number;
  await recordPay(page, 600, { date: "2013-06-05", method: "Bank transfer" });
  await expect(page.getByTestId("payment-ok")).toBeVisible();
  const v = await quickInvoice(page, { client: client.label, rate: 500, category: "Product Photography", send: true });
  ids.invVoid = v.id; ids.numVoid = v.number;
  await recordPay(page, 100, { date: "2013-06-07" });
  await expect(page.getByTestId("payment-ok")).toBeVisible();
  await sql("update documents set issue_date = '2013-06-01' where id = any($1::int[])", [[a.id, v.id]]);
  await sql("update documents set booking_id = $1 where id = $2", [ids.booking, a.id]);
  await sql("update documents set status = 'void' where id = $1", [v.id]);

  await sql(
    `insert into booking_costs (booking_id, kind, payee, role, amount, paid, paid_date, due_date) values
       ($1,'freelancer','${TAG} Second shooter','2nd shooter',200,true,'2013-06-10',null),
       ($1,'editor','${TAG} Editor','',150,false,null,'2013-06-30'),
       ($1,'vendor','${TAG} Printer','',50,true,null,'2013-06-20')`,
    [ids.booking],
  ); // the last one is paid with no paid date: it counts on its due date
  await sql(
    `insert into expenses (spent_date, amount, category, vendor, booking_id) values
       ('2013-06-15', 80, 'Travel', '${TAG} Petrol', null),
       ('2013-06-18', 20, 'Props', '${TAG} Flowers', $1),
       ('2013-07-01', 30, 'Software', '${TAG} Plugin', null)`,
    [ids.booking],
  );
  await createGig(page, { name: `${TAG} gig`, amount: "100", date: "2013-06-12", paid: true, paidDate: "2013-06-12" });
});

test("profit view (month): received - costs paid - expenses, margin, still to pay", async ({ page }) => {
  const before = await sql<{ s: string }>("select coalesce(sum(amount),0)::text s from booking_costs where not paid and booking_id <> $1", [ids.booking]);
  await page.goto(P("2013-06"));
  await expect(page.getByTestId("earnings-mode-profit")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("earnings-received")).toHaveText(fmt(700)); // existing figure is untouched: 600 + 100 freelance (void payment excluded)
  await expect(page.getByTestId("earnings-chart")).toBeVisible(); // the income chart is still there
  await expect(page.getByTestId("profit-received")).toHaveText(fmt(700));
  await expect(page.getByTestId("profit-costs")).toHaveText(fmt(250)); // 200 + 50 (on its due date); 150 unpaid is not a cost yet
  await expect(page.getByTestId("profit-expenses")).toHaveText(fmt(100));
  await expect(page.getByTestId("profit-total")).toHaveText(fmt(350));
  await expect(page.getByTestId("profit-margin")).toHaveText("50%");
  expect(await num(page, "profit-topay")).toBeCloseTo(150 + Number(before[0].s), 2);
  await expect(page.getByTestId("profit-bar-2013-06")).toBeVisible();
  await expect(page.getByTestId("profit-table")).toContainText("Jun 2013");

  // July: no income, 30 of expenses -> a loss, shown as such
  await page.goto(P("2013-07"));
  await expect(page.getByTestId("profit-total")).toHaveText(fmt(-30));
  await expect(page.getByTestId("profit-total")).toHaveClass(/text-badtext/);
  await expect(page.getByTestId("profit-margin")).toHaveText("—");

  // mode and period are kept when moving between months, and the plain view has no profit card
  await page.getByTestId("earnings-prev").click();
  await expect(page).toHaveURL(/m=2013-06&mode=profit/);
  await page.getByTestId("earnings-mode-received").click();
  await expect(page.getByTestId("profit-card")).toHaveCount(0);
  await expect(page).toHaveURL(/m=2013-06/);
});

test("profit view (year) and links to expenses and the accountant downloads", async ({ page }) => {
  await page.goto("/earnings?view=year&y=2013&mode=profit");
  await expect(page.getByTestId("profit-received")).toHaveText(fmt(700));
  await expect(page.getByTestId("profit-costs")).toHaveText(fmt(250));
  await expect(page.getByTestId("profit-expenses")).toHaveText(fmt(130));
  await expect(page.getByTestId("profit-total")).toHaveText(fmt(320));
  await expect(page.getByTestId("profit-margin")).toHaveText("46%"); // 320 / 700
  await page.getByTestId("earnings-link-expenses").click();
  await expect(page).toHaveURL(/\/earnings\/expenses$/);
  await page.goto("/earnings");
  await page.getByTestId("earnings-link-accountant").click();
  await expect(page).toHaveURL(/\/settings\?advanced=1#accountant/);
  await expect(page.getByTestId("acct-invoices")).toBeVisible();
});

test("booking detail shows the per-booking profit card", async ({ page }) => {
  await page.goto(`/bookings/${ids.booking}`);
  await openMore(page, "costs-more");
  await expect(page.getByTestId("booking-profit-invoiced")).toHaveText(fmt(1000));
  await expect(page.getByTestId("booking-profit-received")).toHaveText(fmt(600));
  await expect(page.getByTestId("booking-profit-costs-paid")).toHaveText(fmt(250));
  await expect(page.getByTestId("booking-profit-costs-topay")).toHaveText(fmt(150));
  await expect(page.getByTestId("booking-profit-expenses")).toHaveText(fmt(20));
  await expect(page.getByTestId("booking-profit-sofar")).toHaveText(fmt(330)); // 600 - 250 - 20
  await expect(page.getByTestId("booking-profit-expected")).toHaveText(fmt(580)); // 1000 - 400 - 20
  await expect(page.getByTestId("booking-profit")).toContainText("(58%)");
});

test("accountant CSVs: BOM, headers, rows, void and excluded rows, Malaysia year", async ({ page }) => {
  const get = async (name: string, q = "year=2013") => {
    const r = await page.request.get(`/settings/export/${name}.csv?${q}`);
    expect(r.status()).toBe(200);
    expect(r.headers()["content-type"]).toContain("text/csv");
    expect(r.headers()["content-disposition"]).toContain(`darkroom-ledger-${name}-`);
    const buf = await r.body();
    expect([...buf.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]); // UTF-8 BOM so Excel reads RM / Chinese / Tamil names
    return buf.toString("utf8").slice(1).split("\r\n").filter(Boolean);
  };

  const inv = await get("invoices");
  expect(inv[0]).toBe("Invoice no,Client,Issue date,Due date,Status,Subtotal,Discount,Tax,Total,Paid,Balance,Category");
  const rowA = inv.find((l) => l.startsWith(ids.numA + ","))!;
  expect(rowA).toBe(`${ids.numA},${UNICODE_NAME} & செல்வி,2013-06-01,${rowA.split(",")[3]},Partially Paid,1000.00,0.00,0.00,1000.00,600.00,400.00,Wedding Photography`);
  const rowV = inv.find((l) => l.startsWith(ids.numVoid + ","))!;
  expect(rowV).toContain(",Void,0.00,0.00,0.00,0.00,0.00,0.00,Product Photography"); // listed, but adds nothing to sums

  const pay = await get("payments");
  expect(pay[0]).toBe("Date,Invoice no,Client,Method,Reference / note,Amount");
  expect(pay).toContain(`2013-06-05,${ids.numA},${UNICODE_NAME} & செல்வி,Bank transfer,,600.00`);
  expect(pay.join("\n")).not.toContain(ids.numVoid); // payments on a void invoice are not income

  const exp = await get("expenses");
  expect(exp[0]).toBe("Date,Type,Category,Paid to,Note,Job,Receipt note,Amount");
  expect(exp).toContain(`2013-06-15,Expense,Travel,${TAG} Petrol,,,,80.00`);
  expect(exp).toContain(`2013-06-18,Expense,Props,${TAG} Flowers,,${TAG} wedding,,20.00`);
  expect(exp).toContain(`2013-06-10,Booking cost,Freelancer,${TAG} Second shooter,2nd shooter,${TAG} wedding,,200.00`);
  expect(exp.some((l) => l.includes(`${TAG} Printer`) && l.startsWith("2013-06-20,"))).toBe(true); // paid, no paid date: due date
  expect(exp.join("\n")).not.toContain(`${TAG} Editor,`); // unpaid costs are not expenses yet

  const sum = await get("summary");
  expect(sum[0]).toBe("Month,Invoiced,Received (invoices),Received (freelance),Total received,Booking costs paid,Other expenses,Profit");
  expect(sum).toContain("Jun 2013,1000.00,600.00,100.00,700.00,250.00,100.00,350.00");
  expect(sum).toContain("Jul 2013,0.00,0.00,0.00,0.00,0.00,30.00,-30.00");
  expect(sum).toContain("Total,1000.00,600.00,100.00,700.00,250.00,130.00,320.00");
  expect(sum).toHaveLength(14); // header + 12 months + total

  // an unparseable year falls back to the current year instead of failing
  const cur = await get("summary", "year=banana");
  expect(cur[1]).toContain(kl(0).slice(0, 4));
  const none = await get("invoices", "year=2012");
  expect(none).toHaveLength(1);
});

test("accountant CSVs ignore soft-deleted payments when payments.deleted_at exists", async ({ page }) => {
  const had = (await sql("select 1 from information_schema.columns where table_name = 'payments' and column_name = 'deleted_at'")).length > 0;
  if (!had) await sql("alter table payments add column deleted_at timestamptz");
  try {
    await sql("update payments set deleted_at = now() where document_id = $1", [ids.invA]);
    const r = await page.request.get("/settings/export/payments.csv?year=2013");
    expect(await r.text()).not.toContain(ids.numA);
  } finally {
    await sql("update payments set deleted_at = null where document_id = $1", [ids.invA]);
    if (!had) await sql("alter table payments drop column deleted_at");
  }
  const again = await page.request.get("/settings/export/payments.csv?year=2013");
  expect(await again.text()).toContain(ids.numA);
});

test("accountant card in Settings: year select drives the four download links; CSV routes need login", async ({ page, browser }) => {
  await page.goto("/settings?advanced=1");
  await page.getByTestId("acct-year").selectOption("2013");
  for (const n of ["invoices", "payments", "expenses", "summary"])
    await expect(page.getByTestId(`acct-${n}`)).toHaveAttribute("href", `/settings/export/${n}.csv?year=2013`);
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("acct-summary").click()]);
  expect(dl.suggestedFilename()).toBe("darkroom-ledger-summary-2013.csv");

  const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const r = await ctx.request.get(new URL("/settings/export/invoices.csv?year=2013", page.url()).toString(), { maxRedirects: 0 });
  expect([301, 302, 303, 307, 308, 401]).toContain(r.status());
  expect(await r.text()).not.toContain(ids.numA);
  await ctx.close();
});

test("phone layout (390px): profit view, expenses and settings have no sideways scroll and big tap targets", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const url of [P("2013-06"), "/earnings/expenses", "/settings", `/bookings/${ids.booking}`]) {
    await page.goto(url);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over, url).toBeLessThanOrEqual(0);
  }
  await page.goto("/earnings/expenses");
  for (const id of ["expense-save", "expense-amount", "expense-category"]) {
    const box = await page.getByTestId(id).first().boundingBox();
    expect(box!.height, id).toBeGreaterThanOrEqual(43);
  }
  await page.goto("/settings?advanced=1");
  const box = await page.getByTestId("acct-invoices").boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(43);
});
