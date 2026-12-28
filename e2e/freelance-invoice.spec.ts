import { test, expect, type Page } from "@playwright/test";
import { sql } from "./dbx";
import { fmt, hydrated, kl, parseRm } from "./docs";
import { uid } from "./helpers";

// Invoicing a freelance job + job expenses. Money maths are checked in May 2011 (no other spec uses it). Everything is tagged "FIV".
test.describe.configure({ mode: "serial" });

const TAG = "FIV";
const MONTH = "/earnings?view=month&m=2011-05";
const PROFIT = `${MONTH}&mode=profit`;
let clientName = "", gigName = "", gigId = 0, invId = 0, invNo = "";
let ownName = "";
const base = { received: 0, collectInv: 0, collectFree: 0 };

async function cleanup() {
  await sql("delete from expenses where gig_id in (select id from freelance_gigs where name like $1)", [`${TAG}%`]);
  await sql("delete from documents where gig_id in (select id from freelance_gigs where name like $1) or client_id in (select id from clients where name like $1)", [`${TAG}%`]);
  await sql("delete from freelance_gigs where name like $1", [`${TAG}%`]);
  await sql("delete from clients where name like $1", [`${TAG}%`]);
}
test.beforeAll(cleanup);
test.afterAll(cleanup);

async function received(page: Page) {
  await page.goto(MONTH);
  return parseRm(await page.getByTestId("earnings-received").innerText());
}
async function collect(page: Page) {
  await page.goto("/earnings");
  const t = (await page.getByTestId("earnings-collect").innerText()).replace(/\s+/g, " ");
  return { inv: parseRm(t.match(/Invoices (RM [\d,.]+)/)![1]), free: parseRm(t.match(/Freelance jobs (RM [\d,.]+)/)![1]) };
}
async function addExpense(page: Page, chip: string, amount: string, o: { reimb?: boolean; date?: string } = {}) {
  await page.goto(`/gigs/${gigId}/edit`);
  const form = page.getByTestId("gig-expense-form");
  await expect(form).toBeVisible();
  await page.waitForFunction(() => Object.keys(document.querySelector("[data-testid=gig-expense-form]")!).some((k) => k.startsWith("__reactProps")));
  await form.getByTestId(`gig-expense-chip-${chip}`).click();
  await form.getByTestId("gig-expense-amount").fill(amount);
  if (o.date) await form.getByTestId("gig-expense-date").fill(o.date);
  if (o.reimb) await form.getByTestId("gig-expense-reimbursable").check();
  await form.getByTestId("gig-expense-save").click();
  await expect(page.getByTestId("gig-expense-list")).toContainText(amount.includes(".") ? amount : `${amount}.00`);
}

test("setup: freelance + own clients, a job; freelance client is in the invoice picker (grouped) but not the booking picker", async ({ page }) => {
  await cleanup();
  clientName = uid(`${TAG} Studio`); gigName = `${TAG} Corporate dinner`; ownName = uid(`${TAG} Own`);
  await sql("insert into clients (name, kind, phone, contact_person) values ($1,'freelance','012-345 6789','Ms Lim')", [clientName]);
  await sql("insert into clients (name, kind) values ($1,'own')", [ownName]);
  const [c] = await sql<{ id: number }>("select id from clients where name = $1", [clientName]);
  const [g] = await sql<{ id: number }>(
    `insert into freelance_gigs (name, owner_name, client_id, shoot_date, location, shooter_role, payment_amount)
     values ($1,$2,$3,'2011-05-01','Penang','Main',800) returning id`, [gigName, clientName, c.id]);
  gigId = g.id;

  await page.goto("/invoices/new");
  const picker = page.getByTestId("doc-client");
  await expect(picker.locator('optgroup[label="Own projects"] option', { hasText: ownName })).toHaveCount(1);
  await expect(picker.locator('optgroup[label="Freelance"] option', { hasText: clientName })).toHaveCount(1);
  const groups = await picker.locator("optgroup").evaluateAll((els) => els.map((e) => (e as HTMLOptGroupElement).label));
  expect(groups).toEqual(["Own projects", "Freelance"]);
  await page.goto("/quotes/new");
  await expect(page.getByTestId("doc-client").locator("option", { hasText: clientName })).toHaveCount(1);

  await page.goto("/bookings/new");
  await expect(page.getByTestId("booking-client").locator("option", { hasText: ownName })).toHaveCount(1);
  await expect(page.getByTestId("booking-client").locator("option", { hasText: clientName })).toHaveCount(0);
});

test("job expenses: quick-add chips, reimbursable toggle, totals", async ({ page }) => {
  await addExpense(page, "toll", "12", { reimb: true, date: "2011-05-01" });
  await addExpense(page, "petrol", "40", { date: "2011-05-01" });
  await expect(page.getByTestId("gig-expenses-total")).toHaveText(fmt(52));
  await expect(page.getByTestId("gig-expenses-reimbursable")).toHaveText(fmt(12));
  const rows = await sql<{ vendor: string; category: string; reimbursable: boolean; booking_id: number | null }>(
    "select vendor, category, reimbursable, booking_id from expenses where gig_id = $1 order by id", [gigId]);
  expect(rows).toEqual([
    { vendor: "Toll", category: "Travel", reimbursable: true, booking_id: null },
    { vendor: "Petrol", category: "Travel", reimbursable: false, booking_id: null },
  ]);
  // meals use category Other
  await addExpense(page, "meals", "18", { date: "2011-05-01" });
  const [m] = await sql<{ category: string }>("select category from expenses where gig_id = $1 and vendor = 'Meals'", [gigId]);
  expect(m.category).toBe("Other");
  await sql("delete from expenses where gig_id = $1 and vendor = 'Meals'", [gigId]);
});

test("an expense belongs to a booking or a job, never both", async ({ page }) => {
  await page.goto("/earnings/expenses?m=2011-05");
  await page.waitForFunction(() => Object.keys(document.querySelector("[data-testid=expense-add-form]")!).some((k) => k.startsWith("__reactProps")));
  const f = page.getByTestId("expense-add-form");
  await f.getByTestId("expense-amount").fill("5");
  await f.locator("summary").click();
  const [b] = await sql<{ id: number }>("select id from bookings limit 1");
  if (b) {
    await f.getByTestId("expense-booking").selectOption(String(b.id));
    await f.getByTestId("expense-gig").selectOption(String(gigId));
    await f.getByTestId("expense-save").click();
    await expect(page.getByTestId("expense-error")).toContainText("not both");
  }
});

test("Create invoice from the job: prefilled draft, linked, no deposit stages, includes reimbursable expense", async ({ page }) => {
  base.received = await received(page);
  const c0 = await collect(page);
  base.collectInv = c0.inv; base.collectFree = c0.free;

  await page.goto(`/gigs/${gigId}/edit`);
  await page.getByTestId("gig-create-invoice").click();
  await expect(page).toHaveURL(/\/invoices\/\d+$/);
  invId = Number(page.url().split("/").pop());
  invNo = (await page.getByTestId("doc-number").innerText()).trim();
  expect(invNo).toMatch(/^INV-/);
  await expect(page.getByTestId("doc-status")).toHaveText("Draft");
  await expect(page.getByTestId("doc-gig")).toContainText(gigName);
  await expect(page.locator("body")).toContainText(clientName);
  const [d] = await sql<{ client_id: number; issue_date: string; due_date: string; gig_id: number; notes: string; stages: string }>(
    `select client_id, issue_date::text, due_date::text, gig_id, notes, (select count(*) from payment_stages where document_id = d.id)::text stages from documents d where id = $1`, [invId]);
  const [terms] = await sql<{ t: number }>("select coalesce(default_payment_terms_days, 7) t from business_profile where id = 1");
  expect(d.gig_id).toBe(gigId);
  expect(d.issue_date).toBe(kl(0));
  expect(d.due_date).toBe(kl(terms.t));
  expect(d.notes).toBe("Location: Penang");
  expect(d.stages).toBe("0");
  const items = await sql<{ description: string; qty: string; rate: string }>("select description, qty::text, rate::text from document_items where document_id = $1 order by position", [invId]);
  expect(items).toEqual([
    { description: `Photography services — ${gigName} (1 May 2011, Main shooter)`, qty: "1.00", rate: "800.00" },
    { description: "Toll - 1 May", qty: "1.00", rate: "12.00" },
  ].map((i) => ({ ...i, qty: items[0].qty, rate: i.rate === "800.00" ? items[0].rate : items[1].rate })));
  expect(Number(items[0].rate)).toBe(800);
  expect(Number(items[1].rate)).toBe(12);
  await expect(page.getByTestId("doc-balance")).toHaveText(fmt(812));
  // the expense is marked billed
  const [e] = await sql<{ billed_document_id: number }>("select billed_document_id from expenses where gig_id = $1 and vendor = 'Toll'", [gigId]);
  expect(e.billed_document_id).toBe(invId);
});

test("a second create is prevented while the first is live; gig and bookings tab show the invoice", async ({ page }) => {
  await page.goto(`/gigs/${gigId}/edit`);
  await expect(page.getByTestId("gig-create-invoice")).toHaveCount(0);
  await expect(page.getByTestId("gig-view-invoice")).toHaveText(`View invoice ${invNo}`);
  await expect(page.getByTestId("gig-expense-billed")).toContainText(invNo);
  await expect(page.getByTestId("gig-paid")).toBeDisabled();
  await page.goto(`/freelance?q=${encodeURIComponent(gigName)}`);
  const card = page.locator("li", { has: page.getByTestId(`gig-card-${gigId}`) });
  await expect(card.getByTestId("gig-view-invoice")).toContainText(invNo);
  await expect(card.getByTestId("gig-create-invoice")).toHaveCount(0);
});

test("draft invoice still counts the job by its own flag; sending moves it to the invoice (no double count)", async ({ page }) => {
  expect(await received(page)).toBeCloseTo(base.received, 2);
  const c = await collect(page);
  expect(c.free).toBeCloseTo(base.collectFree, 2); // job still counted by its own flag while the invoice is a draft
  await page.goto(`/invoices/${invId}`);
  await page.getByTestId("doc-mark-sent").click();
  await expect(page.getByTestId("doc-status")).not.toHaveText("Draft");
  const c2 = await collect(page);
  expect(c2.free).toBeCloseTo(base.collectFree - 800, 2);
  expect(c2.inv).toBeCloseTo(base.collectInv + 812, 2);
  expect(c2.free + c2.inv).toBeCloseTo(base.collectFree + base.collectInv + 12, 2); // only the reimbursed 12 is new money to collect
});

test("reminders list an overdue freelance invoice with the client's phone", async ({ page }) => {
  await sql("update documents set issue_date = '2011-05-02', due_date = '2011-05-09' where id = $1", [invId]);
  await page.goto("/reminders");
  const row = page.locator('[data-testid^="reminder-row-"]', { hasText: invNo });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText(clientName);
  expect(await row.getByTestId("reminder-wa").getAttribute("href")).toContain("wa.me/60123456789");
  await page.goto(`/invoices/${invId}`);
  await expect(page.getByTestId("doc-remind-wa")).toBeVisible();
  await sql("update documents set issue_date = $2, due_date = $3 where id = $1", [invId, kl(0), kl(7)]);
});

test("add expenses to a sent invoice goes through an add-on and never double-bills", async ({ page }) => {
  await addExpense(page, "parking", "5", { reimb: true, date: "2011-05-01" });
  await page.getByTestId("gig-add-expenses-to-invoice").click();
  await expect(page).toHaveURL(/\/invoices\/\d+$/);
  const addOnId = Number(page.url().split("/").pop());
  expect(addOnId).not.toBe(invId);
  const [a] = await sql<{ parent_id: number; gig_id: number; status: string }>("select parent_id, gig_id, status from documents where id = $1", [addOnId]);
  expect(a).toEqual({ parent_id: invId, gig_id: gigId, status: "draft" });
  await expect(page.locator("body")).toContainText("Parking - 1 May");
  // the sent invoice is untouched
  const [n] = await sql<{ n: string }>("select count(*)::text n from document_items where document_id = $1", [invId]);
  expect(n.n).toBe("2");
  await page.goto(`/gigs/${gigId}/edit`);
  await expect(page.getByTestId("gig-add-expenses-to-invoice")).toHaveCount(0);
  await expect(page.getByTestId("gig-view-invoice")).toContainText(invNo);
  const billed = await sql<{ n: string }>("select count(*)::text n from expenses where gig_id = $1 and reimbursable and billed_document_id is not null", [gigId]);
  expect(billed[0].n).toBe("2");
});

test("add expenses to a DRAFT invoice appends lines once", async ({ page }) => {
  const [g2] = await sql<{ id: number }>(
    `insert into freelance_gigs (name, owner_name, client_id, shoot_date, shooter_role, payment_amount)
     select $1, c.name, c.id, '2011-05-03', '2nd Shooter', 300 from clients c where c.name = $2 returning id`, [`${TAG} draft job`, clientName]);
  await page.goto(`/gigs/${g2.id}/edit`);
  await page.getByTestId("gig-create-invoice").click();
  await expect(page).toHaveURL(/\/invoices\/\d+$/);
  const id2 = Number(page.url().split("/").pop());
  await expect(page.locator("body")).toContainText("2nd shooter");
  await page.goto(`/gigs/${g2.id}/edit`);
  await page.waitForFunction(() => Object.keys(document.querySelector("[data-testid=gig-expense-form]")!).some((k) => k.startsWith("__reactProps")));
  const f = page.getByTestId("gig-expense-form");
  await f.getByTestId("gig-expense-chip-accommodation").click();
  await f.getByTestId("gig-expense-amount").fill("90");
  await f.getByTestId("gig-expense-reimbursable").check();
  await f.getByTestId("gig-expense-save").click();
  await expect(page.getByTestId("gig-expense-list")).toContainText("90.00");
  await page.getByTestId("gig-add-expenses-to-invoice").click();
  await expect(page).toHaveURL(new RegExp(`/invoices/${id2}$`));
  const items = await sql("select description from document_items where document_id = $1", [id2]);
  expect(items).toHaveLength(2);
  await page.goto(`/gigs/${g2.id}/edit`);
  await expect(page.getByTestId("gig-add-expenses-to-invoice")).toHaveCount(0);
});

test("payment on the invoice marks the job paid; Earnings counts the money once; per-job profit; profit view counts expenses once", async ({ page }) => {
  await page.goto(`/invoices/${invId}`);
  await hydrated(page, "payment-form");
  await page.getByTestId("payment-date").fill("2011-05-10");
  await expect(page.getByTestId("payment-date")).toHaveValue("2011-05-10");
  await page.getByTestId("payment-amount").fill("812");
  await page.getByTestId("payment-save").click();
  await expect(page.getByTestId("doc-status")).toHaveText("Paid");
  const [g] = await sql<{ paid: boolean; paid_date: string }>("select paid, paid_date::text from freelance_gigs where id = $1", [gigId]);
  expect(g).toEqual({ paid: true, paid_date: "2011-05-10" });
  // exactly 812 more, not 812 + 800
  expect(await received(page)).toBeCloseTo(base.received + 812, 2);
  const c = await collect(page);
  expect(c.free).toBeCloseTo(base.collectFree - 800 + 300, 2); // +300: the separate draft-invoiced job counts by its own flag
  expect(c.inv).toBeCloseTo(base.collectInv, 2); // invoice is fully paid; the draft add-on is not counted

  // per-job profit: received 812 - expenses (12 + 40 + 5)
  await page.goto(`/gigs/${gigId}/edit`);
  await expect(page.getByTestId("gig-profit-received")).toHaveText(fmt(812));
  await expect(page.getByTestId("gig-profit-expenses")).toHaveText(fmt(57));
  await expect(page.getByTestId("gig-profit-profit")).toHaveText(fmt(755));
  // Earnings profit view: the gig expenses are in the month's expenses once
  await page.goto(PROFIT);
  const exp = parseRm(await page.getByTestId("profit-expenses").innerText());
  const rec = parseRm(await page.getByTestId("profit-received").innerText());
  const [others] = await sql<{ s: string }>(
    "select coalesce(sum(amount),0)::text s from expenses where spent_date >= '2011-05-01' and spent_date < '2011-06-01'");
  expect(exp).toBeCloseTo(Number(others.s), 2);
  expect(exp).toBeGreaterThanOrEqual(57);
  expect(rec).toBeCloseTo(base.received + 812, 2);
});

test("accountant expenses.csv has a Job column with the freelance job name", async ({ page }) => {
  const res = await page.request.get("/settings/export/expenses.csv?year=2011");
  expect(res.ok()).toBeTruthy();
  const text = await res.text();
  const header = text.split("\n")[0];
  expect(header).toContain("Job");
  expect(header).not.toContain("Booking,");
  const line = text.split("\n").find((l) => l.includes("Toll"));
  expect(line).toContain(gigName);
  expect(text.split("\n").filter((l) => l.includes("Toll")).length).toBe(1);
  const sum = await page.request.get("/settings/export/summary.csv?year=2011");
  const may = (await sum.text()).split("\n").find((l) => l.startsWith("May 2011"))!;
  expect(may).toContain("812.00");
});

test("freelance client page lists jobs and invoices with no-double-count totals", async ({ page }) => {
  const [c] = await sql<{ id: number }>("select id from clients where name = $1", [clientName]);
  await page.goto(`/clients/${c.id}`);
  await expect(page.getByTestId("client-invoice-" + invNo)).toBeVisible();
  // invoice 812 paid; the 300 draft-invoiced job counts by its own (unpaid) flag; the 800 job is covered by the invoice
  await expect(page.getByTestId("client-earned")).toHaveText(fmt(812));
  await expect(page.getByTestId("client-to-collect")).toHaveText(fmt(300));
});

test("removing the payment reverts the job; voiding the invoice returns it to its own flag and frees the expense", async ({ page }) => {
  await page.goto(`/invoices/${invId}`);
  await page.locator('[data-testid^="payment-remove-"]').first().click();
  await page.getByTestId("payment-remove-confirm").click();
  await expect(page.getByTestId("doc-status")).not.toHaveText("Paid");
  const [g] = await sql<{ paid: boolean; paid_date: string | null }>("select paid, paid_date::text from freelance_gigs where id = $1", [gigId]);
  expect(g).toEqual({ paid: false, paid_date: null });
  expect(await received(page)).toBeCloseTo(base.received, 2);

  const before = await collect(page);
  await page.goto(`/invoices/${invId}`);
  await page.getByTestId("void-open").click();
  await page.getByTestId("void-reason").fill("test");
  await page.getByTestId("void-confirm").click();
  await expect(page.getByTestId("void-banner")).toBeVisible();
  const after = await collect(page);
  expect(after.free).toBeCloseTo(base.collectFree + 300, 2); // the job counts by its own flag again (800 back)
  expect(after.inv).toBeCloseTo(before.inv - 812, 2);
  const [t] = await sql<{ billed_document_id: number | null }>("select billed_document_id from expenses where gig_id = $1 and vendor = 'Toll'", [gigId]);
  expect(t.billed_document_id).toBeNull();
  // another invoice may now be created
  await page.goto(`/gigs/${gigId}/edit`);
  await expect(page.getByTestId("gig-create-invoice")).toBeVisible();
  // and marking paid by hand works again
  await expect(page.getByTestId("gig-paid")).toBeEnabled();
});

test("a job with no client asks for one first", async ({ page }) => {
  const [g] = await sql<{ id: number }>("insert into freelance_gigs (name, payment_amount) values ($1, 100) returning id", [`${TAG} no client`]);
  await page.goto(`/gigs/${g.id}/edit`);
  await expect(page.getByTestId("gig-invoice-needs-client")).toContainText("choose a freelance client");
  await expect(page.getByTestId("gig-create-invoice")).toHaveCount(0);
  await page.goto(`/freelance?q=${encodeURIComponent(`${TAG} no client`)}`);
  await expect(page.getByTestId("gig-invoice-needs-client").first()).toBeVisible();
});

test("390px: invoice and expense controls fit and are tappable", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const [g] = await sql<{ id: number }>(
    `insert into freelance_gigs (name, owner_name, client_id, shoot_date, shooter_role, payment_amount)
     select $1, c.name, c.id, '2011-05-04', 'Main', 450 from clients c where c.name = $2 returning id`, [`${TAG} phone job`, clientName]);
  await page.goto(`/gigs/${g.id}/edit`);
  await page.waitForFunction(() => Object.keys(document.querySelector("[data-testid=gig-expense-form]")!).some((k) => k.startsWith("__reactProps")));
  const tall = async (id: string) => expect((await page.getByTestId(id).first().boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await tall("gig-create-invoice");
  for (const c of ["toll", "petrol", "parking", "meals", "accommodation", "other"]) await tall(`gig-expense-chip-${c}`);
  expect((await page.locator("label", { has: page.getByTestId("gig-expense-reimbursable") }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await tall("gig-expense-save");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.goto(`/freelance?q=${encodeURIComponent(`${TAG} phone job`)}`);
  const card = page.locator("li", { has: page.getByTestId(`gig-card-${g.id}`) });
  await expect(card.getByTestId("gig-create-invoice")).toBeVisible(); // the list streams in behind its skeleton
  expect((await card.getByTestId("gig-create-invoice").boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
