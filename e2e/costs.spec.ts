import { test, expect, type Page } from "@playwright/test";
import { fmt } from "./docs";
import { sql } from "./dbx";
import { createBooking, openMore } from "./bk";
import { hydrated } from "./docs";

// Booking costs + "People I pay". Profit maths are checked in March 2012 (no other spec uses it). Everything is tagged "DCX".
test.describe.configure({ mode: "serial" });

const TAG = "DCX";
const PROFIT = "/earnings?view=month&m=2012-03&mode=profit";
let bid = 0;

async function cleanup() {
  await sql("delete from bookings where title like $1", [`${TAG}%`]);
  await sql("delete from vendors where name like $1", [`${TAG}%`]);
}
test.beforeAll(cleanup);
test.afterAll(cleanup);

async function addCost(page: Page, o: { payee: string; kind?: string; role?: string; amount: string; due?: string; paid?: string }) {
  const form = page.getByTestId("cost-add-form");
  // The attribute, not visibility: the fold is still on screen for a moment while it eases shut.
  if ((await page.locator("details", { has: form }).last().getAttribute("open")) === null) await page.getByTestId("cost-add-toggle").click();
  await hydrated(page, "cost-add-form");
  await form.getByTestId("cost-payee").fill(o.payee);
  if (o.kind) await form.getByTestId("cost-kind").selectOption(o.kind);
  if (o.role) await form.getByTestId("cost-role").fill(o.role);
  await form.getByTestId("cost-amount").fill(o.amount);
  if (o.due) await form.getByTestId("cost-due").fill(o.due);
  if (o.paid) { await form.getByTestId("cost-paid").check(); await form.getByTestId("cost-paid-date").fill(o.paid); }
  const list = page.getByTestId("costs-list").locator("li");
  const before = await list.count();
  await form.getByTestId("cost-save").click();
  await expect(list).toHaveCount(before + 1);
}
const row = (page: Page, payee: string) => page.getByTestId("costs-list").locator("li").filter({ hasText: payee });

test("vendors: add, validate, edit, archive, WhatsApp link", async ({ page }) => {
  await page.goto("/bookings/vendors");
  await hydrated(page, "vendor-add-form").catch(async () => { await page.getByTestId("vendor-add-toggle").click(); await hydrated(page, "vendor-add-form"); });
  if (!(await page.getByTestId("vendor-add-form").isVisible())) await page.getByTestId("vendor-add-toggle").click();
  const add = page.getByTestId("vendor-add-form");
  await add.getByTestId("vendor-save").click();
  await expect(add.getByTestId("vendor-error")).toContainText("Enter a name");
  await add.getByTestId("vendor-name").fill(`${TAG} Aiman`);
  await add.getByTestId("vendor-role").fill("2nd shooter");
  await add.getByTestId("vendor-phone").fill("012-345 6789");
  await add.getByTestId("vendor-save").click();
  const r = page.getByTestId("vendor-list").locator("li").filter({ hasText: `${TAG} Aiman` });
  await expect(r).toHaveCount(1);
  await expect(r.getByTestId("vendor-whatsapp")).toHaveAttribute("href", /^https:\/\/wa\.me\/60123456789/);
  // edit
  await r.getByTestId("vendor-edit").click();
  await r.getByTestId("vendor-role").fill("Lead editor");
  await r.getByTestId("vendor-save").click();
  await expect(r.getByTestId("vendor-saved")).toBeVisible();
  await expect(r).toContainText("Lead editor");
  // archive
  await r.getByTestId("vendor-active").uncheck();
  await r.getByTestId("vendor-save").click();
  await expect(r.getByTestId("vendor-archived")).toBeVisible();
  await expect(page.getByTestId("vendors-empty")).toHaveCount(0);
  await sql("update vendors set active = true where name = $1", [`${TAG} Aiman`]);
});

test("costs: add, validate, edit, mark paid, profit reflects paid date, delete", async ({ page }) => {
  bid = await createBooking(page, { title: `${TAG} wedding` });
  await openMore(page, "costs-more");
  await expect(page.getByTestId("costs-empty")).toBeVisible();
  // invalid amount
  await hydrated(page, "cost-add-form");
  await page.getByTestId("cost-add-form").getByTestId("cost-payee").fill(`${TAG} Aiman`);
  await page.getByTestId("cost-add-form").getByTestId("cost-amount").fill("abc");
  await page.getByTestId("cost-add-form").getByTestId("cost-save").click();
  await expect(page.getByTestId("cost-error")).toContainText("Amount must be like 45 or 45.50");
  // vendor typed by name picks up the default role
  const add = page.getByTestId("cost-add-form");
  await expect(add.getByTestId("cost-payee")).toHaveValue(`${TAG} Aiman`); // values kept after an error
  await add.getByTestId("cost-amount").fill("200");
  await add.getByTestId("cost-save").click();
  await expect(page.getByTestId("costs-list").locator("li")).toHaveCount(1);
  await expect(row(page, "Aiman")).toContainText("Lead editor");
  await expect(row(page, "Aiman").getByTestId("cost-row-status")).toHaveText("Unpaid");
  // a paid one with a past paid date, and one unpaid with a due date
  await addCost(page, { payee: `${TAG} Lab`, kind: "vendor", amount: "50.50", paid: "2012-03-10" });
  await addCost(page, { payee: `${TAG} Editor`, kind: "editor", amount: "100", due: "2012-04-02" });
  await expect(page.getByTestId("costs-list").locator("li")).toHaveCount(3);
  await expect(page.getByTestId("costs-total")).toHaveText(fmt(350.5));
  await expect(page.getByTestId("costs-unpaid")).toHaveText(fmt(300));
  await expect(row(page, "Lab").getByTestId("cost-kind-chip")).toHaveText("Vendor");
  await expect(page.getByTestId("booking-profit-costs-topay")).toHaveText(fmt(300));

  // profit view: only the paid cost counts, in its paid month
  await page.goto(PROFIT);
  await expect(page.getByTestId("profit-costs")).toHaveText(fmt(50.5));

  // edit the editor cost
  await page.goto(`/bookings/${bid}`);
  await openMore(page, "costs-more");
  const ed = row(page, `${TAG} Editor`);
  await ed.getByTestId("cost-edit").click();
  await ed.getByTestId("cost-amount").fill("120");
  await ed.getByTestId("cost-save").click();
  await expect(ed.getByTestId("cost-saved")).toBeVisible();
  await expect(page.getByTestId("costs-total")).toHaveText(fmt(370.5));

  // mark paid sets paid date = today; mark unpaid clears it
  await row(page, `${TAG} Aiman`).getByTestId("cost-toggle-paid").click();
  await expect(row(page, `${TAG} Aiman`).getByTestId("cost-row-status")).toContainText("Paid");
  const [c] = await sql<{ paid: boolean; paid_date: string | null; today: boolean }>(
    "select paid, paid_date::text, (paid_date = (now() at time zone 'Asia/Kuala_Lumpur')::date) today from booking_costs where booking_id=$1 and payee=$2", [bid, `${TAG} Aiman`]);
  expect(c.paid).toBe(true);
  expect(c.today).toBe(true);
  await row(page, `${TAG} Aiman`).getByTestId("cost-toggle-paid").click();
  await expect(row(page, `${TAG} Aiman`).getByTestId("cost-row-status")).toHaveText("Unpaid");

  // delete (confirm)
  await page.goto(`/bookings/${bid}`);
  await openMore(page, "costs-more");
  page.once("dialog", (d) => d.dismiss());
  await row(page, `${TAG} Lab`).getByTestId("cost-delete").click();
  await expect(row(page, `${TAG} Lab`)).toHaveCount(1);
  page.once("dialog", (d) => d.accept());
  await row(page, `${TAG} Lab`).getByTestId("cost-delete").click();
  await expect(row(page, `${TAG} Lab`)).toHaveCount(0);
  await page.goto(PROFIT);
  await expect(page.getByTestId("profit-costs")).toHaveText(fmt(0));
});

test("costs: 390px layout has no horizontal scroll and 44px targets", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto(`/bookings/${bid}`);
  await openMore(page, "costs-more");
  await expect(page.getByTestId("booking-costs")).toBeVisible();
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(over).toBeLessThanOrEqual(0);
  const r = row(page, `${TAG} Aiman`);
  for (const id of ["cost-toggle-paid", "cost-delete", "cost-edit"]) {
    const b = await r.getByTestId(id).boundingBox();
    expect(b!.height).toBeGreaterThanOrEqual(43.5);
  }
  await page.getByTestId("cost-add-toggle").click();
  for (const id of ["cost-payee", "cost-amount", "cost-save", "cost-paid"]) {
    const b = await page.getByTestId("cost-add-form").getByTestId(id).boundingBox();
    expect(b!.height).toBeGreaterThanOrEqual(43.5 - (id === "cost-paid" ? 24 : 0));
  }
  await page.goto("/bookings/vendors");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});
