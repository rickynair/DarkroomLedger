import { test, expect, request as pwRequest } from "@playwright/test";
import { promises as fs } from "node:fs";
import path from "node:path";

test.describe.configure({ mode: "serial" });

const PORT = process.env.E2E_PORT ?? 3100;
const DIR = `/tmp/dl-e2e-backups-${PORT}`;
const BASE = `http://localhost:${PORT}`;
const SECRET = "e2e-cron-secret";
const files = async () => (await fs.readdir(DIR).catch(() => [])).filter((f) => f.endsWith(".json")).sort();

test.beforeAll(async () => { await fs.rm(DIR, { recursive: true, force: true }); });
test.afterAll(async () => { await fs.rm(DIR, { recursive: true, force: true }); });

test("the weekly job refuses callers without the secret and needs no login", async () => {
  const anon = await pwRequest.newContext({ baseURL: BASE, storageState: { cookies: [], origins: [] } });
  expect((await anon.get("/api/cron/backup")).status()).toBe(401);
  expect((await anon.get("/api/cron/backup", { headers: { authorization: "Bearer wrong" } })).status()).toBe(401);
  expect((await anon.get("/api/cron/backup", { headers: { authorization: SECRET } })).status()).toBe(401); // the Bearer prefix is required
  expect((await files()).length).toBe(0);
  const ok = await anon.get("/api/cron/backup", { headers: { authorization: `Bearer ${SECRET}` } });
  expect(ok.status()).toBe(200);
  const j = await ok.json();
  expect(j.ok).toBe(true);
  expect(j.name).toMatch(/^darkroom-ledger-auto-\d{4}-\d{2}-\d{2}-\d{6}\.json$/);
  const saved = JSON.parse(await fs.readFile(path.join(DIR, j.name), "utf8"));
  expect(saved.app).toBe("Darkroom Ledger");
  expect(Object.keys(saved.tables)).not.toContain("users");
  expect(JSON.stringify(saved)).not.toMatch(/password_hash|refresh_token/i);
  await anon.dispose();
});

test("only the newest 8 are kept", async () => {
  await fs.mkdir(DIR, { recursive: true });
  for (let i = 1; i <= 10; i++) await fs.writeFile(path.join(DIR, `darkroom-ledger-auto-2020-01-${String(i).padStart(2, "0")}-030000.json`), "{}");
  const anon = await pwRequest.newContext({ baseURL: BASE, storageState: { cookies: [], origins: [] } });
  expect((await anon.get("/api/cron/backup", { headers: { authorization: `Bearer ${SECRET}` } })).status()).toBe(200);
  const left = await files();
  expect(left.length).toBe(8);
  expect(left.some((f) => f.includes("2020-01-01-"))).toBe(false); // oldest went first
  expect(left.some((f) => f.includes("2020-01-10-"))).toBe(true);
  expect(left[left.length - 1]).toMatch(/darkroom-ledger-auto-20(2[6-9]|[3-9]\d)/); // today's is kept
  await anon.dispose();
});

test("Settings lists the backups, Back up now adds one, downloads work and odd names are refused", async ({ page, request }) => {
  await page.goto("/settings?advanced=1");
  const card = page.getByTestId("autobackup-card");
  await expect(card).toBeVisible();
  const before = await page.getByTestId("autobackup-link").count();
  expect(before).toBeGreaterThan(0);
  await new Promise((r) => setTimeout(r, 1100)); // the name carries the second, so wait for a new one
  await page.getByTestId("autobackup-now").click();
  await expect(page.getByTestId("autobackup-link")).toHaveCount(Math.min(8, before + 1));
  const href = (await page.getByTestId("autobackup-link").first().getAttribute("href"))!;
  const dl = await request.get(href);
  expect(dl.status()).toBe(200);
  expect(dl.headers()["content-disposition"]).toContain("attachment");
  expect((await dl.json()).app).toBe("Darkroom Ledger");
  for (const bad of ["../../etc/passwd", "..%2F..%2Fpackage.json", "notes.json", "darkroom-ledger-auto-2020-01-01-030000.json.bak"])
    expect((await request.get(`/settings/backup/auto/${bad}`)).status(), bad).toBe(404);
});

test("downloads need a login", async () => {
  const anon = await pwRequest.newContext({ baseURL: BASE, storageState: { cookies: [], origins: [] } });
  const name = (await files())[0];
  const r = await anon.get(`/settings/backup/auto/${name}`, { maxRedirects: 0 });
  expect([301, 302, 303, 307, 308]).toContain(r.status());
  expect(r.headers().location).toContain("/login");
  await anon.dispose();
});
