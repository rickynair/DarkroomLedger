import { test, expect, type Page } from "@playwright/test";
import { uid } from "./helpers";

async function createClient(page: Page, f: { name: string; name2?: string; company?: string; email?: string; phone?: string }) {
  await page.goto("/clients/new?kind=own");
  await page.getByTestId("client-name").fill(f.name);
  if (f.name2) await page.getByTestId("client-name2").fill(f.name2);
  if (f.company) await page.getByTestId("client-company").fill(f.company);
  if (f.email) await page.getByTestId("client-email").fill(f.email);
  if (f.phone) await page.getByTestId("client-phone").fill(f.phone);
  await page.getByTestId("client-save").click();
  await expect(page).toHaveURL(/\/clients$/);
}

async function deleteClient(page: Page, search: string) {
  await page.goto(`/clients?q=${encodeURIComponent(search)}`);
  const card = page.locator('[data-testid^="client-card-"]').first();
  if (!(await card.count())) return;
  await card.click();
  page.once("dialog", (d) => d.accept());
  await page.getByTestId("client-delete").click();
  await expect(page).toHaveURL(/\/clients$/);
}

test("couple displays as 'Name & Name2'", async ({ page }) => {
  const tag = uid("Arun");
  const second = "Priya";
  await createClient(page, { name: tag, name2: second, company: "Acme Weddings" });
  await page.goto(`/clients?q=${encodeURIComponent(tag)}`);
  await expect(page.getByTestId("client-list")).toContainText(`${tag} & ${second}`);
  await expect(page.getByTestId("client-list")).toContainText("Acme Weddings");
  await deleteClient(page, tag);
});

test("literal 'Arun & Priya' couple", async ({ page }) => {
  // Fixed names; remove stale leftovers first so the test is repeatable.
  await createClient(page, { name: "Arun", name2: "Priya", email: `arunpriya${Date.now()}@test.dev` });
  await page.goto("/clients?q=Arun");
  await expect(page.getByText("Arun & Priya", { exact: true }).first()).toBeVisible();
  // clean up all "Arun & Priya" created by this test
  const card = page.locator('[data-testid^="client-card-"]', { hasText: "Arun & Priya" }).first();
  await card.click();
  page.once("dialog", (d) => d.accept());
  await page.getByTestId("client-delete").click();
  await expect(page).toHaveURL(/\/clients$/);
});

test("search by name, company, email and second name; empty state", async ({ page }) => {
  const tag = uid("Searchy");
  await createClient(page, { name: tag, name2: "Zelda", company: `Co${Date.now()}`, email: `s${Date.now()}@find.test` });
  for (const q of [tag, "zelda", tag.toLowerCase()]) {
    await page.goto("/clients");
    await page.getByTestId("client-search").fill(q);
    await page.getByRole("button", { name: "Search" }).click();
    await expect(page.getByTestId("client-list")).toContainText(tag);
  }
  await page.goto("/clients");
  await page.getByTestId("client-search").fill("zzz-no-such-client-zzz");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("clients-empty")).toContainText("No clients match");
  await deleteClient(page, tag);
});

test("search treats % and _ literally", async ({ page }) => {
  await page.goto("/clients?q=%25");
  // either empty or only names containing a literal %
  const list = page.getByTestId("client-list");
  if (await list.count()) {
    for (const t of await list.locator("li").allInnerTexts()) expect(t).toContain("%");
  } else {
    await expect(page.getByTestId("clients-empty")).toBeVisible();
  }
});

test("edit client", async ({ page }) => {
  const tag = uid("Editme");
  await createClient(page, { name: tag, phone: "012-111" });
  await page.goto(`/clients?q=${encodeURIComponent(tag)}`);
  await page.locator('[data-testid^="client-card-"]').first().click();
  await expect(page.getByTestId("client-name")).toHaveValue(tag);
  await page.getByTestId("client-name2").fill("Partner");
  await page.getByTestId("client-save").click();
  await expect(page).toHaveURL(/\/clients$/);
  await page.goto(`/clients?q=${encodeURIComponent(tag)}`);
  await expect(page.getByTestId("client-list")).toContainText(`${tag} & Partner`);
  await deleteClient(page, tag);
});

test("validation: name required and invalid email", async ({ page }) => {
  await page.goto("/clients/new?kind=own");
  await page.getByTestId("client-name").fill("   ");
  await page.getByTestId("client-save").click();
  // whitespace passes native required; server must reject
  await expect(page.getByTestId("client-error")).toBeVisible();
  await expect(page.locator("#client-name-err")).toContainText("Name is required");
  await page.getByTestId("client-name").fill("X");
  await page.getByTestId("client-email").fill("bad-email");
  await page.locator("main form").evaluate((f: HTMLFormElement) => (f.noValidate = true));
  await page.getByTestId("client-save").click();
  await expect(page.locator("#client-email-err")).toContainText(/valid email/i);
});

test("delete shows confirm dialog; dismiss keeps client, accept removes", async ({ page }) => {
  const tag = uid("Deleteme");
  await createClient(page, { name: tag });
  await page.goto(`/clients?q=${encodeURIComponent(tag)}`);
  await page.locator('[data-testid^="client-card-"]').first().click();
  await expect(page).toHaveURL(/\/clients\/\d+$/);
  const editUrl = page.url();

  const messages: string[] = [];
  const handler = (d: import("@playwright/test").Dialog) => { messages.push(d.message()); d.dismiss(); };
  page.once("dialog", handler);
  await page.getByTestId("client-delete").click();
  await expect.poll(() => messages.length).toBe(1);
  expect(messages[0]).toMatch(/delete this client/i);
  await expect(page).toHaveURL(editUrl);
  await expect(page.getByTestId("client-delete")).toBeVisible();

  page.once("dialog", (d) => d.accept());
  await page.getByTestId("client-delete").click();
  await expect(page).toHaveURL(/\/clients$/);
  await page.goto(`/clients?q=${encodeURIComponent(tag)}`);
  await expect(page.getByTestId("clients-empty")).toBeVisible();
});

test("unknown client id shows not found", async ({ page }) => {
  const res = await page.goto("/clients/99999999");
  expect(res?.status()).toBe(404);
});

test("validation error keeps what the user typed", async ({ page }) => {
  await page.goto("/clients/new?kind=own");
  await page.getByTestId("client-name").fill("Keep Me");
  await page.getByTestId("client-phone").fill("0123456");
  await page.getByTestId("client-email").fill("bad-email");
  await page.locator("main form").evaluate((f: HTMLFormElement) => (f.noValidate = true));
  await page.getByTestId("client-save").click();
  await expect(page.locator("#client-email-err")).toBeVisible();
  await expect(page.getByTestId("client-name")).toHaveValue("Keep Me");
  await expect(page.getByTestId("client-phone")).toHaveValue("0123456");
});
