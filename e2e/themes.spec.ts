import { test, expect, type Page, type Browser } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { OWNER } from "./helpers";
import { sql } from "./dbx";
import { THEMES } from "../src/lib/themes";

// The theme lives on the account (users.theme) so it follows the owner to every device. These tests change it, then put it back.
test.describe.configure({ mode: "serial" });

const BASE = `http://localhost:${process.env.E2E_PORT ?? 3100}`;
const dbTheme = async () => (await sql<{ theme: string }>("select theme from users where email = $1", [OWNER.email]))[0].theme;
const html = (p: Page) => p.locator("html");
const overflow = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function settings(page: Page) {
  await page.goto("/settings?advanced=1");
  await expect(page.getByTestId("theme-darkroom")).toBeVisible();
  await page.waitForFunction(() => {
    const el = document.querySelector("[data-testid=theme-darkroom]");
    return !!el && Object.keys(el).some((k) => k.startsWith("__reactProps"));
  });
}
async function pick(page: Page, id: string) {
  await page.getByTestId(`theme-${id}`).click();
  await expect(html(page)).toHaveAttribute("data-theme", id); // applied instantly
  await expect(page.getByTestId(`theme-${id}`)).toHaveAttribute("aria-pressed", "true");
  await expect.poll(dbTheme).toBe(id); // ...and saved on the account
}
async function freshOwner(browser: Browser, viewport = { width: 1280, height: 800 }) {
  const ctx = await browser.newContext({ baseURL: BASE, viewport, storageState: { cookies: [], origins: [] } });
  const page = await ctx.newPage();
  await page.goto("/login");
  await page.getByLabel("Email").fill(OWNER.email);
  await page.getByLabel("Password").fill(OWNER.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).not.toHaveURL(/\/login/);
  return { ctx, page };
}

test.beforeAll(async () => { await sql("update users set theme = 'darkroom' where email = $1", [OWNER.email]); });
test.afterAll(async () => { await sql("update users set theme = 'darkroom' where email = $1", [OWNER.email]); });

test("default is Darkroom; the picker lists 5 dark and 6 light themes", async ({ page }) => {
  await settings(page);
  await expect(html(page)).toHaveAttribute("data-theme", "darkroom");
  expect(THEMES.map((t) => t.id)).toEqual(["darkroom", "midnight", "forest", "plum", "graphite", "paper", "daylight", "sage", "rose", "sand", "lime"]);
  for (const t of THEMES) {
    const b = page.getByTestId(`theme-${t.id}`);
    await expect(b).toBeVisible();
    await expect(b).toContainText(t.label);
    await expect(b).toHaveAttribute("aria-pressed", t.id === "darkroom" ? "true" : "false");
    expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  await expect(page.getByRole("group", { name: "Dark" }).locator("button")).toHaveCount(5);
  await expect(page.getByRole("group", { name: "Light" }).locator("button")).toHaveCount(6);
});

test("picking Paper persists server-side: survives reload and a new page load on another route", async ({ page }) => {
  await settings(page);
  await pick(page, "paper");
  await page.reload();
  await expect(html(page)).toHaveAttribute("data-theme", "paper");
  await expect(page.getByTestId("theme-paper")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("theme-darkroom")).toHaveAttribute("aria-pressed", "false");
  for (const path of ["/", "/own", "/freelance", "/earnings", "/invoices", "/clients"]) {
    await page.goto(path);
    await expect(html(page), path).toHaveAttribute("data-theme", "paper");
  }
  // the page really is light now (token applied), not just the attribute
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bg).toBe("rgb(246, 241, 234)"); // paper --bg #f6f1ea
});

test("cross-device: a brand new browser context signing in as the owner gets the same theme", async ({ browser }) => {
  const { ctx, page } = await freshOwner(browser);
  await expect(html(page)).toHaveAttribute("data-theme", "paper");
  await page.goto("/earnings");
  await expect(html(page)).toHaveAttribute("data-theme", "paper");
  // and a change made on this "second device" is what the first one sees next
  await settings(page);
  await pick(page, "sage");
  await ctx.close();
  const { ctx: ctx2, page: p2 } = await freshOwner(browser, { width: 390, height: 844 });
  await expect(html(p2)).toHaveAttribute("data-theme", "sage");
  await ctx2.close();
});

test("no flash: the server-rendered HTML already carries data-theme and the theme-color", async ({ page }) => {
  await settings(page);
  await pick(page, "midnight");
  for (const path of ["/", "/settings", "/earnings", "/own", "/freelance"]) {
    const res = await page.request.get(path); // raw HTML, no JavaScript involved
    expect(res.status()).toBe(200);
    const body = await res.text();
    expect(body, path).toMatch(/<html[^>]*data-theme="midnight"/);
    expect(body, path).toContain('name="theme-color" content="#0b1220"');
  }
  // login page (no session): follows the browser cookie, default Darkroom
  const anonCtx = await page.context().browser()!.newContext({ baseURL: BASE, storageState: { cookies: [], origins: [] } });
  const anon = await anonCtx.request.get("/login");
  expect(await anon.text()).toMatch(/<html[^>]*data-theme="darkroom"/); // another device's choice never leaks to the signed-out page
  await anonCtx.close();
});

test("login page uses the theme cookie of this device when signed out", async ({ browser }) => {
  const ctx = await browser.newContext({ baseURL: BASE, storageState: { cookies: [], origins: [] } });
  await ctx.addCookies([{ name: "dl_theme", value: "plum", url: BASE }]);
  const page = await ctx.newPage();
  await page.goto("/login");
  await expect(html(page)).toHaveAttribute("data-theme", "plum");
  const raw = await (await ctx.request.get("/login")).text();
  expect(raw).toMatch(/<html[^>]*data-theme="plum"/);
  // a junk cookie falls back to the default instead of breaking the page
  await ctx.addCookies([{ name: "dl_theme", value: "<script>", url: BASE }]);
  await page.goto("/login");
  await expect(html(page)).toHaveAttribute("data-theme", "darkroom");
  await ctx.close();
});

test("invalid theme values are rejected by the server action and change nothing", async ({ page, browser }) => {
  await settings(page);
  await pick(page, "forest");
  // capture a real setTheme call (action id + body shape), then replay it with bad values
  let captured: { url: string; headers: Record<string, string>; body: string } | null = null;
  page.on("request", (r) => {
    const h = r.headers();
    if (r.method() === "POST" && h["next-action"] && (r.postData() ?? "").includes("plum")) captured = { url: r.url(), headers: h, body: r.postData()! };
  });
  await page.getByTestId("theme-plum").click();
  await expect.poll(dbTheme).toBe("plum");
  await expect.poll(() => captured).not.toBeNull();
  const cap = captured!;
  expect(cap.body).toBe('["plum"]');
  for (const bad of ["neon", "", "PLUM", "plum ", "__proto__", "plum'; update users set theme='x'; --", "../../etc", "x".repeat(5000)]) {
    const res = await page.evaluate(async ({ cap, body }) => {
      const r = await fetch(cap.url, { method: "POST", headers: { "next-action": cap.headers["next-action"], "content-type": cap.headers["content-type"] ?? "text/plain;charset=UTF-8", accept: "text/x-component" }, body });
      return { status: r.status, text: await r.text() };
    }, { cap, body: JSON.stringify([bad]) });
    expect(res.text, `value ${JSON.stringify(bad).slice(0, 30)}`).toContain('"ok":false');
    expect(await dbTheme()).toBe("plum");
  }
  expect(await dbTheme()).toBe("plum");
  await page.reload();
  await expect(html(page)).toHaveAttribute("data-theme", "plum");
  // not logged in: the same call can't change anybody's theme
  const anon = await browser.newContext({ baseURL: BASE, storageState: { cookies: [], origins: [] } });
  const r = await anon.request.post(cap.url, { headers: { "next-action": cap.headers["next-action"], "content-type": "text/plain;charset=UTF-8" }, data: '["rose"]', maxRedirects: 0 });
  expect(r.status()).not.toBe(200);
  expect(await dbTheme()).toBe("plum");
  await anon.close();
});

test("if saving fails the picker reverts and says so", async ({ page }) => {
  await settings(page);
  await pick(page, "graphite");
  await page.route("**/settings*", (route) => (route.request().headers()["next-action"] ? route.abort() : route.continue()));
  await page.getByTestId("theme-rose").click();
  await expect(page.getByText("Couldn't save your theme")).toBeVisible();
  await expect(html(page)).toHaveAttribute("data-theme", "graphite");
  await expect(page.getByTestId("theme-graphite")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("theme-rose")).toHaveAttribute("aria-pressed", "false");
  expect(await dbTheme()).toBe("graphite");
  await page.unroute("**/settings*");
});

test("contrast check script (scripts/check-themes.mjs) passes for all 11 themes", async () => {
  let out = "";
  try {
    out = execFileSync("node", ["scripts/check-themes.mjs"], { encoding: "utf8" });
  } catch (e) {
    throw new Error("check-themes.mjs failed:\n" + (e as { stdout?: string }).stdout);
  }
  for (const t of THEMES) expect(out).toMatch(new RegExp(`${t.id}\\s+ok`));
  expect(out).not.toContain("FAIL");
});

test("all 11 themes: Home, Freelance, Own jobs, Money, Invoices, Settings at 390px have no horizontal overflow and readable text", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await settings(page);
  for (const t of THEMES) {
    await pick(page, t.id);
    for (const path of ["/", "/freelance", "/own", "/money", "/money?tab=invoices", "/settings?advanced=1"]) {
      await page.goto(path);
      await expect(html(page), `${t.id} ${path}`).toHaveAttribute("data-theme", t.id);
      await expect(page.locator("main")).toBeVisible();
      expect(await overflow(page), `${t.id} ${path} overflow`).toBeLessThanOrEqual(0);
    }
    // the rendered page uses the theme: body background == --bg, body text has strong contrast on it
    const r = await page.evaluate(() => {
      const css = getComputedStyle(document.documentElement);
      const body = getComputedStyle(document.body);
      const lum = (c: string) => {
        const [R, G, B] = (c.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
        return 0.2126 * R + 0.7152 * G + 0.0722 * B;
      };
      const a = lum(body.color), b = lum(body.backgroundColor);
      const tmp = document.createElement("span"); tmp.style.color = css.getPropertyValue("--bg").trim(); document.body.appendChild(tmp);
      const bgToken = getComputedStyle(tmp).color; tmp.remove();
      return { bg: body.backgroundColor, bgToken, ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), scheme: css.colorScheme };
    });
    expect(r.bg, t.id).toBe(r.bgToken);
    expect(r.ratio, `${t.id} body text contrast`).toBeGreaterThanOrEqual(7);
    expect(r.scheme, t.id).toContain(t.mode);
  }
});

test("restore: back to Darkroom through the picker", async ({ page }) => {
  await settings(page);
  await pick(page, "darkroom");
  await page.reload();
  await expect(html(page)).toHaveAttribute("data-theme", "darkroom");
  expect(await dbTheme()).toBe("darkroom");
});
