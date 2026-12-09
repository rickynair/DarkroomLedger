import { test, expect, type Browser } from "@playwright/test";
import bcrypt from "bcryptjs";
import { OWNER, uid } from "./helpers";
import { sql } from "./dbx";
import { createClient, kl } from "./docs";
import { createGig, deleteGig, gigId } from "./gigs-util";

// 1x1 PNG
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test.describe.configure({ mode: "serial" });

test("save business profile and bank details, persists on reload", async ({ page }) => {
  const name = uid("Studio");
  await page.goto("/settings?advanced=1");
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
  await page.goto("/settings?advanced=1");
  await page.getByTestId("settings-email").fill("not-an-email");
  await page.locator("form").filter({ has: page.getByTestId("settings-save") }).evaluate((f: HTMLFormElement) => (f.noValidate = true));
  await page.getByTestId("settings-save").click();
  await expect(page.getByTestId("settings-error")).toBeVisible();
  await expect(page.locator("#settings-email-err")).toBeVisible();
});

test("upload logo, preview, persist, then remove", async ({ page }) => {
  await page.goto("/settings?advanced=1");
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
  await page.goto("/settings?advanced=1");
  await page.getByTestId("settings-logo").setInputFiles({
    name: "big.png", mimeType: "image/png", buffer: Buffer.concat([PNG, Buffer.alloc(600 * 1024)]),
  });
  await expect(page.getByTestId("settings-logo-error")).toContainText("500KB");
});

test("wrong file type rejected", async ({ page }) => {
  await page.goto("/settings?advanced=1");
  await page.getByTestId("settings-logo").setInputFiles({ name: "x.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
  await expect(page.getByTestId("settings-logo-error")).toContainText(/PNG, JPEG or WebP/);
});

test("fake image (text renamed .png) rejected server-side", async ({ page }) => {
  await page.goto("/settings?advanced=1");
  await page.getByTestId("settings-logo").setInputFiles({ name: "fake.png", mimeType: "image/png", buffer: Buffer.from("not really a png at all") });
  await page.getByTestId("settings-save").click();
  await expect(page.getByTestId("settings-logo-error")).toContainText(/valid PNG, JPEG or WebP/);
});

test("validation error keeps what the user typed", async ({ page }) => {
  await page.goto("/settings?advanced=1");
  await page.getByTestId("settings-phone").fill("0199998888");
  await page.getByTestId("settings-email").fill("bad-email");
  await page.locator("form").filter({ has: page.getByTestId("settings-save") }).evaluate((f: HTMLFormElement) => (f.noValidate = true));
  await page.getByTestId("settings-save").click();
  await expect(page.locator("#settings-email-err")).toBeVisible();
  await expect(page.getByTestId("settings-phone")).toHaveValue("0199998888");
  await expect(page.getByTestId("settings-email")).toHaveValue("bad-email");
});


// ---------------------------------------------------------------------------------------------------------------------------
// Settings hub: account, password, logout, terms link, backup
// ---------------------------------------------------------------------------------------------------------------------------
const BASE = `http://localhost:${process.env.E2E_PORT ?? 3100}`;
const NEW_PW = "changed-5678-Xy";

async function signIn(browser: Browser, password: string) {
  const ctx = await browser.newContext({ baseURL: BASE, storageState: { cookies: [], origins: [] } });
  const page = await ctx.newPage();
  await page.goto("/login");
  await page.getByLabel("Email").fill(OWNER.email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  return { ctx, page };
}

/** Safety net: whatever happens in the password tests, the owner's password goes back to the one other specs log in with. */
async function restoreOwnerPassword() {
  // token_version back to 0 so the shared storageState session (issued at setup) stays valid for later specs.
  await sql("update users set password_hash = $1, token_version = 0 where email = $2", [await bcrypt.hash(OWNER.password, 10), OWNER.email]);
}

test("settings page: sections, account email, links", async ({ page }) => {
  await page.goto("/settings?advanced=1");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Settings");
  await expect(page.getByTestId("settings-account-email")).toHaveText(OWNER.email);
  await expect(page.getByTestId("theme-darkroom")).toBeVisible();
  await expect(page.getByTestId("settings-logout")).toBeVisible();
  await expect(page.getByTestId("settings-save")).toBeVisible();
  await expect(page.getByTestId("settings-backup")).toHaveAttribute("href", "/settings/backup");
  await expect(page.getByTestId("settings-backup")).toHaveAttribute("download", "");
  await expect(page.getByTestId("settings-terms")).toHaveAttribute("href", "/catalog/terms");
  await page.getByTestId("settings-terms").click();
  await expect(page).toHaveURL(/\/catalog\/terms/);
  await expect(page.getByTestId("terms-body")).toBeVisible();
});

test("change password: collapsed by default; wrong current, mismatch, too short are refused and change nothing", async ({ page, browser }) => {
  await page.goto("/settings?advanced=1");
  await expect(page.getByTestId("pw-current")).toBeHidden(); // inside the collapsed "Change password"
  await page.getByTestId("settings-password-toggle").click();
  await expect(page.getByTestId("pw-current")).toBeVisible();
  await page.waitForFunction(() => Object.keys(document.querySelector("[data-testid=pw-save]")!).some((k) => k.startsWith("__reactProps")));
  const fill = async (cur: string, next: string, again: string) => {
    await page.waitForTimeout(400); // React resets the form after each action; let that settle
    await page.getByTestId("pw-current").fill(cur);
    await page.getByTestId("pw-new").fill(next);
    await page.getByTestId("pw-again").fill(again);
  };
  // autocomplete hints help password managers
  await expect(page.getByTestId("pw-current")).toHaveAttribute("autocomplete", "current-password");
  await expect(page.getByTestId("pw-new")).toHaveAttribute("autocomplete", "new-password");
  // wrong current password
  await fill("not-the-password", NEW_PW, NEW_PW);
  await page.getByTestId("pw-save").click();
  await expect(page.getByTestId("password-error")).toContainText(/current password is incorrect/i);
  await expect(page.getByTestId("password-saved")).toHaveCount(0);
  // mismatch
  await fill(OWNER.password, NEW_PW, NEW_PW + "x");
  await page.getByTestId("pw-save").click();
  await expect(page.getByTestId("password-error")).toContainText(/don't match/i);
  // too short: the browser blocks it (minlength) ...
  await fill(OWNER.password, "short1", "short1");
  await expect(page.getByTestId("pw-new")).toHaveAttribute("minlength", "8");
  expect(await page.getByTestId("pw-new").evaluate((e: HTMLInputElement) => e.validity.tooShort)).toBe(true);
  // ... and the server refuses it too when the browser check is bypassed
  await page.locator("form").filter({ has: page.getByTestId("pw-save") }).evaluate((f: HTMLFormElement) => (f.noValidate = true));
  await page.getByTestId("pw-save").click();
  await expect(page.getByTestId("password-error")).toContainText(/at least 8 characters/i);
  // exactly 7 chars is still too short, 8 is the minimum (checked with a wrong current so nothing is changed)
  await fill("wrong", "1234567", "1234567");
  await page.getByTestId("pw-save").click();
  await expect(page.getByTestId("password-error")).toContainText(/at least 8 characters/i);
  await fill("wrong", "12345678", "12345678");
  await page.getByTestId("pw-save").click();
  await expect(page.getByTestId("password-error")).toContainText(/current password is incorrect/i);
  // absurdly long
  await fill(OWNER.password, "p".repeat(201), "p".repeat(201));
  await page.getByTestId("pw-save").click();
  await expect(page.getByTestId("password-error")).toContainText(/too long/i);
  // none of that changed the password: the old one still signs in
  const { ctx, page: p2 } = await signIn(browser, OWNER.password);
  await expect(p2).not.toHaveURL(/\/login/);
  await ctx.close();
});

test("change password: success changes it, old one stops working, then change it back", async ({ page, browser }) => {
  try {
    await page.goto("/settings?advanced=1");
    await page.getByTestId("settings-password-toggle").click();
    await page.waitForFunction(() => Object.keys(document.querySelector("[data-testid=pw-save]")!).some((k) => k.startsWith("__reactProps")));
    await page.getByTestId("pw-current").fill(OWNER.password);
    await page.getByTestId("pw-new").fill(NEW_PW);
    await page.getByTestId("pw-again").fill(NEW_PW);
    await page.getByTestId("pw-save").click();
    await expect(page.getByTestId("password-saved")).toBeVisible();
    await expect(page.getByTestId("password-error")).toHaveCount(0);
    await expect(page.getByTestId("pw-current")).toHaveValue(""); // form is cleared
    // the stored password is a hash, never the plain text
    const [row] = await sql<{ password_hash: string }>("select password_hash from users where email = $1", [OWNER.email]);
    expect(row.password_hash).not.toContain(NEW_PW);
    expect(row.password_hash).toMatch(/^\$2[aby]\$/);

    // the session that changed it stays signed in
    await page.goto("/clients");
    await expect(page).toHaveURL(/\/clients$/);

    // old password rejected, new accepted
    const old = await signIn(browser, OWNER.password);
    await expect(old.page).toHaveURL(/\/login/);
    await expect(old.page.getByText(/invalid|incorrect|wrong/i).first()).toBeVisible();
    await old.ctx.close();
    const fresh = await signIn(browser, NEW_PW);
    await expect(fresh.page).not.toHaveURL(/\/login/);
    await fresh.ctx.close();

    // change it back through the UI
    await page.goto("/settings?advanced=1");
    await page.getByTestId("settings-password-toggle").click();
    await page.waitForFunction(() => Object.keys(document.querySelector("[data-testid=pw-save]")!).some((k) => k.startsWith("__reactProps")));
    await page.getByTestId("pw-current").fill(NEW_PW);
    await page.getByTestId("pw-new").fill(OWNER.password);
    await page.getByTestId("pw-again").fill(OWNER.password);
    await page.getByTestId("pw-save").click();
    await expect(page.getByTestId("password-saved")).toBeVisible();
    const back = await signIn(browser, OWNER.password);
    await expect(back.page).not.toHaveURL(/\/login/);
    await back.ctx.close();
  } finally {
    await restoreOwnerPassword();
  }
});

test("logout from Settings ends the session", async ({ browser }) => {
  const { ctx, page } = await signIn(browser, OWNER.password);
  await expect(page).not.toHaveURL(/\/login/);
  await page.goto("/settings?advanced=1");
  await page.getByTestId("settings-logout").click();
  await expect(page).toHaveURL(/\/login/);
  expect((await ctx.cookies()).find((c) => c.name === "dl_session")?.value ?? "").toBe("");
  for (const path of ["/clients", "/settings", "/earnings"]) {
    await page.goto(path);
    await expect(page, path).toHaveURL(/\/login/);
  }
  await page.goBack().catch(() => {});
  await page.goto("/");
  await expect(page).toHaveURL(/\/login/);
  await ctx.close();
});

test.describe("backup", () => {
  const TABLES = [
    "business_profile", "clients", "categories", "catalog_items", "terms", "documents", "document_events", "document_items",
    "payment_stages", "payments", "bookings", "booking_events", "vendors", "booking_costs", "freelance_gigs", "counters", "expenses", "document_adjustments", "audit_log",
  ]; // other streams may add tables: the backup discovers them, so the checks below are "at least these"

  test("GET /settings/backup returns a JSON attachment with every table, today's date and the owner's data", async ({ page }) => {
    const client = await createClient(page, { name: uid("BackupClient"), name2: "" });
    const gigName = uid("BackupGig");
    await createGig(page, { name: gigName, amount: "42.5" });
    const res = await page.request.get("/settings/backup");
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toContain("application/json");
    expect(res.headers()["content-disposition"]).toMatch(new RegExp(`^attachment; filename="darkroom-ledger-backup-${kl(0)}\\.json"$`));
    expect(res.headers()["cache-control"]).toContain("no-store");
    const j = await res.json();
    expect(j.app).toBe("Darkroom Ledger");
    expect(j.exportedOn).toBe(kl(0));
    expect(Object.keys(j.tables)).toEqual(expect.arrayContaining(TABLES));
    for (const t of TABLES) expect(Array.isArray(j.tables[t]), t).toBe(true);
    expect(j.tables.clients.some((c: { name: string }) => c.name === client.name)).toBe(true);
    const g = j.tables.freelance_gigs.find((x: { name: string }) => x.name === gigName);
    expect(Number(g.payment_amount)).toBeCloseTo(42.5, 2);
    expect(j.tables.categories.length).toBeGreaterThan(0);
    // no credentials or assistant history in the export
    const raw = JSON.stringify(j);
    expect(j.tables).not.toHaveProperty("users");
    expect(raw).not.toContain("password_hash");
    expect(raw).not.toMatch(/\$2[aby]\$\d\d\$/);
    expect(j.tables).not.toHaveProperty("assistant_proposals");
    await deleteGig(page, await gigId(page, gigName));
  });

  test("the Download link saves a file named darkroom-ledger-backup-<date>.json that parses", async ({ page }) => {
    await page.goto("/settings?advanced=1");
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("settings-backup").click()]);
    expect(dl.suggestedFilename()).toBe(`darkroom-ledger-backup-${kl(0)}.json`);
    const path = await dl.path();
    const { readFileSync } = await import("node:fs");
    const j = JSON.parse(readFileSync(path!, "utf8"));
    expect(j.app).toBe("Darkroom Ledger");
    expect(Object.keys(j.tables).length).toBeGreaterThanOrEqual(TABLES.length);
  });

  test("requires login: signed-out requests get no data", async ({ browser }) => {
    const ctx = await browser.newContext({ baseURL: BASE, storageState: { cookies: [], origins: [] } });
    const r = await ctx.request.get("/settings/backup", { maxRedirects: 0 });
    expect([301, 302, 303, 307, 308, 401]).toContain(r.status());
    if (r.status() !== 401) expect(r.headers()["location"]).toContain("/login");
    const body = await r.text();
    expect(body).not.toContain("exportedOn");
    expect(body).not.toContain("tables");
    // following the redirect ends on the login page, never JSON
    const followed = await ctx.request.get("/settings/backup");
    expect(followed.headers()["content-type"]).not.toContain("application/json");
    expect(await followed.text()).not.toContain("exportedOn");
    // a forged/garbage session cookie does not work either
    await ctx.addCookies([{ name: "dl_session", value: "garbage.token.value", url: BASE }]);
    const forged = await ctx.request.get("/settings/backup", { maxRedirects: 0 });
    expect(forged.status()).not.toBe(200);
    await ctx.close();
  });
});

test.describe("invoice & quote numbering (continue from a Canva series)", () => {
  test("next number can be set; the next invoice uses it and the series continues", async ({ page }) => {
    await page.goto("/settings?advanced=1");
    const cur = Number(await page.getByTestId("next-invoice").inputValue());
    const target = cur + 120; // like jumping to #121+1
    await page.getByTestId("next-invoice").fill(String(target));
    await page.getByTestId("numbering-save").click();
    await expect(page.getByTestId("numbering-saved")).toBeVisible();
    await page.reload();
    await expect(page.getByTestId("next-invoice")).toHaveValue(String(target));
    const { openNewDoc, saveDoc, fillItem } = await import("./docs");
    const c = await createClient(page, {});
    await openNewDoc(page, "invoice", { client: c.label });
    await fillItem(page, 0, "Numbering test", 1, 100);
    const first = await saveDoc(page, "invoice");
    expect(first.number).toBe(`INV-${String(target).padStart(4, "0")}`);
    await openNewDoc(page, "invoice", { client: c.label });
    await fillItem(page, 0, "Numbering test 2", 1, 100);
    const second = await saveDoc(page, "invoice");
    expect(second.number).toBe(`INV-${String(target + 1).padStart(4, "0")}`);
  });

  test("rejects junk, zero, and numbers at or below ones already used", async ({ page }) => {
    await page.goto("/settings?advanced=1");
    for (const bad of ["0", ""]) {
      await page.getByTestId("next-invoice").fill(bad);
      await page.getByTestId("numbering-save").click();
      await expect(page.getByTestId("numbering-error")).toBeVisible();
    }
    await page.waitForTimeout(400); // React resets the form after each action; let that settle
    for (const bad of ["abc", "12.5"]) {
      // the browser blocks non-digits before they reach the server
      await page.getByTestId("next-invoice").fill(bad);
      expect(await page.getByTestId("next-invoice").evaluate((el: HTMLInputElement) => el.validity.valid)).toBe(false);
    }
    await page.getByTestId("next-invoice").fill("1");
    await page.getByTestId("numbering-save").click();
    await expect(page.getByTestId("numbering-error")).toContainText("higher than the last one used");
  });
});
