import { test, expect } from "@playwright/test";
import { uid } from "./helpers";
import { hydrated,
  addEvent, chip, createCatalogItem, createClient, deleteCatalogItem, deleteDoc, fillItem, fmt, kl,
  openNewDoc, quickInvoice, saveDoc, totals,
} from "./docs";

test.describe.configure({ mode: "serial" });

test("create invoice: catalog chips, free-form line, events, discount, tax, live totals, draft save, numbering", async ({ page }) => {
  const client = await createClient(page, { name: uid("Arun"), name2: "Priya" });
  const pkg = { name: uid("PkgE2E"), price: 5000, inc: ["8 hours coverage", "2 photographers", "300 edited photos"] };
  const addon = { name: uid("AddonE2E"), price: 250 };
  await createCatalogItem(page, "package", { name: pkg.name, price: String(pkg.price), inclusions: pkg.inc });
  await createCatalogItem(page, "addon", { name: addon.name, price: String(addon.price) });

  await openNewDoc(page, "invoice");
  // number placeholder before first save
  await expect(page.getByTestId("doc-number")).toContainText("INV-0000");
  // dates default: issue = today (KL), due = +14
  await expect(page.getByTestId("doc-issue-date")).toHaveValue(kl(0));
  await expect(page.getByTestId("doc-due-date")).toHaveValue(kl(14));

  await page.getByTestId("doc-client").selectOption({ label: client.label });
  // chips only after a category is chosen
  await expect(page.getByTestId("doc-chips")).toHaveCount(0);
  await page.getByTestId("doc-category").selectOption({ label: "Wedding Photography" });
  await expect(page.getByTestId("doc-terms")).not.toHaveValue("");

  // package chip: replaces blank first line, inclusions appear under it
  await chip(page, pkg.name).click();
  await expect(page.getByTestId("doc-item-desc-0")).toHaveValue(pkg.name);
  await expect(page.getByTestId("doc-item-rate-0")).toHaveValue(String(pkg.price));
  await expect(page.getByTestId("doc-item-inclusions-0").locator("li")).toHaveText(pkg.inc);
  // add-on chip
  await chip(page, addon.name).click();
  await expect(page.getByTestId("doc-item-desc-1")).toHaveValue(addon.name);
  await expect(page.getByTestId("doc-item-inclusions-1")).toHaveCount(0);
  // free-form line
  await page.getByTestId("doc-add-item").click();
  await fillItem(page, 2, "Extra album", 2, "100.50");
  await expect(page.getByTestId("doc-item-amount-2")).toHaveText(fmt(201));

  // events
  await addEvent(page, 0, { label: "Engagement", date: kl(30), start: "10:00", end: "13:00", venue: "Hotel Alpha, KL" });
  await addEvent(page, 1, { label: "Wedding day", date: kl(60), start: "09:30", end: "22:00", venue: "Grand Hall <B>, PJ" });

  // live totals: 5000 + 250 + 201 = 5451
  const lines: [number, number][] = [[1, 5000], [1, 250], [2, 100.5]];
  const t0 = totals({ lines });
  await expect(page.getByTestId("doc-subtotal")).toHaveText(fmt(t0.subtotal));
  await expect(page.getByTestId("doc-total")).toHaveText(fmt(t0.total));
  // discount 10 %
  await page.getByTestId("doc-discount-value").fill("10");
  const t1 = totals({ lines, discountType: "percent", discount: 10 });
  await expect(page.getByTestId("doc-total")).toHaveText(fmt(t1.total));
  expect(t1.total).toBe(4905.9);
  // discount switched to RM 100
  await page.getByTestId("doc-discount-type").selectOption("amount");
  await page.getByTestId("doc-discount-value").fill("100");
  const t2 = totals({ lines, discountType: "amount", discount: 100 });
  await expect(page.getByTestId("doc-total")).toHaveText(fmt(t2.total));
  // tax 6 %
  await expect(page.getByTestId("doc-tax-amount")).toHaveCount(0);
  await page.getByTestId("doc-tax-toggle").check();
  await page.getByTestId("doc-tax-rate").fill("6");
  const t3 = totals({ lines, discountType: "amount", discount: 100, tax: 6 });
  expect(t3.total).toBe(5672.06);
  await expect(page.getByTestId("doc-tax-amount")).toHaveText(fmt(t3.tax));
  await expect(page.getByTestId("doc-total")).toHaveText(fmt(t3.total));

  const first = await saveDoc(page);
  expect(first.number).toMatch(/^INV-\d{4}$/);
  await expect(page.getByTestId("doc-status")).toHaveText("Draft");
  await expect(page.getByTestId("doc-total")).toHaveText(fmt(t3.total));
  const body = page.locator("main");
  await expect(body).toContainText(client.display);
  await expect(body).toContainText("Wedding Photography");
  for (const i of pkg.inc) await expect(body).toContainText(i);
  await expect(body).toContainText("Engagement");
  await expect(body).toContainText("Wedding day");
  await expect(body).toContainText("Hotel Alpha, KL");
  await expect(body).toContainText("Grand Hall <B>, PJ"); // escaped, shown literally
  await expect(body).toContainText("10:00–13:00");
  await expect(body).toContainText("Tax (6%)");
  await expect(body).toContainText(`− ${fmt(100)}`);
  await expect(body).toContainText("Extra album");

  // edit page round-trips values
  await page.getByTestId("doc-edit").click();
  await hydrated(page);
  await hydratedEdit(page);
  await expect(page.getByTestId("doc-total")).toHaveText(fmt(t3.total));
  await expect(page.getByTestId("doc-event-label-1")).toHaveValue("Wedding day");
  await expect(page.getByTestId("doc-due-date")).toHaveValue(kl(14));
  await page.goBack();

  // second invoice: number increments
  const second = await quickInvoice(page, { client: client.label });
  expect(second.number).toMatch(/^INV-\d{4}$/);
  expect(Number(second.number.slice(4))).toBeGreaterThan(Number(first.number.slice(4)));

  // cleanup
  await deleteDoc(page, "invoice", second.id);
  await deleteDoc(page, "invoice", first.id);
  await deleteCatalogItem(page, "package", pkg.name);
  await deleteCatalogItem(page, "addon", addon.name);
});

async function hydratedEdit(page: import("@playwright/test").Page) {
  await expect(page.getByTestId("doc-form")).toBeVisible();
}

test("invoice list: card, search by number and client, status filter", async ({ page }) => {
  const client = await createClient(page, { name: uid("Lister"), name2: "" });
  const inv = await quickInvoice(page, { client: client.label, rate: 123 });
  await page.goto("/invoices");
  await expect(page.getByTestId(`doc-card-${inv.id}`)).toContainText(inv.number);
  await page.getByTestId("doc-search").fill(client.name);
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page.getByTestId("doc-list")).toContainText(inv.number);
  await page.getByTestId("doc-search").fill("zzz-nothing-zzz");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page.getByTestId("docs-empty")).toBeVisible();
  await page.goto(`/invoices?status=Draft&q=${inv.number}`);
  await expect(page.getByTestId(`doc-card-${inv.id}`)).toBeVisible();
  await page.goto(`/invoices?status=Paid&q=${inv.number}`);
  await expect(page.getByTestId("docs-empty")).toBeVisible();
  await deleteDoc(page, "invoice", inv.id);
});

test("draft invoice can be deleted via confirm dialog; dismiss keeps it", async ({ page }) => {
  const client = await createClient(page, { name: uid("Del"), name2: "" });
  const inv = await quickInvoice(page, { client: client.label });
  page.once("dialog", (d) => { expect(d.message()).toMatch(/delete this draft invoice/i); d.dismiss(); });
  await page.getByTestId("doc-delete").click();
  await expect(page).toHaveURL(new RegExp(`/invoices/${inv.id}$`));
  page.once("dialog", (d) => d.accept());
  await page.getByTestId("doc-delete").click();
  await expect(page).toHaveURL(/\/money\?tab=invoices$/);
  expect((await page.goto(`/invoices/${inv.id}`))?.status()).toBe(404);
});
