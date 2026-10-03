import { test, expect, type Page } from "@playwright/test";
import { uid } from "./helpers";
import { createClient, deleteDoc, fmt, kl, parseRm, quickInvoice, recordPay } from "./docs";

test.describe.configure({ mode: "serial" });

async function stats(page: Page) {
  await page.goto("/");
  return {
    outstanding: parseRm(await page.getByTestId("stat-outstanding").innerText()),
    paid: parseRm(await page.getByTestId("stat-paid-month").innerText()),
  };
}

test("dashboard: outstanding / paid-this-month track created data; drafts excluded; filters; overdue badge", async ({ page }) => {
  const base = await stats(page);
  const client = await createClient(page, { name: uid("Dash"), name2: "Board" });

  // A: sent 1000 (Wedding), B: draft 700, C: overdue 500 (Product Photography)
  const a = await quickInvoice(page, { client: client.label, rate: 1000, category: "Wedding Photography", send: true });
  const b = await quickInvoice(page, { client: client.label, rate: 700 });
  const c = await quickInvoice(page, {
    client: client.label, rate: 500, category: "Product Photography", preset: false, send: false,
  });
  // make C overdue: set due date in the past through the edit form, then send
  await page.getByTestId("doc-edit").click();
  await page.getByTestId("doc-issue-date").fill(kl(-20));
  await page.getByTestId("doc-due-date").fill(kl(-5));
  await page.getByTestId("doc-save").click();
  await page.waitForURL(new RegExp(`/invoices/${c.id}$`));
  await page.getByTestId("doc-mark-sent").click();
  await expect(page.getByTestId("doc-status")).toHaveText("Overdue");

  let s = await stats(page);
  expect(s.outstanding).toBeCloseTo(base.outstanding + 1000 + 500, 2); // draft B excluded
  expect(s.paid).toBeCloseTo(base.paid, 2);
  await expect(page.getByTestId("stat-outstanding")).toHaveText(fmt(base.outstanding + 1500));

  // partial payment of 250 on A
  await page.goto(`/invoices/${a.id}`);
  await recordPay(page, 250);
  await expect(page.getByTestId("payment-ok")).toBeVisible();
  s = await stats(page);
  expect(s.outstanding).toBeCloseTo(base.outstanding + 750 + 500, 2);
  expect(s.paid).toBeCloseTo(base.paid + 250, 2);

  // payment dated last month does not count as "this month" but still reduces outstanding
  await page.goto(`/invoices/${a.id}`);
  await recordPay(page, 50, { date: kl(-45) });
  await expect(page.getByTestId("payment-ok")).toBeVisible();
  s = await stats(page);
  expect(s.outstanding).toBeCloseTo(base.outstanding + 700 + 500, 2);
  expect(s.paid).toBeCloseTo(base.paid + 250, 2);

  // filters
  await page.goto("/");
  await page.getByTestId("filter-status").selectOption("Overdue");
  await page.getByTestId("filter-apply").click();
  await expect(page.getByTestId(`invoice-row-${c.id}`)).toBeVisible();
  await expect(page.getByTestId(`invoice-row-${c.id}`)).toContainText("Overdue");
  await expect(page.getByTestId(`invoice-row-${a.id}`)).toHaveCount(0);
  await page.getByTestId("filter-clear").click();
  await expect(page).toHaveURL(/localhost:3100\/$/);
  await expect(page.getByTestId(`invoice-row-${a.id}`)).toBeVisible(); // filter really cleared
  await page.getByTestId("filter-status").selectOption(""); // (see "Clear resets the selects" test)
  await page.getByTestId("filter-category").selectOption({ label: "Wedding Photography" });
  await page.getByTestId("filter-apply").click();
  await expect(page.getByTestId(`invoice-row-${a.id}`)).toBeVisible();
  await expect(page.getByTestId(`invoice-row-${c.id}`)).toHaveCount(0);
  await page.getByTestId("filter-category").selectOption({ label: "Product Photography" });
  await page.getByTestId("filter-status").selectOption("Draft");
  await page.getByTestId("filter-apply").click();
  await expect(page.getByTestId(`invoice-row-${b.id}`)).toHaveCount(0); // B has no category
  await page.getByTestId("filter-status").selectOption("Overdue");
  await page.getByTestId("filter-apply").click();
  await expect(page.getByTestId(`invoice-row-${c.id}`)).toBeVisible();
  // draft B visible under Draft with no category filter
  await page.goto("/?status=Draft");
  await expect(page.getByTestId(`invoice-row-${b.id}`)).toContainText("RM 700.00");
  await page.goto("/?status=Bogus"); // invalid status is ignored, page still renders
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();

  await deleteDoc(page, "invoice", b.id);
});

test("dashboard: upcoming events list shows a future event with client, time and venue", async ({ page }) => {
  const client = await createClient(page, { name: uid("Evt"), name2: "Pair" });
  const venue = uid("Venue");
  const inv = await quickInvoice(page, {
    client: client.label, events: [{ label: "Dash shoot", date: kl(0), start: "00:00", end: "01:30", venue }],
  });
  await page.goto("/");
  const card = page.locator('[data-testid^="upcoming-event-"]').filter({ hasText: venue });
  await expect(card).toHaveCount(1);
  await expect(card).toContainText(inv.number);
  await expect(card).toContainText(client.display);
  await expect(card).toContainText("Dash shoot");
  await expect(card).toContainText("12:00 AM - 1:30 AM");
  await card.click();
  await expect(page).toHaveURL(new RegExp(`/invoices/${inv.id}$`));
  await deleteDoc(page, "invoice", inv.id);
  await page.goto("/");
  await expect(page.getByText(venue)).toHaveCount(0);
});

test("dashboard: past events are not listed", async ({ page }) => {
  const client = await createClient(page, { name: uid("Past"), name2: "" });
  const venue = uid("PastVenue");
  const inv = await quickInvoice(page, { client: client.label, events: [{ label: "Old", date: kl(-3), venue }] });
  await page.goto("/");
  await expect(page.getByText(venue)).toHaveCount(0);
  await deleteDoc(page, "invoice", inv.id);
});

test("dashboard quick actions and nav labels", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("new-invoice").click();
  await expect(page).toHaveURL(/\/invoices\/new$/);
  await page.goto("/");
  await page.getByTestId("new-quote").click();
  await expect(page).toHaveURL(/\/quotes\/new$/);
});

test("dashboard: Clear resets the filter selects to 'All'", async ({ page }) => {
  await page.goto("/?status=Overdue");
  await expect(page.getByTestId("filter-status")).toHaveValue("Overdue");
  await page.getByTestId("filter-clear").click();
  await expect(page).toHaveURL(/localhost:3100\/$/);
  await expect(page.getByTestId("filter-status")).toHaveValue("");
  await expect(page.getByTestId("filter-category")).toHaveValue("");
});
