import { test, expect, type Page } from "@playwright/test";
import { uid } from "./helpers";
import { chip, createCatalogItem, createClient, deleteDoc, fillItem, hydrated, openNewDoc, saveDoc } from "./docs";
import { createBooking, deleteBooking, selectedText } from "./bk";

const MANAGE = "/catalog?manage=1";
const row = (p: Page, name: string) =>
  p.locator('[data-testid^="category-row-"]').filter({ has: p.locator(`input[value="${name}"]`) });
const rowId = async (p: Page, name: string) => Number((await row(p, name).getAttribute("data-testid"))!.replace("category-row-", ""));
const tabs = (p: Page) => p.locator('nav[aria-label="Categories"] a').allInnerTexts();
const tabNames = async (p: Page) => (await tabs(p)).map((t) => t.trim());
// textContent, not innerText: the Bookings filter selects sit in a collapsed <details>, where innerText is empty
const opts = (l: import("@playwright/test").Locator) => l.locator("option").evaluateAll((os) => os.map((o) => o.textContent ?? ""));

async function addCategory(p: Page, name: string) {
  await p.goto(MANAGE);
  await p.getByTestId("category-name").fill(name);
  await p.getByTestId("category-save").click();
  await expect(p.getByTestId("catalog-saved")).toBeVisible();
  return rowId(p, name);
}
async function removeCategory(p: Page, name: string) {
  await p.goto(MANAGE);
  if (await row(p, name).count()) await row(p, name).locator('[data-testid^="category-delete-"]').click();
}


test("seeded Corporate Events and Award Ceremony categories with packages, services, add-ons and terms", async ({ page }) => {
  await page.goto("/catalog");
  expect((await tabs(page)).map((n) => n.trim())).toEqual(expect.arrayContaining(["Corporate Events", "Award Ceremony"]));
  await page.goto("/catalog?cat=corporate");
  await expect(page.getByRole("heading", { name: "Corporate Events", level: 2 })).toBeVisible();
  const pk = page.getByTestId("section-package").getByTestId("package-card");
  await expect(pk).toHaveCount(3);
  for (const n of ["Half-day Event Coverage", "Full-day Conference", "Corporate Headshots / Portrait Day"]) await expect(pk.filter({ hasText: n })).toHaveCount(1);
  await expect(page.getByTestId("section-unit").getByTestId("unit-card")).toHaveCount(3);
  await expect(page.getByTestId("section-addon").getByTestId("addon-card")).toHaveCount(9); // 5 sample + 4 starter extras
  // every seeded package lists inclusions
  for (const c of await pk.all()) expect(await c.locator("ul > li").count()).toBeGreaterThan(0);
  await page.goto("/catalog?cat=award");
  await expect(page.getByRole("heading", { name: "Award Ceremony", level: 2 })).toBeVisible();
  const pk2 = page.getByTestId("section-package").getByTestId("package-card");
  await expect(pk2).toHaveCount(3);
  for (const n of ["Awards Night Standard", "Gala Premium", "Highlights Express"]) await expect(pk2.filter({ hasText: n })).toHaveCount(1);
  await expect(page.getByTestId("section-unit").getByTestId("unit-card")).toHaveCount(2);
  await expect(page.getByTestId("section-addon").getByTestId("addon-card")).toHaveCount(8); // 4 sample + 4 starter extras
  for (const slug of ["corporate", "award"]) {
    await page.goto(`/catalog/terms?cat=${slug}`);
    expect((await page.getByTestId("terms-body").inputValue()).trim().length).toBeGreaterThan(20);
  }
});

test("seeded packages show inclusions and prices in the invoice builder", async ({ page }) => {
  const c = await createClient(page, { name: uid("SeedCat"), name2: "" });
  await openNewDoc(page, "invoice", { client: c.label, category: "Corporate Events" });
  await expect(page.getByTestId("doc-terms")).not.toHaveValue("");
  await chip(page, "Full-day Conference").click();
  await expect(page.getByTestId("doc-item-rate-0")).toHaveValue("3800");
  expect(await page.getByTestId("doc-item-inclusions-0").locator("li").count()).toBeGreaterThan(0);
  await page.getByTestId("doc-category").selectOption({ label: "Award Ceremony" });
  await expect(chip(page, "Gala Premium")).toBeVisible();
  await expect(chip(page, "Full-day Conference")).toHaveCount(0);
  await chip(page, "Gala Premium").click();
  await expect(page.getByTestId("doc-item-desc-1")).toHaveValue("Gala Premium");
  await expect(page.getByTestId("doc-item-rate-1")).toHaveValue("5500");
  expect(await page.getByTestId("doc-item-inclusions-1").locator("li").count()).toBeGreaterThan(0);
  const inv = await saveDoc(page);
  await deleteDoc(page, "invoice", inv.id);
});

test("add category: appears in tabs, pickers; duplicate / blank / long names rejected; slug collisions", async ({ page }) => {
  const name = uid("Maternity");
  const id = await addCategory(page, name);
  await expect(page.getByTestId("cat-manage-panel")).toBeVisible();
  expect((await tabs(page)).map((t) => t.trim())).toContain(name);
  // new category copies the Wedding terms
  await page.goto(`/catalog/terms?cat=${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`);
  const wed = await (async () => { await page.goto("/catalog/terms?cat=wedding"); return page.getByTestId("terms-body").inputValue(); })();
  await page.goto(`/catalog/terms?cat=${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`);
  await expect(page.getByTestId("terms-body")).toHaveValue(wed);
  // pickers
  for (const url of ["/invoices/new", "/quotes/new"]) {
    await page.goto(url);
    await hydrated(page);
    expect(await opts(page.getByTestId("doc-category"))).toContain(name);
  }
  await page.goto("/bookings/new");
  expect(await opts(page.getByTestId("booking-category"))).toContain(name);
  await page.goto("/bookings");
  expect(await opts(page.getByTestId("booking-filter-category"))).toContain(name);
  // (the Home dashboard category filter no longer exists; the Bookings filter above is the remaining list filter)

  // duplicate (case-insensitive) rejected, name kept in the input
  await page.goto(MANAGE);
  await page.getByTestId("category-name").fill(name.toUpperCase());
  await page.getByTestId("category-save").click();
  await expect(page.getByTestId("catalog-error")).toContainText(/already exists/);
  await expect(page.getByTestId("category-name")).toHaveValue(name.toUpperCase());
  // blank and too-long names (bypass native required/maxlength)
  await page.getByTestId("category-name").evaluate((el: HTMLInputElement) => { el.removeAttribute("required"); el.removeAttribute("maxlength"); el.value = "   "; });
  await page.getByTestId("category-save").click();
  await expect(page.getByTestId("catalog-error")).toContainText(/required/i);
  await page.getByTestId("category-name").evaluate((el: HTMLInputElement) => { el.removeAttribute("required"); el.removeAttribute("maxlength"); el.value = "x".repeat(61); });
  await page.getByTestId("category-save").click();
  await expect(page.getByTestId("catalog-error")).toContainText(/too long/i);
  // names that slugify identically get distinct slugs
  const base = uid("Slug");
  const a = await addCategory(page, `${base}!`);
  const b = await addCategory(page, `${base}?`);
  expect(a).not.toBe(b);
  await expect(row(page, `${base}?`)).toContainText(/-2\)/);
  await page.goto(MANAGE);
  await row(page, `${base}!`).locator('[data-testid^="category-delete-"]').click();
  await expect(page.getByText("Deleted.")).toBeVisible();
  await row(page, `${base}?`).locator('[data-testid^="category-delete-"]').click();
  await removeCategory(page, name);
  await page.goto(MANAGE);
  await expect(row(page, name)).toHaveCount(0);
});

test("rename: updates tabs and pickers; duplicates rejected; case-only rename allowed", async ({ page }) => {
  const name = uid("RenameMe");
  const id = await addCategory(page, name);
  const nn = name + " Renamed";
  await page.getByTestId(`category-name-${id}`).fill(nn);
  await page.getByTestId(`category-save-${id}`).click();
  await expect.poll(() => tabNames(page)).toContain(nn);
  expect(await tabNames(page)).not.toContain(name);
  await page.goto("/bookings/new");
  expect(await opts(page.getByTestId("booking-category"))).toContain(nn);
  // duplicate of an existing (seeded) name, different case
  await page.goto(MANAGE);
  await page.getByTestId(`category-name-${id}`).fill("wedding photography");
  await page.getByTestId(`category-save-${id}`).click();
  await expect(page.getByTestId("catalog-error")).toContainText(/already exists/);
  // blank rename
  await page.getByTestId(`category-name-${id}`).evaluate((el: HTMLInputElement) => { el.removeAttribute("required"); el.value = ""; });
  await page.getByTestId(`category-save-${id}`).click();
  await expect(page.getByTestId("catalog-error")).toContainText(/required/i);
  // case-only rename of itself is allowed
  await page.getByTestId(`category-name-${id}`).fill(nn.toUpperCase());
  await page.getByTestId(`category-save-${id}`).click();
  await expect.poll(() => tabNames(page)).toContain(nn.toUpperCase());
  await removeCategory(page, nn.toUpperCase());
});

test("reorder: up/down change tab order and picker order; ends are disabled", async ({ page }) => {
  const name = uid("OrderMe");
  const id = await addCategory(page, name);
  const before = (await tabs(page)).map((t) => t.trim());
  expect(before[before.length - 1]).toBe(name);
  await expect(page.getByTestId(`category-down-${id}`)).toBeDisabled();
  await page.getByTestId(`category-up-${id}`).click();
  await expect.poll(async () => (await tabNames(page)).indexOf(name)).toBe(before.length - 2);
  const after = await tabNames(page);
  expect(after[before.length - 1]).toBe(before[before.length - 2]);
  await page.goto("/bookings/new");
  const picker = (await opts(page.getByTestId("booking-category"))).slice(1).map((t) => t.trim());
  // same relative order (hidden categories are in the tabs but not in the picker, so compare only the common ones)
  expect(picker.filter((n) => after.includes(n)).indexOf(name)).toBe(after.filter((n) => picker.includes(n)).indexOf(name));
  await page.goto(MANAGE);
  await page.getByTestId(`category-down-${id}`).click();
  await expect.poll(() => tabNames(page)).toEqual(before);
  // first row cannot go up
  const first = page.locator('[data-testid^="category-up-"]').first();
  await expect(first).toBeDisabled();
  // move to the very top and back
  for (let i = 0; i < before.length; i++) {
    const b = page.getByTestId(`category-up-${id}`);
    if (await b.isDisabled()) break;
    await b.click();
    await expect.poll(async () => (await tabNames(page)).indexOf(name)).toBe(before.length - 2 - i >= 0 ? before.length - 2 - i : 0);
  }
  expect((await tabNames(page))[0]).toBe(name);
  await page.goto("/invoices/new");
  await hydrated(page);
  expect((await opts(page.getByTestId("doc-category")))[1].trim()).toBe(name);
  await removeCategory(page, name);
});

test("hide: gone from pickers, still visible to manage; documents and bookings keep it; show restores", async ({ page }) => {
  const name = uid("HideMe");
  const id = await addCategory(page, name);
  const c = await createClient(page, { name: uid("HideC"), name2: "" });
  await openNewDoc(page, "invoice", { client: c.label, category: name });
  await fillItem(page, 0, "Hidden cat job", 1, 100);
  const inv = await saveDoc(page);
  await expect(page.locator("main")).toContainText(name);
  const bid = await createBooking(page, { title: uid("HideBk"), category: name, client: c.label });

  await page.goto(MANAGE);
  await page.getByTestId(`category-toggle-${id}`).click();
  await expect(page.getByTestId(`category-toggle-${id}`)).toHaveText("Show");
  await expect(page.getByTestId(`category-row-${id}`)).toContainText("Hidden");
  // pickers no longer offer it
  await page.goto("/invoices/new"); await hydrated(page);
  expect(await opts(page.getByTestId("doc-category"))).not.toContain(name);
  await page.goto("/quotes/new"); await hydrated(page);
  expect(await opts(page.getByTestId("doc-category"))).not.toContain(name);
  await page.goto("/bookings/new");
  expect(await opts(page.getByTestId("booking-category"))).not.toContain(name);
  await page.goto("/bookings");
  expect(await opts(page.getByTestId("booking-filter-category"))).not.toContain(name);
  // the settings screen still lists it
  await page.goto(MANAGE);
  await expect(row(page, name)).toHaveCount(1);

  // documents and bookings are intact
  await page.goto(`/invoices/${inv.id}`);
  await expect(page.locator("main")).toContainText(name);
  await page.goto(`/bookings/${bid}`);
  await expect(page.getByTestId("booking-category")).toHaveText(name);
  // editing keeps the hidden category rather than silently dropping it (form shows it, save preserves it)
  await page.goto(`/invoices/${inv.id}/edit`);
  await hydrated(page);
  expect.soft(await selectedText(page.getByTestId("doc-category")), "form shows a hidden category as \"No category\"").toBe(name);
  await page.getByTestId("doc-notes").fill("edited while category hidden");
  await page.getByTestId("doc-save").click();
  await page.waitForURL(new RegExp(`/invoices/${inv.id}$`));
  await expect(page.locator("main")).toContainText(name);
  await page.goto(`/bookings/${bid}/edit`);
  await hydrated(page, "booking-form");
  expect.soft(await selectedText(page.getByTestId("booking-category")), "booking form shows a hidden category as \"No category\"").toBe(name);
  await page.getByTestId("booking-notes").fill("edited while category hidden");
  await page.getByTestId("booking-save").click();
  await page.waitForURL(new RegExp(`/bookings/${bid}$`));
  await expect(page.getByTestId("booking-category")).toHaveText(name);

  // show again
  await page.goto(MANAGE);
  await page.getByTestId(`category-toggle-${id}`).click();
  await expect(page.getByTestId(`category-toggle-${id}`)).toHaveText("Hide");
  await page.goto("/bookings/new");
  expect(await opts(page.getByTestId("booking-category"))).toContain(name);

  // delete is blocked while a booking / document uses it, then allowed once they are gone
  await page.goto(MANAGE);
  await page.getByTestId(`category-delete-${id}`).click();
  await expect(page.getByTestId("catalog-error")).toContainText(/can't be deleted/);
  await deleteDoc(page, "invoice", inv.id);
  await page.goto(MANAGE);
  await page.getByTestId(`category-delete-${id}`).click();
  await expect(page.getByTestId("catalog-error")).toContainText(/can't be deleted/); // booking still uses it
  await deleteBooking(page, bid);
  await page.goto(MANAGE);
  await page.getByTestId(`category-delete-${id}`).click();
  await expect(page.getByText("Deleted.")).toBeVisible();
  await expect(row(page, name)).toHaveCount(0);
});

test("delete rules: blocked with services; seeded categories blocked; empty one deletes", async ({ page }) => {
  const name = uid("DelRules");
  const id = await addCategory(page, name);
  const slug = (await page.locator(`[data-testid=category-row-${id}] label`).first().innerText()).match(/\(([^)]+)\)/)![1];
  await createCatalogItem(page, "addon", { name: uid("Svc"), price: "10", cat: slug });
  await page.goto(MANAGE + `&cat=${slug}`);
  await page.getByTestId(`category-delete-${id}`).click();
  await expect(page.getByTestId("catalog-error")).toContainText(/can't be deleted/);
  await expect(row(page, name)).toHaveCount(1);
  // remove the service, then deletion works
  await page.goto(`/catalog?cat=${slug}`);
  const card = page.getByTestId("section-addon").getByTestId("addon-card");
  await card.locator("summary").first().click();
  await card.getByTestId("addon-delete").click();
  await page.goto(MANAGE);
  await page.getByTestId(`category-delete-${id}`).click();
  await expect(page.getByText("Deleted.")).toBeVisible();
  await expect(row(page, name)).toHaveCount(0);
  // a seeded category that has services cannot be deleted
  const seedId = await rowId(page, "Wedding Photography");
  await page.getByTestId(`category-delete-${seedId}`).click();
  await expect(page.getByTestId("catalog-error")).toContainText(/can't be deleted/);
  await expect(row(page, "Wedding Photography")).toHaveCount(1);
});

test("manage categories panel opens and closes", async ({ page }) => {
  await page.goto("/catalog");
  await expect(page.getByTestId("cat-manage-panel")).toHaveCount(0);
  await page.getByTestId("cat-manage-open").click();
  await expect(page.getByTestId("cat-manage-panel")).toBeVisible();
  await expect(page.getByTestId("cat-manage-open")).toHaveText("Close categories");
  await page.getByTestId("cat-manage-open").click();
  await expect(page.getByTestId("cat-manage-panel")).toHaveCount(0);
  void deleteDoc;
});
