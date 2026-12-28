import { test, expect } from "@playwright/test";
import { OWNER } from "./helpers";

test.describe("auth", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("login page branding and title", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Darkroom Ledger" })).toBeVisible();
    await expect(page.getByText("Where your business develops.")).toBeVisible();
    await expect(page).toHaveTitle(/Darkroom Ledger/);
  });

  test("wrong password shows error", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(OWNER.email);
    await page.getByLabel("Password").fill("wrong-password");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.locator("p[role=alert]")).toContainText("Incorrect email or password");
    await expect(page).toHaveURL(/\/login/);
  });

  test("unknown email shows error", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill("nobody@example.com");
    await page.getByLabel("Password").fill("whatever123");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.locator("p[role=alert]")).toContainText("Incorrect email or password");
  });

  for (const path of ["/", "/clients", "/catalog", "/settings", "/catalog/terms"]) {
    test(`unauthenticated ${path} redirects to /login`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveURL(/\/login/);
    });
  }

  test("login then logout", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(OWNER.email);
    await page.getByLabel("Password").fill(OWNER.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).not.toHaveURL(/\/login/);
    await expect(page.locator("header").getByRole("button", { name: "Log out" })).toHaveCount(0); // header no longer has Log out
    await page.getByTestId("settings-gear").click();
    await expect(page).toHaveURL(/\/settings$/);
    await page.goto("/settings?advanced=1");
    await page.getByTestId("settings-logout").click();
    await expect(page).toHaveURL(/\/login/);
    await page.goto("/clients");
    await expect(page).toHaveURL(/\/login/);
  });

  test("logged-in user visiting /login is redirected away", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(OWNER.email);
    await page.getByLabel("Password").fill(OWNER.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).not.toHaveURL(/\/login/);
    await page.goto("/login");
    await expect(page).not.toHaveURL(/\/login/);
  });
});

test("app pages have Darkroom Ledger in title", async ({ page }) => {
  await page.goto("/clients");
  await expect(page).toHaveTitle(/Darkroom Ledger/);
});
