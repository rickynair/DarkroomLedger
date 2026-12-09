import { test, expect, type Browser } from "@playwright/test";
import bcrypt from "bcryptjs";
import { sql } from "./dbx";

// Login throttling, session revocation and security headers. Uses throwaway users so the real test owner is never locked
// or logged out; throttle rows are removed afterwards.
const BASE = `http://localhost:${process.env.E2E_PORT ?? 3100}`;
const PW = "throwaway-1234-Ab";
const NEW_PW = "throwaway-5678-Cd";

test.use({ storageState: { cookies: [], origins: [] } });

const stamp = () => `${Date.now()}${Math.floor(Math.random() * 1000)}`;

async function makeUser(label: string) {
  const email = `${label}-${stamp()}@example.com`;
  await sql("insert into users (email, password_hash) values ($1, $2)", [email, await bcrypt.hash(PW, 4)]);
  return email;
}
async function cleanup(email: string, extraKeys: string[] = []) {
  await sql("delete from login_attempts where key = any($1) or key like 'ip:198.51.100.%'", [[`email:${email}`, ...extraKeys]]);
  await sql("delete from users where email = $1", [email]);
}

// Every browser here would otherwise share ip:127.0.0.1, so each sign-in pretends to come from its own address
// (the IP lockout itself is covered by the test that passes explicit headers).
const randomIp = () => `198.51.100.${Math.floor(Math.random() * 250) + 1}`;

async function signIn(browser: Browser, email: string, password = PW, headers: Record<string, string> = { "x-forwarded-for": randomIp() }) {
  const ctx = await browser.newContext({ baseURL: BASE, storageState: { cookies: [], origins: [] }, extraHTTPHeaders: headers });
  const page = await ctx.newPage();
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  return { ctx, page };
}

test("5 bad logins lock the email, even the right password is refused, success after unlock resets", async ({ browser }) => {
  const email = await makeUser("lock");
  try {
    for (let i = 1; i <= 4; i++) {
      const { ctx, page } = await signIn(browser, email, "wrong-password");
      await expect(page.locator("p[role=alert]")).toContainText("Incorrect email or password");
      await ctx.close();
    }
    const fifth = await signIn(browser, email, "wrong-password");
    await expect(fifth.page.locator("p[role=alert]")).toContainText(/Too many attempts\. Try again in \d+ minutes?\./);
    await fifth.ctx.close();

    // correct password is not accepted while locked
    const locked = await signIn(browser, email, PW);
    await expect(locked.page).toHaveURL(/\/login/);
    await expect(locked.page.locator("p[role=alert]")).toContainText("Too many attempts. Try again in 15 minutes.");
    await locked.ctx.close();

    // lock expires -> sign-in works and the counter is cleared
    await sql("update login_attempts set locked_until = now() - interval '1 minute', window_start = now() - interval '20 minutes' where key = $1", [`email:${email}`]);
    const ok = await signIn(browser, email, PW);
    await expect(ok.page).not.toHaveURL(/\/login/);
    await ok.ctx.close();
    expect(await sql("select 1 from login_attempts where key = $1", [`email:${email}`])).toHaveLength(0);
  } finally {
    await cleanup(email);
  }
});

test("unknown emails are throttled the same way (no account enumeration) and by IP", async ({ browser }) => {
  const ip = `203.0.113.${Math.floor(Math.random() * 200) + 1}`;
  const headers = { "x-forwarded-for": ip };
  try {
    for (let i = 0; i < 4; i++) {
      const { ctx, page } = await signIn(browser, `nobody-${stamp()}@example.com`, "whatever-123", headers);
      await expect(page.locator("p[role=alert]")).toContainText("Incorrect email or password");
      await ctx.close();
    }
    const fifth = await signIn(browser, `nobody-${stamp()}@example.com`, "whatever-123", headers);
    await expect(fifth.page.locator("p[role=alert]")).toContainText("Too many attempts");
    await fifth.ctx.close();
    // a brand-new email from the same IP is locked too
    const other = await signIn(browser, `fresh-${stamp()}@example.com`, "whatever-123", headers);
    await expect(other.page.locator("p[role=alert]")).toContainText("Too many attempts");
    await other.ctx.close();
  } finally {
    await sql("delete from login_attempts where key = $1 or key like 'email:nobody-%' or key like 'email:fresh-%'", [`ip:${ip}`]);
  }
});

test("changing the password signs out other devices but keeps this one", async ({ browser }) => {
  const email = await makeUser("pwrevoke");
  try {
    const a = await signIn(browser, email);
    const b = await signIn(browser, email);
    await expect(a.page).not.toHaveURL(/\/login/);
    await expect(b.page).not.toHaveURL(/\/login/);

    await a.page.goto("/settings?advanced=1");
    await a.page.getByTestId("settings-password-toggle").click();
    await a.page.waitForFunction(() => Object.keys(document.querySelector("[data-testid=pw-save]")!).some((k) => k.startsWith("__reactProps")));
    await a.page.getByTestId("pw-current").fill(PW);
    await a.page.getByTestId("pw-new").fill(NEW_PW);
    await a.page.getByTestId("pw-again").fill(NEW_PW);
    await a.page.getByTestId("pw-save").click();
    await expect(a.page.getByTestId("password-saved")).toBeVisible();

    await a.page.goto("/clients");
    await expect(a.page).toHaveURL(/\/clients$/);
    await b.page.goto("/clients");
    await expect(b.page).toHaveURL(/\/login/);
    // the revoked device is also refused by the PDF/API routes
    expect((await b.ctx.request.get("/api/documents/1/pdf", { maxRedirects: 0 })).status()).toBe(401);
    await a.ctx.close();
    await b.ctx.close();
  } finally {
    await cleanup(email);
  }
});

test("Log out of all devices: confirm, then every session is revoked", async ({ browser }) => {
  const email = await makeUser("logoutall");
  try {
    const a = await signIn(browser, email);
    const b = await signIn(browser, email);
    await a.page.goto("/settings?advanced=1");
    // dismissing the confirm does nothing
    a.page.once("dialog", (d) => d.dismiss());
    await a.page.getByTestId("settings-logout-all").click();
    await a.page.goto("/clients");
    await expect(a.page).toHaveURL(/\/clients$/);

    await a.page.goto("/settings?advanced=1");
    a.page.once("dialog", (d) => d.accept());
    await a.page.getByTestId("settings-logout-all").click();
    await expect(a.page).toHaveURL(/\/login/);
    await b.page.goto("/clients");
    await expect(b.page).toHaveURL(/\/login/);
    await b.page.goto("/login");
    await expect(b.page.getByRole("button", { name: "Sign in" })).toBeVisible(); // not bounced back into the app
    // signing in again works
    const c = await signIn(browser, email);
    await expect(c.page).not.toHaveURL(/\/login/);
    await a.ctx.close();
    await b.ctx.close();
    await c.ctx.close();
  } finally {
    await cleanup(email);
  }
});

test("security headers are set", async ({ request }) => {
  const res = await request.get("/login");
  const h = res.headers();
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["x-frame-options"]).toBe("SAMEORIGIN");
  expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(h["permissions-policy"]).toContain("camera=()");
  expect(h["content-security-policy"]).toContain("frame-ancestors 'self'");
});
