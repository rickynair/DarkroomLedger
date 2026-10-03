import { test, expect } from "@playwright/test";
import { uid } from "./helpers";

// 1x1 PNG
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test.describe.configure({ mode: "serial" });

test("save business profile and bank details, persists on reload", async ({ page }) => {
  const name = uid("Studio");
  await page.goto("/settings");
  await page.getByTestId("settings-name").fill(name);
  await page.getByTestId("settings-address").fill("12 Jalan Test\n50000 KL");
  await page.getByTestId("settings-phone").fill("+60 12-345 6789");
  await page.getByTestId("settings-email").fill("hello@studio.test");
  await page.getByTestId("settings-bank-name").fill("Maybank");
  await page.getByTestId("settings-bank-account-name").fill("Studio Sdn Bhd");
  await page.getByTestId("settings-bank-account-no").fill("1122334455");
  await page.getByTestId("settings-payment-notes").fill("Pay within 7 days");
  await page.getByTestId("settings-save").click();
  await expect(page.getByTestId("settings-saved")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("settings-name")).toHaveValue(name);
  await expect(page.getByTestId("settings-address")).toHaveValue("12 Jalan Test\n50000 KL");
  await expect(page.getByTestId("settings-bank-name")).toHaveValue("Maybank");
  await expect(page.getByTestId("settings-bank-account-no")).toHaveValue("1122334455");
  await expect(page.getByTestId("settings-payment-notes")).toHaveValue("Pay within 7 days");
});

test("invalid email shows field error", async ({ page }) => {
  await page.goto("/settings");
  await page.getByTestId("settings-email").fill("not-an-email");
  await page.locator("main form").evaluate((f: HTMLFormElement) => (f.noValidate = true));
  await page.getByTestId("settings-save").click();
  await expect(page.getByTestId("settings-error")).toBeVisible();
  await expect(page.locator("#settings-email-err")).toBeVisible();
});

test("upload logo, preview, persist, then remove", async ({ page }) => {
  await page.goto("/settings");
  await page.getByTestId("settings-logo").setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByTestId("settings-logo-preview")).toBeVisible();
  await page.getByTestId("settings-save").click();
  await expect(page.getByTestId("settings-saved")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("settings-logo-preview")).toBeVisible();
  await page.getByTestId("settings-logo-remove").click();
  await page.getByTestId("settings-save").click();
  await expect(page.getByTestId("settings-saved")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("settings-logo-preview")).toHaveCount(0);
});

test("oversize logo rejected client-side", async ({ page }) => {
  await page.goto("/settings");
  await page.getByTestId("settings-logo").setInputFiles({
    name: "big.png", mimeType: "image/png", buffer: Buffer.concat([PNG, Buffer.alloc(600 * 1024)]),
  });
  await expect(page.getByTestId("settings-logo-error")).toContainText("500KB");
});

test("wrong file type rejected", async ({ page }) => {
  await page.goto("/settings");
  await page.getByTestId("settings-logo").setInputFiles({ name: "x.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
  await expect(page.getByTestId("settings-logo-error")).toContainText(/PNG, JPEG or WebP/);
});

test("fake image (text renamed .png) rejected server-side", async ({ page }) => {
  await page.goto("/settings");
  await page.getByTestId("settings-logo").setInputFiles({ name: "fake.png", mimeType: "image/png", buffer: Buffer.from("not really a png at all") });
  await page.getByTestId("settings-save").click();
  await expect(page.getByTestId("settings-logo-error")).toContainText(/valid PNG, JPEG or WebP/);
});

test("validation error keeps what the user typed", async ({ page }) => {
  await page.goto("/settings");
  await page.getByTestId("settings-phone").fill("0199998888");
  await page.getByTestId("settings-email").fill("bad-email");
  await page.locator("main form").evaluate((f: HTMLFormElement) => (f.noValidate = true));
  await page.getByTestId("settings-save").click();
  await expect(page.locator("#settings-email-err")).toBeVisible();
  await expect(page.getByTestId("settings-phone")).toHaveValue("0199998888");
  await expect(page.getByTestId("settings-email")).toHaveValue("bad-email");
});
