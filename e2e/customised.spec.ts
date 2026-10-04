import { test, expect } from "@playwright/test";
import { uid } from "./helpers";
import {
  chip, createCatalogItem, createClient, deleteCatalogItem, deleteDoc, fillItem, hydrated, openNewDoc, saveDoc,
} from "./docs";

test.describe.configure({ mode: "serial" });

const pkg = { name: uid("CustPkg"), price: "2000", inc: ["Inclusion one", "Inclusion two"] };
const addon = { name: uid("CustAddon"), price: "150" };
let client: Awaited<ReturnType<typeof createClient>>;

test("setup: catalog items and client", async ({ page }) => {
  client = await createClient(page, { name: uid("Cust"), name2: "" });
  await createCatalogItem(page, "package", { name: pkg.name, price: pkg.price, inclusions: pkg.inc });
  await createCatalogItem(page, "addon", { name: addon.name, price: addon.price });
});

test("editing a catalog-added line sets Customised in the form and on the detail page", async ({ page }) => {
  await openNewDoc(page, "invoice", { client: client.label, category: "Wedding Photography" });
  await chip(page, pkg.name).click();
  await chip(page, addon.name).click();
  await page.getByTestId("doc-add-item").click();
  await fillItem(page, 2, "Free-form", 1, 99); // free-form lines are never "customised"
  const tag = (n: number) => page.getByTestId(`doc-item-customised-${n}`);
  for (const n of [0, 1, 2]) await expect(tag(n)).toHaveCount(0);
  // quantity change alone does not customise the line
  await page.getByTestId("doc-item-qty-0").fill("2");
  await expect(tag(0)).toHaveCount(0);
  await page.getByTestId("doc-item-qty-0").fill("1");
  // changing the rate does
  await page.getByTestId("doc-item-rate-0").fill("1800");
  await expect(tag(0)).toBeVisible();
  await expect(tag(0)).toHaveText("Customised");
  await expect(tag(1)).toHaveCount(0);
  // changing the description of the add-on line does
  await page.getByTestId("doc-item-desc-1").fill(addon.name + " (special)");
  await expect(tag(1)).toBeVisible();
  // free-form line stays untagged even when edited
  await page.getByTestId("doc-item-rate-2").fill("120");
  await expect(tag(2)).toHaveCount(0);
  // the tag is sticky: restoring the original value keeps it
  await page.getByTestId("doc-item-rate-0").fill(pkg.price);
  await expect(tag(0)).toBeVisible();
  await page.getByTestId("doc-item-rate-0").fill("1800");

  const inv = await saveDoc(page);
  const detail = page.getByTestId("doc-item-customised");
  await expect(detail).toHaveCount(2);
  await expect(page.locator("main li").filter({ hasText: pkg.name }).getByTestId("doc-item-customised")).toHaveCount(1);
  await expect(page.locator("main li").filter({ hasText: "Free-form" }).getByTestId("doc-item-customised")).toHaveCount(0);

  // the tag survives an edit round trip
  await page.getByTestId("doc-edit").click();
  await hydrated(page);
  await expect(tag(0)).toBeVisible();
  await expect(tag(1)).toBeVisible();
  await expect(tag(2)).toHaveCount(0);
  await page.getByTestId("doc-notes").fill("resave");
  await page.getByTestId("doc-save").click();
  await page.waitForURL(new RegExp(`/invoices/${inv.id}$`));
  await expect(page.getByTestId("doc-item-customised")).toHaveCount(2);
  await deleteDoc(page, "invoice", inv.id);
});

test("untouched catalog lines are not tagged; removing the edited line removes its tag", async ({ page }) => {
  await openNewDoc(page, "invoice", { client: client.label, category: "Wedding Photography" });
  await chip(page, pkg.name).click();
  await chip(page, addon.name).click();
  await page.getByTestId("doc-item-rate-1").fill("175");
  await expect(page.getByTestId("doc-item-customised-1")).toBeVisible();
  await page.getByTestId("doc-item-remove-1").click();
  await expect(page.getByTestId("doc-item-customised-0")).toHaveCount(0);
  await expect(page.locator('[data-testid^="doc-item-customised-"]')).toHaveCount(0);
  const inv = await saveDoc(page);
  await expect(page.getByTestId("doc-item-customised")).toHaveCount(0);
  await expect(page.locator("main")).toContainText(pkg.name);
  // add the same add-on again (fresh, untouched line) -> still no tag
  await page.getByTestId("doc-edit").click();
  await hydrated(page);
  await chip(page, addon.name).click();
  await page.getByTestId("doc-save").click();
  await page.waitForURL(new RegExp(`/invoices/${inv.id}$`));
  await expect(page.getByTestId("doc-item-customised")).toHaveCount(0);
  // editing the saved, previously untouched line now tags it
  await page.getByTestId("doc-edit").click();
  await hydrated(page);
  await page.getByTestId("doc-item-desc-0").fill(pkg.name + " plus");
  await expect(page.getByTestId("doc-item-customised-0")).toBeVisible();
  await page.getByTestId("doc-save").click();
  await page.waitForURL(new RegExp(`/invoices/${inv.id}$`));
  await expect(page.getByTestId("doc-item-customised")).toHaveCount(1);
  await deleteDoc(page, "invoice", inv.id);
});

test("customised tag works on quotes and survives conversion to an invoice", async ({ page }) => {
  await openNewDoc(page, "quote", { client: client.label, category: "Wedding Photography" });
  await chip(page, pkg.name).click();
  await page.getByTestId("doc-item-rate-0").fill("1500");
  await expect(page.getByTestId("doc-item-customised-0")).toBeVisible();
  const q = await saveDoc(page, "quote");
  await expect(page.getByTestId("doc-item-customised")).toHaveCount(1);
  await page.getByTestId("quote-convert").click();
  await expect(page).toHaveURL(/\/invoices\/\d+\/edit$/);
  const inv = Number(page.url().match(/invoices\/(\d+)\/edit/)![1]);
  await hydrated(page);
  await expect(page.getByTestId("doc-item-customised-0")).toBeVisible();
  await page.goto(`/invoices/${inv}`);
  await expect(page.getByTestId("doc-item-customised")).toHaveCount(1);
  await deleteDoc(page, "invoice", inv);
  void q;
});

test("cleanup catalog items", async ({ page }) => {
  await deleteCatalogItem(page, "package", pkg.name);
  await deleteCatalogItem(page, "addon", addon.name);
});
