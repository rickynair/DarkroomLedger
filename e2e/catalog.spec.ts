import { test, expect, type Page } from "@playwright/test";
import { uid } from "./helpers";

test.describe.configure({ mode: "serial" });

const section = (page: Page, kind: string) => page.getByTestId(`section-${kind}`);

async function openAdd(page: Page, kind: string) {
  const d = page.getByTestId(`add-${kind}`);
  await d.locator("summary").click();
  await expect(d).toHaveJSProperty("open", true);
  return d;
}
async function openCard(page: Page, kind: string, name: string) {
  const card = section(page, kind).getByTestId(`${kind}-card`).filter({ hasText: name });
  await expect(card).toHaveCount(1);
  await card.locator("summary").first().click();
  await expect(card.locator("details").first()).toHaveJSProperty("open", true);
  return card;
}

test("catalog page shows category tabs and the three sections", async ({ page }) => {
  await page.goto("/catalog");
  await expect(page.getByRole("heading", { name: /Services & packages/ })).toBeVisible();
  for (const k of ["package", "unit", "addon"]) await expect(section(page, k)).toBeVisible();
  const tabs = page.locator('[data-testid^="cat-tab-"]');
  expect(await tabs.count()).toBeGreaterThan(1);
  const second = tabs.nth(1);
  await second.click();
  await expect(second).toHaveAttribute("aria-current", "page");
});

test("package: add with inclusions, edit, deactivate/activate, delete", async ({ page }) => {
  const name = uid("Pkg");
  await page.goto("/catalog");
  const add = await openAdd(page, "package");
  await add.getByTestId("package-name").fill(name);
  await add.getByTestId("package-price").fill("2500.50");
  await add.getByTestId("package-description").fill("Test package");
  await add.getByTestId("package-inclusions").fill("8 hours coverage\n2 photographers\n\n  300 edited photos  ");
  await add.getByTestId("package-save").click();
  await expect(page.getByTestId("catalog-saved")).toBeVisible();

  let card = await openCard(page, "package", name);
  await expect(card).toContainText("RM 2,500.50");
  const items = card.locator("ul > li");
  await expect(items).toHaveText(["8 hours coverage", "2 photographers", "300 edited photos"]);

  // edit
  await card.getByTestId("package-name").fill(name + " v2");
  await card.getByTestId("package-price").fill("3000");
  await card.getByTestId("package-inclusions").fill("Only one inclusion");
  await card.getByTestId("package-save").click();
  await expect(page.getByTestId("catalog-saved")).toBeVisible();
  card = await openCard(page, "package", name + " v2");
  await expect(card).toContainText("3,000.00");
  await expect(card.locator("ul > li")).toHaveText(["Only one inclusion"]);

  // deactivate
  await card.getByTestId("package-toggle").click();
  card = section(page, "package").getByTestId("package-card").filter({ hasText: name + " v2" });
  await expect(card).toContainText("Inactive");
  await card.locator("summary").first().click();
  await expect(card.getByTestId("package-toggle")).toHaveText("Activate");
  await card.getByTestId("package-toggle").click();
  card = section(page, "package").getByTestId("package-card").filter({ hasText: name + " v2" });
  await expect(card).not.toContainText("Inactive");

  // delete
  await card.locator("summary").first().click();
  await card.getByTestId("package-delete").click();
  await expect(section(page, "package")).not.toContainText(name);
});

test("per-unit service: add with unit label, edit, delete", async ({ page }) => {
  const name = uid("Unit");
  await page.goto("/catalog");
  const add = await openAdd(page, "unit");
  await add.getByTestId("unit-name").fill(name);
  await add.getByTestId("unit-price").fill("150");
  await add.getByTestId("unit-label").fill("per hour");
  await add.getByTestId("unit-save").click();
  await expect(page.getByTestId("catalog-saved")).toBeVisible();
  let card = await openCard(page, "unit", name);
  await expect(card).toContainText("RM 150.00");
  await expect(card).toContainText("per hour");
  await card.getByTestId("unit-label").fill("per day");
  await card.getByTestId("unit-save").click();
  card = section(page, "unit").getByTestId("unit-card").filter({ hasText: name });
  await expect(card).toContainText("per day");
  await card.locator("summary").first().click();
  await card.getByTestId("unit-delete").click();
  await expect(section(page, "unit")).not.toContainText(name);
});

test("add-on: add, edit price, deactivate, delete", async ({ page }) => {
  const name = uid("Addon");
  await page.goto("/catalog");
  const add = await openAdd(page, "addon");
  await add.getByTestId("addon-name").fill(name);
  await add.getByTestId("addon-price").fill("99.9");
  await add.getByTestId("addon-save").click();
  await expect(page.getByTestId("catalog-saved")).toBeVisible();
  let card = await openCard(page, "addon", name);
  await expect(card).toContainText("RM 99.90");
  await card.getByTestId("addon-price").fill("120");
  await card.getByTestId("addon-save").click();
  card = section(page, "addon").getByTestId("addon-card").filter({ hasText: name });
  await expect(card).toContainText("RM 120.00");
  await card.locator("summary").first().click();
  await card.getByTestId("addon-toggle").click();
  card = section(page, "addon").getByTestId("addon-card").filter({ hasText: name });
  await expect(card).toContainText("Inactive");
  await card.locator("summary").first().click();
  await card.getByTestId("addon-delete").click();
  await expect(section(page, "addon")).not.toContainText(name);
});

test("price validation rejects bad price", async ({ page }) => {
  await page.goto("/catalog");
  const add = await openAdd(page, "addon");
  await add.getByTestId("addon-name").fill(uid("Bad"));
  await add.getByTestId("addon-price").fill("12.345");
  await add.getByTestId("addon-save").click();
  // native pattern blocks submit
  await expect(page).toHaveURL(/\/catalog(\?cat=[^&]*)?$/);
  expect(await add.getByTestId("addon-price").evaluate((el: HTMLInputElement) => el.validity.patternMismatch)).toBe(true);
});

test("items are per category", async ({ page }) => {
  const name = uid("CatScoped");
  await page.goto("/catalog");
  const add = await openAdd(page, "addon");
  await add.getByTestId("addon-name").fill(name);
  await add.getByTestId("addon-price").fill("10");
  await add.getByTestId("addon-save").click();
  await expect(page.getByTestId("catalog-saved")).toBeVisible();
  await page.locator('[data-testid^="cat-tab-"]').nth(1).click();
  await expect(section(page, "addon")).not.toContainText(name);
  await page.locator('[data-testid^="cat-tab-"]').first().click();
  const card = await openCard(page, "addon", name);
  await card.getByTestId("addon-delete").click();
});

test("terms: edit, persist, per-category", async ({ page }) => {
  await page.goto("/catalog");
  await page.getByTestId("terms-link").click();
  await expect(page).toHaveURL(/\/catalog\/terms/);
  const body = page.getByTestId("terms-body");
  const original = await body.inputValue();
  const text = `1. Test term ${Date.now()}\n2. Second line`;
  await body.fill(text);
  await page.getByTestId("terms-save").click();
  await expect(page.getByTestId("terms-saved")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("terms-body")).toHaveValue(text);
  // other category unaffected
  await page.locator('[data-testid^="cat-tab-"]').nth(1).click();
  await expect(page.getByTestId("terms-body")).not.toHaveValue(text);
  await page.locator('[data-testid^="cat-tab-"]').first().click();
  await page.getByTestId("terms-body").fill(original);
  await page.getByTestId("terms-save").click();
  await expect(page.getByTestId("terms-saved")).toBeVisible();
});

test("terms too long shows error and stays on same category", async ({ page }) => {
  await page.goto("/catalog/terms");
  const second = page.locator('[data-testid^="cat-tab-"]').nth(1);
  await second.click();
  await expect(second).toHaveAttribute("aria-current", "page");
  const cur = page.url();
  // maxLength attr blocks typing; remove it to hit the server validation
  await page.getByTestId("terms-body").evaluate((el: HTMLTextAreaElement) => { el.removeAttribute("maxlength"); el.value = "x".repeat(10001); });
  await page.getByTestId("terms-save").click();
  await expect(page.locator("p[role=alert]")).toContainText(/too long/i);
  await expect(page.locator('[data-testid^="cat-tab-"]').nth(1)).toHaveAttribute("aria-current", "page");
  void cur;
});
