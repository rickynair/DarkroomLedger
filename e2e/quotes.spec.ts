import { test, expect } from "@playwright/test";
import { uid } from "./helpers";
import {
  addEvent, chip, createCatalogItem, createClient, deleteCatalogItem, deleteDoc, fillItem, fmt, hydrated, kl,
  markSent, openNewDoc, saveDoc, totals,
} from "./docs";

test.describe.configure({ mode: "serial" });

test("quote: create (QUO-nnnn), send, accept, convert to invoice once, copy matches", async ({ page }) => {
  const client = await createClient(page, { name: uid("QArun"), name2: "QPriya" });
  const pkg = { name: uid("QPkg"), price: 3000, inc: ["Full day coverage", "Online gallery"] };
  await createCatalogItem(page, "package", { name: pkg.name, price: String(pkg.price), inclusions: pkg.inc });

  await openNewDoc(page, "quote", { client: client.label, category: "Wedding Photography" });
  await expect(page.getByTestId("doc-number")).toContainText("QUO-0000");
  await expect(page.getByTestId("doc-due-date")).toHaveValue(kl(30)); // valid until
  // quotes have no payment schedule
  await expect(page.getByTestId("doc-stages")).toHaveCount(0);
  await chip(page, pkg.name).click();
  await page.getByTestId("doc-add-item").click();
  await fillItem(page, 1, "Photo album", 1, 450);
  await addEvent(page, 0, { label: "Ceremony", date: kl(40), start: "11:00", end: "12:30", venue: "Quote Chapel" });
  await page.getByTestId("doc-discount-value").fill("5");
  await page.getByTestId("doc-tax-toggle").check();
  await page.getByTestId("doc-tax-rate").fill("6");
  await page.getByTestId("doc-notes").fill("Valid for 30 days");
  const termsText = await page.getByTestId("doc-terms").inputValue();
  expect(termsText.length).toBeGreaterThan(10);
  const t = totals({ lines: [[1, 3000], [1, 450]], discount: 5, tax: 6 });
  await expect(page.getByTestId("doc-total")).toHaveText(fmt(t.total));

  const q = await saveDoc(page, "quote");
  expect(q.number).toMatch(/^QUO-\d{4}$/);
  await expect(page.getByTestId("doc-status")).toHaveText("Draft");
  await expect(page.getByTestId("doc-total")).toHaveText(fmt(t.total));
  await expect(page.getByTestId("quote-convert")).toBeVisible();

  await markSent(page);
  await expect(page.getByTestId("doc-status")).toHaveText("Sent");
  await page.getByTestId("quote-accept").click();
  await expect(page.getByTestId("doc-status")).toHaveText("Accepted");

  // convert in one tap
  await page.getByTestId("quote-convert").click();
  await expect(page).toHaveURL(/\/invoices\/\d+\/edit$/);
  const invId = Number(page.url().match(/invoices\/(\d+)\/edit/)![1]);
  await hydrated(page);
  await expect(page.getByTestId("doc-number")).toHaveText(/^INV-\d{4}$/);
  await expect(page.getByTestId("doc-client")).toContainText(client.label);
  await expect(page.getByTestId("doc-item-desc-0")).toHaveValue(pkg.name);
  await expect(page.getByTestId("doc-item-inclusions-0").locator("li")).toHaveText(pkg.inc);
  await expect(page.getByTestId("doc-item-desc-1")).toHaveValue("Photo album");
  await expect(page.getByTestId("doc-total")).toHaveText(fmt(t.total));
  await expect(page.getByTestId("doc-event-label-0")).toHaveValue("Ceremony");
  await expect(page.getByTestId("doc-event-date-0")).toHaveValue(kl(40));
  await expect(page.getByTestId("doc-event-venue-0")).toHaveValue("Quote Chapel");
  await expect(page.getByTestId("doc-terms")).toHaveValue(termsText);
  await expect(page.getByTestId("doc-issue-date")).toHaveValue(kl(0));
  // the due date follows the payment schedule: the deposit, due today
  await expect(page.getByTestId("doc-due-date")).toHaveValue(kl(0));

  // invoice detail
  await page.goto(`/invoices/${invId}`);
  const invNumber = (await page.getByTestId("doc-number").innerText()).trim();
  expect(invNumber).toMatch(/^INV-\d{4}$/);
  await expect(page.getByTestId("doc-status")).toHaveText("Draft");
  await expect(page.getByTestId("doc-total")).toHaveText(fmt(t.total));
  await expect(page.locator("main")).toContainText(`From quote ${q.number}`);

  // quote now converted, links to invoice, cannot be converted again, edited or deleted
  await page.goto(`/quotes/${q.id}`);
  await expect(page.getByTestId("doc-status")).toHaveText("Converted");
  await expect(page.getByTestId("quote-converted-link")).toHaveText(invNumber);
  await expect(page.getByTestId("quote-convert")).toHaveCount(0);
  await expect(page.getByTestId("doc-edit")).toHaveCount(0);
  await expect(page.getByTestId("doc-delete")).toHaveCount(0);
  await page.goto(`/quotes/${q.id}/edit`);
  await expect(page.locator("main")).toContainText(/converted to an invoice and can no longer be edited/i);
  await expect(page.getByTestId("doc-form")).toHaveCount(0);

  // list filter
  await page.goto("/quotes?status=Converted");
  await expect(page.getByTestId(`doc-card-${q.id}`)).toBeVisible();

  await deleteDoc(page, "invoice", invId);
  await deleteCatalogItem(page, "package", pkg.name);
});

test("quote: declined cannot be converted; reopen as draft", async ({ page }) => {
  const client = await createClient(page, { name: uid("QDecl"), name2: "" });
  await openNewDoc(page, "quote", { client: client.label });
  await fillItem(page, 0, "Declined job", 1, 800);
  const q = await saveDoc(page, "quote");
  await markSent(page);
  await page.getByTestId("quote-decline").click();
  await expect(page.getByTestId("doc-status")).toHaveText("Declined");
  await expect(page.getByTestId("quote-convert")).toHaveCount(0);
  await page.getByTestId("quote-reopen").click();
  await expect(page.getByTestId("doc-status")).toHaveText("Draft");
  await expect(page.getByTestId("quote-convert")).toBeVisible();
  await deleteDoc(page, "quote", q.id);
});

test("quote: can be converted straight from draft; delete confirm for quote", async ({ page }) => {
  const client = await createClient(page, { name: uid("QDraft"), name2: "" });
  await openNewDoc(page, "quote", { client: client.label });
  await fillItem(page, 0, "Direct convert", 2, 150);
  const q = await saveDoc(page, "quote");
  page.once("dialog", (d) => { expect(d.message()).toMatch(/delete this quote/i); d.dismiss(); });
  await page.getByTestId("doc-delete").click();
  await expect(page).toHaveURL(new RegExp(`/quotes/${q.id}$`));
  await page.getByTestId("quote-convert").click();
  await expect(page).toHaveURL(/\/invoices\/\d+\/edit$/);
  const invId = Number(page.url().match(/invoices\/(\d+)\/edit/)![1]);
  await expect(page.getByTestId("doc-total")).toHaveText(fmt(300));
  await deleteDoc(page, "invoice", invId);
});

test("quote without client cannot be sent", async ({ page }) => {
  await openNewDoc(page, "quote");
  await fillItem(page, 0, "No client", 1, 100);
  await saveDoc(page, "quote");
  await page.getByTestId("doc-mark-sent").click();
  await expect(page.getByTestId("doc-mark-sent-error")).toContainText(/client/i);
});
