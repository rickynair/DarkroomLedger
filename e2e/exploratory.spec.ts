import { test, expect, type Page } from "@playwright/test";
import { uid } from "./helpers";
import {
  addEvent, createClient, deleteDoc, fillItem, fmt, hydrated, kl, markSent, openNewDoc, quickInvoice, recordPay, saveDoc,
} from "./docs";

/** Disable native validation so server-side rules are exercised. */
const novalidate = (page: Page) => page.locator("main form").first().evaluate((f: HTMLFormElement) => (f.noValidate = true));

test("empty invoice save is rejected with a clear message", async ({ page }) => {
  await openNewDoc(page, "invoice");
  await page.getByTestId("doc-save").click();
  await expect(page.getByTestId("doc-error")).toContainText(/at least one line item/i);
  await expect(page).toHaveURL(/\/invoices\/new$/);
});

test("negative / zero quantity and negative rate are rejected", async ({ page }) => {
  const c = await createClient(page, { name: uid("Neg"), name2: "" });
  await openNewDoc(page, "invoice", { client: c.label });
  await novalidate(page);
  await fillItem(page, 0, "Neg qty", -1, 100);
  await page.getByTestId("doc-save").click();
  await expect(page.getByTestId("doc-error")).toContainText(/greater than 0/i);
  await fillItem(page, 0, "Zero qty", 0, 100);
  await page.getByTestId("doc-save").click();
  await expect(page.getByTestId("doc-error")).toContainText(/greater than 0/i);
  await fillItem(page, 0, "Neg rate", 1, -50);
  await page.getByTestId("doc-save").click();
  await expect(page.getByTestId("doc-error")).toContainText(/cannot be negative/i);
  await expect(page).toHaveURL(/\/invoices\/new$/);
});

test("error messages are human readable (no raw zod text / paths)", async ({ page }) => {
  const c = await createClient(page, { name: uid("Msg"), name2: "" });
  await openNewDoc(page, "invoice", { client: c.label });
  await novalidate(page);
  await fillItem(page, 0, "x".repeat(501), 1, 10);
  await page.getByTestId("doc-save").click();
  const msg = await page.getByTestId("doc-error").innerText();
  expect(msg).toMatch(/description/i);
  expect(msg).not.toMatch(/Too big|expected string|items \/ 1/i);
});

test("discount larger than subtotal (RM): total clamps to RM 0.00 and is shown consistently", async ({ page }) => {
  const c = await createClient(page, { name: uid("BigDisc"), name2: "" });
  await openNewDoc(page, "invoice", { client: c.label });
  await fillItem(page, 0, "Small job", 1, 100);
  await page.getByTestId("doc-discount-type").selectOption("amount");
  await page.getByTestId("doc-discount-value").fill("500");
  await expect(page.getByTestId("doc-total")).toHaveText(fmt(0));
  await expect(page.getByTestId("doc-total")).not.toContainText("-");
  const inv = await saveDoc(page);
  await expect(page.getByTestId("doc-total")).toHaveText(fmt(0));
  await expect(page.locator("main")).toContainText(`− ${fmt(100)}`); // discount shown capped to subtotal
  await deleteDoc(page, "invoice", inv.id);
});

test("discount over 100 % is rejected (or clamped) without silent data change", async ({ page }) => {
  const c = await createClient(page, { name: uid("Disc150"), name2: "" });
  await openNewDoc(page, "invoice", { client: c.label });
  await fillItem(page, 0, "Job", 1, 100);
  await page.getByTestId("doc-discount-value").fill("150");
  await novalidate(page);
  await page.getByTestId("doc-save").click();
  await expect(page.getByTestId("doc-error")).toContainText(/cannot exceed 100/i);
});

test("100 % discount: invoice total RM 0.00 - can still be saved; sending behaviour", async ({ page }) => {
  const c = await createClient(page, { name: uid("Free"), name2: "" });
  await openNewDoc(page, "invoice", { client: c.label });
  await fillItem(page, 0, "Complimentary shoot", 1, 800);
  await page.getByTestId("doc-discount-value").fill("100");
  await expect(page.getByTestId("doc-total")).toHaveText(fmt(0));
  await page.getByTestId("doc-tax-toggle").check();
  await page.getByTestId("doc-tax-rate").fill("6");
  await expect(page.getByTestId("doc-total")).toHaveText(fmt(0));
  const inv = await saveDoc(page);
  // Fully discounted documents: the app refuses to send them. Expected here: it either sends or explains why.
  await page.getByTestId("doc-mark-sent").click();
  await expect(page.getByTestId("doc-mark-sent-error")).toBeVisible();
  await expect(page.getByTestId("doc-mark-sent-error")).toContainText(/above RM 0/i);
  await deleteDoc(page, "invoice", inv.id);
});

test("tax rate above 100 and negative rejected", async ({ page }) => {
  const c = await createClient(page, { name: uid("Tax"), name2: "" });
  await openNewDoc(page, "invoice", { client: c.label });
  await fillItem(page, 0, "Job", 1, 100);
  await page.getByTestId("doc-tax-toggle").check();
  await novalidate(page);
  await page.getByTestId("doc-tax-rate").fill("150");
  await page.getByTestId("doc-save").click();
  await expect(page.getByTestId("doc-error")).toContainText(/0-100/);
  await page.getByTestId("doc-tax-rate").fill("-5");
  await page.getByTestId("doc-save").click();
  await expect(page.getByTestId("doc-error")).toBeVisible();
});

test("event without a date gives a helpful error", async ({ page }) => {
  const c = await createClient(page, { name: uid("EvNoDate"), name2: "" });
  await openNewDoc(page, "invoice", { client: c.label });
  await fillItem(page, 0, "Job", 1, 100);
  await page.getByTestId("doc-add-event").click();
  await page.getByTestId("doc-event-label-0").fill("Mystery");
  await page.getByTestId("doc-save").click();
  const msg = await page.getByTestId("doc-error").innerText();
  expect(msg).toMatch(/date/i);
  expect(msg).not.toMatch(/events \/ 1 \/ eventDate/);
});

test("event end time before start time is flagged", async ({ page }) => {
  const c = await createClient(page, { name: uid("EvTime"), name2: "" });
  await openNewDoc(page, "invoice", { client: c.label });
  await fillItem(page, 0, "Job", 1, 100);
  await addEvent(page, 0, { label: "Backwards", date: kl(10), start: "18:00", end: "09:00" });
  await page.getByTestId("doc-save").click();
  await expect(page.getByTestId("doc-error")).toBeVisible();
});

test("due date before issue date is flagged", async ({ page }) => {
  const c = await createClient(page, { name: uid("DueDate"), name2: "" });
  await openNewDoc(page, "invoice", { client: c.label });
  await fillItem(page, 0, "Job", 1, 100);
  await page.getByTestId("doc-issue-date").fill(kl(10));
  await page.getByTestId("doc-due-date").fill(kl(1));
  await page.getByTestId("doc-save").click();
  await expect(page.getByTestId("doc-error")).toBeVisible();
});

test("due date follows the issue date (+14 days) until edited", async ({ page }) => {
  await openNewDoc(page, "invoice");
  await page.getByTestId("doc-issue-date").fill(kl(30));
  // Reasonable expectation: due date follows issue date + 14 until the user edits it.
  await expect(page.getByTestId("doc-due-date")).toHaveValue(kl(44));
});

test("very long unbroken description does not break layout (detail page, 390px)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const c = await createClient(page, { name: uid("Long"), name2: "" });
  const inv = await quickInvoice(page, { client: c.label, desc: "W".repeat(120) });
  const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(o).toBeLessThanOrEqual(0);
  await page.goto("/invoices");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await deleteDoc(page, "invoice", inv.id);
});

test("500-char description with spaces is accepted and shown", async ({ page }) => {
  const c = await createClient(page, { name: uid("Long500"), name2: "" });
  const desc = ("Lorem ipsum dolor sit amet " .repeat(30)).slice(0, 500).trim();
  const inv = await quickInvoice(page, { client: c.label, desc });
  await expect(page.locator("main")).toContainText(desc.slice(0, 60));
  await deleteDoc(page, "invoice", inv.id);
});

test("special characters (& < > quotes) in client, items, notes render escaped on screen", async ({ page }) => {
  const c = await createClient(page, { name: `A&B <i>Co</i> ${Date.now()}`, name2: `"Quoted" 'Single'` });
  await openNewDoc(page, "invoice", { client: c.label });
  await fillItem(page, 0, `Photos <script>window.__x=1</script> & "frames"`, 1, 10);
  await page.getByTestId("doc-notes").fill(`Note <b>bold</b> & "q"`);
  const inv = await saveDoc(page);
  await expect(page.locator("main")).toContainText(`A&B <i>Co</i>`);
  await expect(page.locator("main")).toContainText(`Photos <script>window.__x=1</script> & "frames"`);
  await expect(page.locator("main")).toContainText(`Note <b>bold</b> & "q"`);
  expect(await page.evaluate(() => (window as unknown as { __x?: number }).__x)).toBeUndefined();
  await page.goto("/invoices");
  await expect(page.getByTestId(`doc-card-${inv.id}`)).toContainText(`A&B <i>Co</i>`);
  await page.goto("/");
  await deleteDoc(page, "invoice", inv.id);
});

test("lowering total below recorded payments is rejected", async ({ page }) => {
  const c = await createClient(page, { name: uid("Lower"), name2: "" });
  const inv = await quickInvoice(page, { client: c.label, rate: 1000, send: true });
  await recordPay(page, 600);
  await expect(page.getByTestId("payment-ok")).toBeVisible();
  await page.getByTestId("doc-edit").click();
  await hydrated(page);
  await page.getByTestId("doc-item-rate-0").fill("500");
  await page.getByTestId("doc-save").click();
  await expect(page.getByTestId("doc-error")).toContainText(/cannot be lower than payments/i);
  void inv;
});

test("editing a sent invoice keeps status; sent invoice cannot be deleted", async ({ page }) => {
  const c = await createClient(page, { name: uid("EditSent"), name2: "" });
  const inv = await quickInvoice(page, { client: c.label, rate: 200, send: true });
  await expect(page.getByTestId("doc-delete")).toHaveCount(0);
  await page.getByTestId("doc-edit").click();
  await hydrated(page);
  await page.getByTestId("doc-notes").fill("edited");
  await page.getByTestId("doc-save").click();
  await page.waitForURL(new RegExp(`/invoices/${inv.id}$`));
  await expect(page.getByTestId("doc-status")).toHaveText("Sent");
});

test("invoice without client can be saved as draft but not sent", async ({ page }) => {
  await openNewDoc(page, "invoice");
  await fillItem(page, 0, "Orphan", 1, 50);
  await saveDoc(page);
  await page.getByTestId("doc-mark-sent").click();
  await expect(page.getByTestId("doc-mark-sent-error")).toContainText(/client/i);
});

test("payment dated in the future / with a non-date is handled", async ({ page }) => {
  const c = await createClient(page, { name: uid("PayDate"), name2: "" });
  await quickInvoice(page, { client: c.label, rate: 300, send: true });
  await page.locator("[data-testid=payment-form]").evaluate((f: HTMLFormElement) => (f.noValidate = true));
  await page.getByTestId("payment-date").fill("");
  await page.getByTestId("payment-amount").fill("10");
  await page.getByTestId("payment-save").click();
  await expect(page.getByTestId("payment-error")).toBeVisible();
});

test("many line items: totals stay exact (floating point)", async ({ page }) => {
  const c = await createClient(page, { name: uid("Float"), name2: "" });
  await openNewDoc(page, "invoice", { client: c.label });
  await fillItem(page, 0, "a", 3, "33.33");
  await page.getByTestId("doc-add-item").click();
  await fillItem(page, 1, "b", 7, "0.10");
  await page.getByTestId("doc-add-item").click();
  await fillItem(page, 2, "c", 1, "19.99");
  // 99.99 + 0.70 + 19.99 = 120.68
  await expect(page.getByTestId("doc-subtotal")).toHaveText(fmt(120.68));
  await page.getByTestId("doc-discount-value").fill("12.5");
  // 12.5 % of 120.68 = 15.085 -> 15.09 (round half up) ; total 105.59
  await expect(page.getByTestId("doc-total")).toHaveText(fmt(105.59));
  await page.getByTestId("doc-tax-toggle").check();
  await page.getByTestId("doc-tax-rate").fill("6");
  // tax 6 % of 105.59 = 6.3354 -> 6.34 ; total 111.93
  await expect(page.getByTestId("doc-total")).toHaveText(fmt(111.93));
  const inv = await saveDoc(page);
  await expect(page.getByTestId("doc-total")).toHaveText(fmt(111.93));
  await deleteDoc(page, "invoice", inv.id);
});

test("client with documents cannot be deleted (block message)", async ({ page }) => {
  const c = await createClient(page, { name: uid("Blocked"), name2: "" });
  const inv = await quickInvoice(page, { client: c.label });
  await page.goto(`/clients?q=${encodeURIComponent(c.name)}`);
  await page.locator('[data-testid^="client-card-"]').first().click();
  page.once("dialog", (d) => d.accept());
  await page.getByTestId("client-delete").click();
  await expect(page.getByTestId("client-delete-error")).toContainText(/can't be deleted/i);
  await deleteDoc(page, "invoice", inv.id);
});

test("double-click on Save creates only one invoice", async ({ page }) => {
  const c = await createClient(page, { name: uid("Dbl"), name2: "" });
  await openNewDoc(page, "invoice", { client: c.label });
  await fillItem(page, 0, "Once", 1, 77);
  await page.getByTestId("doc-save").dblclick();
  await page.waitForURL(/\/invoices\/\d+$/);
  await page.goto(`/invoices?q=${encodeURIComponent(c.name)}`);
  await expect(page.locator('[data-testid^="doc-card-"]')).toHaveCount(1);
  void markSent;
});
