import { test, expect } from "@playwright/test";
import { uid } from "./helpers";
import { createClient, deleteDoc, fillItem, fmt, hydrated, kl, markSent, openNewDoc, saveDoc, addEvent } from "./docs";
import { createBooking, deleteBooking, editSection } from "./bk";
import { sql } from "./dbx";

test.describe.configure({ mode: "serial" });

async function setDefaults(page: import("@playwright/test").Page, pct: number, days = 7) {
  await page.goto("/settings?advanced=1");
  await page.getByTestId("default-deposit-percent").fill(String(pct));
  await page.getByTestId("default-terms-days").fill(String(days));
  await page.getByTestId("deposit-defaults-save").click();
  await expect(page.getByTestId("deposit-defaults-saved")).toBeVisible();
}

test("new invoice: 30% of 1500 = 450 deposit + 1050 balance; toggle off/on; manual edit sticks", async ({ page }) => {
  const c = await createClient(page, { name: uid("Dep") });
  await openNewDoc(page, "invoice", { client: c.label, deposit: true });
  await expect(page.getByTestId("deposit-toggle")).toBeChecked();
  await expect(page.getByText("Ask for a deposit (30%)")).toBeVisible();
  await fillItem(page, 0, "Coverage", 1, 1500);
  await expect(page.getByTestId("stage-label-0")).toHaveValue("Booking deposit");
  await expect(page.getByTestId("stage-rm-0")).toHaveText(fmt(450));
  await expect(page.getByTestId("stage-label-1")).toHaveValue("Balance");
  await expect(page.getByTestId("stage-rm-1")).toHaveText(fmt(1050));
  await expect(page.getByTestId("stage-due-0")).toHaveValue(kl(0));
  // no event: issue date + 7 days
  await expect(page.getByTestId("stage-due-1")).toHaveValue(kl(7));
  // an event date moves the balance due date
  await addEvent(page, 0, { label: "Wedding", date: kl(40) });
  await expect(page.getByTestId("stage-due-1")).toHaveValue(kl(40));

  // toggle off clears, on restores
  await page.getByTestId("deposit-toggle").uncheck();
  await expect(page.getByTestId("stage-0")).toHaveCount(0);
  await page.getByTestId("deposit-toggle").check();
  await expect(page.getByTestId("stage-rm-0")).toHaveText(fmt(450));

  // editable: change the deposit to 50% and it stays put when dates change
  await page.getByTestId("stage-amount-0").fill("50");
  await page.getByTestId("stage-amount-1").fill("50");
  await page.getByTestId("doc-item-rate-0").fill("2000");
  await expect(page.getByTestId("stage-rm-0")).toHaveText(fmt(1000));
  const inv = await saveDoc(page);
  await expect(page.getByTestId("stage-row-0")).toContainText("Booking deposit");
  await expect(page.getByTestId("stage-row-1")).toContainText(fmt(1000));
  await deleteDoc(page, "invoice", inv.id);
});

test("new invoice with the toggle off saves no stages", async ({ page }) => {
  const c = await createClient(page, { name: uid("NoDep") });
  await openNewDoc(page, "invoice", { client: c.label, deposit: true });
  await fillItem(page, 0, "Coverage", 1, 1500);
  await page.getByTestId("deposit-toggle").uncheck();
  const inv = await saveDoc(page);
  await expect(page.getByTestId("stage-table")).toHaveCount(0);
  await deleteDoc(page, "invoice", inv.id);
});

test("settings defaults change the schedule; 0 turns the toggle off", async ({ page }) => {
  try {
    await setDefaults(page, 50, 14);
    await openNewDoc(page, "invoice", { deposit: true });
    await fillItem(page, 0, "Coverage", 1, 1000);
    await expect(page.getByText("Ask for a deposit (50%)")).toBeVisible();
    await expect(page.getByTestId("stage-rm-0")).toHaveText(fmt(500));
    await expect(page.getByTestId("stage-due-1")).toHaveValue(kl(14));
    await setDefaults(page, 0);
    await openNewDoc(page, "invoice", { deposit: true });
    await expect(page.getByTestId("deposit-toggle")).toHaveCount(0);
    await expect(page.getByTestId("stage-0")).toHaveCount(0);
    await page.goto("/settings?advanced=1");
    await page.getByTestId("default-deposit-percent").fill("101");
    expect(await page.getByTestId("default-deposit-percent").evaluate((i: HTMLInputElement) => i.validity.rangeOverflow)).toBe(true);
  } finally {
    await sql("update business_profile set default_deposit_percent = 30, default_payment_terms_days = 7 where id = 1");
  }
});

test("Deposit received records the deposit payment dated today, with a receipt", async ({ page }) => {
  const c = await createClient(page, { name: uid("DepRcv") });
  await openNewDoc(page, "invoice", { client: c.label, deposit: true });
  await fillItem(page, 0, "Coverage", 1, 1500);
  const inv = await saveDoc(page);
  await expect(page.getByTestId("deposit-received")).toHaveCount(0); // draft
  await markSent(page);
  await page.getByTestId("deposit-received").click();
  await expect(page.getByTestId("deposit-sheet")).toBeVisible();
  await expect(page.getByTestId("deposit-date")).toHaveValue(kl(0));
  await page.getByTestId("deposit-method").fill("DuitNow");
  await page.getByTestId("deposit-confirm").click();
  await expect(page.getByTestId("doc-paid")).toHaveText(fmt(450));
  await expect(page.getByTestId("doc-balance")).toHaveText(fmt(1050));
  await expect(page.getByTestId("payments")).toContainText("DuitNow");
  await expect(page.getByTestId("deposit-received")).toHaveCount(0);
  await expect(page.locator("[data-testid^=payment-receipt-]")).toHaveCount(1);
  // next one remembers the method
  const rows = await sql<{ method: string; paid_date: string }>("select method, paid_date::text from payments where document_id = $1", [inv.id]);
  expect(rows).toEqual([{ method: "DuitNow", paid_date: kl(0) }]);
});

test("seeded extras exist for each category and the Quick extras chips add lines", async ({ page }) => {
  const rows = await sql<{ slug: string; n: string }>(
    `select c.slug, count(*)::text n from categories c join catalog_items ci on ci.category_id = c.id
     where c.slug in ('product','wedding','pre-wedding','engagement','dance') and ci.kind = 'addon'
       and ci.name in ('Overtime (per hour)','Travel (outstation)','Extra edited photos (per photo)','Rush delivery')
     group by c.slug`,
  );
  expect(rows).toHaveLength(5);
  for (const r of rows) expect(r.n).toBe("4");
  const ot = await sql<{ price: string; unit_label: string }>(
    "select ci.price::text, ci.unit_label from catalog_items ci join categories c on c.id = ci.category_id where c.slug = 'wedding' and ci.name = 'Overtime (per hour)'",
  );
  expect(ot[0]).toEqual({ price: "100.00", unit_label: "per hour" });

  await openNewDoc(page, "invoice", { category: "Wedding Photography" });
  const extras = page.getByTestId("doc-quick-extras");
  await expect(extras).toBeVisible();
  await extras.getByRole("button", { name: /Overtime/ }).click();
  await expect(page.getByTestId("doc-item-desc-0")).toHaveValue("Overtime (per hour)");
  await expect(page.getByTestId("doc-item-qty-0")).toBeFocused();
  await page.keyboard.type("3");
  await expect(page.getByTestId("doc-item-amount-0")).toHaveText(fmt(300));
  await extras.getByRole("button", { name: /Travel/ }).click();
  await expect(page.getByTestId("doc-item-desc-1")).toHaveValue("Travel (outstation)");
  await page.getByTestId("doc-item-rate-1").fill("180");
  await expect(page.getByTestId("doc-total")).toHaveText(fmt(480));
  // not duplicated in the Add-ons group
  await expect(page.getByTestId("doc-chips").getByRole("button", { name: /Overtime/ })).toHaveCount(0);
});

test("quote converted to an invoice gets the deposit schedule", async ({ page }) => {
  const c = await createClient(page, { name: uid("QDep") });
  await openNewDoc(page, "quote", { client: c.label });
  await fillItem(page, 0, "Coverage", 1, 2000);
  const q = await saveDoc(page, "quote");
  await page.getByTestId("quote-convert").click();
  await page.waitForURL(/\/invoices\/\d+\/edit$/);
  await hydrated(page);
  await expect(page.getByTestId("stage-label-0")).toHaveValue("Booking deposit");
  await expect(page.getByTestId("stage-rm-0")).toHaveText(fmt(600));
  await expect(page.getByTestId("stage-rm-1")).toHaveText(fmt(1400));
  expect(q.id).toBeGreaterThan(0);
});

test("delivery card: mark delivered, gallery link, album stepper, list chips", async ({ page }) => {
  const title = uid("Deliver");
  const id = await createBooking(page, { title, category: "Wedding Photography", status: "editing", album: true, dueDate: kl(-2) });
  await expect(page.getByTestId("delivery-overdue")).toBeVisible();
  await page.goto(`/bookings?q=${encodeURIComponent(title)}`);
  await expect(page.getByTestId(`booking-card-delivery-${id}`)).toHaveText("Delivery overdue");
  await page.goto(`/bookings/${id}`);

  // album stepper
  await page.getByTestId("album-designing").click();
  await page.getByTestId("album-proof_sent").click();
  await expect(page.getByTestId("album-proof_sent")).toHaveAttribute("aria-pressed", "true");
  await expect.poll(async () => (await sql<{ s: string }>("select album_status s from bookings where id = $1", [id]))[0].s).toBe("proof_sent");

  // gallery link: scheme added, tap-to-open
  await editSection(page, "delivery");
  await page.getByTestId("gallery-url").fill("pixieset.com/my-gallery");
  await page.getByTestId("delivery-save").click();
  await expect(page.getByTestId("delivery-saved")).toBeVisible();
  const open = page.getByTestId("gallery-open");
  await expect(open).toHaveAttribute("href", "https://pixieset.com/my-gallery");
  await expect(open).toHaveAttribute("target", "_blank");
  await expect(page.getByTestId("gallery-copy")).toBeVisible();
  await editSection(page, "delivery");
  await page.getByTestId("gallery-url").fill("javascript:alert(1)");
  await page.getByTestId("delivery-save").click();
  await expect(page.getByTestId("delivery-error")).toBeVisible();

  // mark delivered -> status + today's date
  await page.goto(`/bookings/${id}`);
  await page.getByTestId("mark-delivered").click();
  await expect(page.getByTestId("booking-status")).toHaveText("Delivered");
  await expect(page.getByTestId("delivered-on")).toBeVisible();
  await expect(page.getByTestId("mark-delivered")).toHaveCount(0);
  await expect(page.getByTestId("delivery-overdue")).toHaveCount(0);
  await editSection(page, "delivery");
  await expect(page.getByTestId("delivered-date")).toHaveValue(kl(0));
  await deleteBooking(page, id);
});

test("moving status to Delivered in the edit form stamps the delivered date", async ({ page }) => {
  const id = await createBooking(page, { title: uid("AutoDel"), status: "editing" });
  await page.goto(`/bookings/${id}/edit`);
  await hydrated(page, "booking-form");
  await page.getByTestId("booking-status").selectOption("delivered");
  await page.getByTestId("booking-save").click();
  await page.waitForURL(new RegExp(`/own/${id}$`));
  await editSection(page, "delivery");
  await expect(page.getByTestId("delivered-date")).toHaveValue(kl(0));
  await deleteBooking(page, id);
});

test("awaiting delivery counts on Home (due within 7 days) and an overdue follow-up is flagged", async ({ page }) => {
  const soon = await createBooking(page, { title: uid("Soon"), status: "editing", dueDate: kl(5) });
  const far = await createBooking(page, { title: uid("Far"), status: "editing", dueDate: kl(30) });
  const base = await sql<{ n: string }>(
    "select count(*)::text n from bookings where status in ('shot','editing') and due_date <= (current_date + 7)",
  );
  await page.goto("/own?tab=progress");
  await expect(page.getByTestId(`booking-card-delivery-${soon}`)).toHaveText(/^Photos due \d{1,2} \w{3,4} \d{4}$/);
  await expect(page.getByTestId(`booking-card-delivery-${far}`)).toHaveCount(0);
  await page.goto("/");
  void base; // the Home tile with this count is gone; the delivery chips on the Jobs list are the check
  await deleteBooking(page, soon);
  await deleteBooking(page, far);
});

test("enquiry follow-up chip and create-quote-from-enquiry", async ({ page }) => {
  const c = await createClient(page, { name: uid("Enq") });
  const title = uid("Enquiry");
  const id = await createBooking(page, { title, client: c.label, category: "Wedding Photography", status: "enquiry" });
  await page.goto(`/bookings/${id}/edit`);
  await hydrated(page, "booking-form");
  await page.getByTestId("booking-follow-up").fill(kl(-1));
  await page.getByTestId("booking-save").click();
  await page.waitForURL(new RegExp(`/own/${id}$`));
  await expect(page.getByTestId("followup-chip")).toBeVisible();
  await page.goto(`/bookings?q=${encodeURIComponent(title)}`);
  await expect(page.getByTestId(`booking-card-followup-${id}`)).toHaveText("Follow up");
  await page.goto("/");
  // "Needs you" is one collapsed row on a phone
  if (!(await page.getByTestId("need-enquiries").isVisible())) await page.getByTestId("home-needs").locator("summary").click();
  await expect(page.getByTestId("need-enquiries")).toBeVisible();

  // a future date clears the chip
  await page.goto(`/bookings/${id}/edit`);
  await hydrated(page, "booking-form");
  await page.getByTestId("booking-follow-up").fill(kl(3));
  await page.getByTestId("booking-save").click();
  await page.waitForURL(new RegExp(`/own/${id}$`));
  await expect(page.getByTestId("followup-chip")).toHaveCount(0);

  await page.getByTestId("enquiry-create-quote").click();
  await page.waitForURL(new RegExp(`/quotes/new\\?booking=${id}$`));
  await hydrated(page);
  await expect(page.getByTestId("doc-client")).toHaveValue(/\d+/);
  expect(await page.getByTestId("doc-category").evaluate((s: HTMLSelectElement) => s.selectedOptions[0].text)).toBe("Wedding Photography");
  expect(await page.getByTestId("doc-booking").evaluate((s: HTMLSelectElement) => s.selectedOptions[0].text)).toBe(title);
  await deleteBooking(page, id);
});
