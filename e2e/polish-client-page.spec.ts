import { test, expect, type Browser } from "@playwright/test";
import { uid } from "./helpers";
import { sql } from "./dbx";
import { kl } from "./docs";
import { sharePath, sharePdfPath } from "../src/lib/share";
import { readFileSync } from "node:fs";

// The public client page /view/<id>/<token>. Fixtures go straight into the local database.
process.env.AUTH_SECRET ??= readFileSync(".env.local", "utf8").match(/^AUTH_SECRET=(.*)$/m)![1].trim().replace(/^["']|["']$/g, "");

const BASE = `http://localhost:${process.env.E2E_PORT ?? 3100}`;
const SECRET = uid("INTERNAL-NOTE");
const ids = { docs: [] as number[], clients: [] as number[], bookings: [] as number[] };

async function makeDoc(o: { type: "quote" | "invoice"; status?: string; due?: string; delivered?: boolean; gallery?: string }) {
  const [c] = await sql<{ id: number }>("insert into clients (kind, name, phone, email, address) values ('own', $1, '0123456789', 'secret@example.com', 'Secret Street') returning id", [uid("ViewClient")]);
  const [b] = await sql<{ id: number }>("insert into bookings (client_id, title, status, notes, gallery_url) values ($1, $2, $3, $4, $5) returning id",
    [c.id, uid("ViewJob"), o.delivered ? "delivered" : "confirmed", SECRET, o.gallery ?? ""]);
  const [d] = await sql<{ id: number }>(
    `insert into documents (doc_type, number, status, client_id, booking_id, issue_date, due_date, terms_text)
     values ($1, $2, $3, $4, $5, $6, $7, 'Deposit is not refundable.') returning id`,
    [o.type, `T-${Date.now()}${Math.floor(Math.random() * 1000)}`, o.status ?? "sent", c.id, b.id, kl(-20), o.due ?? kl(14)]);
  await sql("insert into document_items (document_id, description, qty, rate) values ($1, 'Full day coverage', 1, 1500)", [d.id]);
  ids.clients.push(c.id); ids.bookings.push(b.id); ids.docs.push(d.id);
  return d.id;
}

/** A visitor with no login, each from its own address so the rate limit does not carry over. */
async function visitor(browser: Browser, ip = `198.51.100.${Math.floor(Math.random() * 250) + 1}`) {
  const ctx = await browser.newContext({ baseURL: BASE, storageState: { cookies: [], origins: [] }, extraHTTPHeaders: { "x-forwarded-for": ip }, viewport: { width: 375, height: 812 } });
  return { ctx, page: await ctx.newPage() };
}
const status = async (id: number) => (await sql<{ status: string }>("select status from documents where id = $1", [id]))[0].status;

test.beforeEach(async () => { await sql("delete from login_attempts where key like 'accept:%'"); });
test.afterAll(async () => {
  await sql("delete from documents where id = any($1)", [ids.docs]);
  await sql("delete from bookings where id = any($1)", [ids.bookings]);
  await sql("delete from clients where id = any($1)", [ids.clients]);
  await sql("delete from login_attempts where key like 'accept:%'");
});

test("a sent invoice shows the summary, payment details and PDF, and nothing private", async ({ browser }) => {
  const id = await makeDoc({ type: "invoice" });
  await sql("update business_profile set bank_name = coalesce(nullif(bank_name,''),'Maybank'), bank_account_no = coalesce(nullif(bank_account_no,''),'5123456789') where id = 1");
  const { ctx, page } = await visitor(browser);
  const res = await page.goto(sharePath(id));
  expect(res!.status()).toBe(200);
  await expect(page.getByTestId("view-amount")).toHaveText("RM 1,500.00");
  await expect(page.getByTestId("view-item")).toContainText("Full day coverage");
  await expect(page.getByTestId("view-reference")).toBeVisible();
  await expect(page.getByTestId("view-copy-reference")).toBeVisible();
  await expect(page.getByTestId("view-accept")).toHaveCount(0);
  await expect(page.locator("meta[name=robots]")).toHaveAttribute("content", /noindex/);
  const html = await (await ctx.request.get(sharePath(id))).text();
  for (const s of [SECRET, "Secret Street", "secret@example.com", "password_hash"]) expect(html).not.toContain(s);
  expect((await ctx.request.get(sharePdfPath(id))).headers()["content-type"]).toContain("application/pdf");
  await expect(page.getByTestId("view-pdf")).toHaveAttribute("href", sharePdfPath(id));
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 1280, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await ctx.close();
});

test("bad token, someone else's token, draft and void are all 404", async ({ browser }) => {
  const sent = await makeDoc({ type: "quote" });
  const draft = await makeDoc({ type: "quote", status: "draft" });
  const voided = await makeDoc({ type: "invoice", status: "void" });
  const { ctx } = await visitor(browser);
  const other = sharePath(draft).split("/").pop();
  for (const path of [`/view/${sent}/nope`, `/view/${sent}/${other}`, `/view/abc/${other}`, `/view/99999999999/${other}`, sharePath(draft), sharePath(voided)])
    expect((await ctx.request.get(path)).status(), path).toBe(404);
  await ctx.close();
});

test("an expired quote cannot be accepted", async ({ browser }) => {
  const id = await makeDoc({ type: "quote", due: kl(-1) });
  const { ctx, page } = await visitor(browser);
  await page.goto(sharePath(id));
  await expect(page.getByTestId("view-expired")).toBeVisible();
  await expect(page.getByTestId("view-accept")).toHaveCount(0);
  await ctx.close();
});

test("accept needs a confirmation; a second tab accepting again is harmless", async ({ browser }) => {
  const id = await makeDoc({ type: "quote" });
  const a = await visitor(browser), b = await visitor(browser);
  for (const v of [a, b]) await v.page.goto(sharePath(id), { waitUntil: "networkidle" });
  await a.page.getByTestId("view-accept").click();
  expect(await status(id)).toBe("sent");
  await a.page.getByTestId("view-accept-yes").click();
  await expect(a.page.getByTestId("view-accepted")).toBeVisible();
  expect(await status(id)).toBe("accepted");
  await b.page.getByTestId("view-accept").click();
  await b.page.getByTestId("view-accept-yes").click();
  await expect(b.page.getByTestId("view-accepted")).toBeVisible();
  await expect(b.page.getByTestId("view-accept-error")).toHaveCount(0);
  await a.ctx.close(); await b.ctx.close();
});

test("the accept action re-reads the quote: withdrawn since the page loaded", async ({ browser }) => {
  const id = await makeDoc({ type: "quote" });
  const { ctx, page } = await visitor(browser);
  await page.goto(sharePath(id), { waitUntil: "networkidle" });
  await sql("update documents set status = 'void' where id = $1", [id]);
  await page.getByTestId("view-accept").click();
  await page.getByTestId("view-accept-yes").click();
  // the refreshed page is now a 404 or the action reports it; either way nothing is accepted
  await expect.poll(async () => (await page.getByTestId("view-accept-error").count()) + (await page.getByTestId("client-view").count() ? 0 : 1)).toBeGreaterThan(0);
  expect(await status(id)).toBe("void");
  await ctx.close();
});

test("accepting is rate limited", async ({ browser }) => {
  const id = await makeDoc({ type: "quote" });
  const ip = "203.0.113.77";
  await sql("insert into login_attempts (key, count, window_start, locked_until) values ($1, 5, now(), now() + interval '15 minutes')", [`accept:${id}:${ip}`]);
  const { ctx, page } = await visitor(browser, ip);
  await page.goto(sharePath(id), { waitUntil: "networkidle" });
  await page.getByTestId("view-accept").click();
  await page.getByTestId("view-accept-yes").click();
  await expect(page.getByTestId("view-accept-error")).toContainText("Too many tries");
  expect(await status(id)).toBe("sent");
  await ctx.close();
});

test("gallery link only for a delivered job with a web address", async ({ browser }) => {
  const url = "https://gallery.example.com/abc";
  const notYet = await makeDoc({ type: "invoice", gallery: url });
  const bad = await makeDoc({ type: "invoice", delivered: true, gallery: "javascript:alert(1)" });
  const ok = await makeDoc({ type: "invoice", delivered: true, gallery: url });
  const { ctx, page } = await visitor(browser);
  for (const id of [notYet, bad]) {
    await page.goto(sharePath(id));
    await expect(page.getByTestId("client-view")).toBeVisible();
    await expect(page.getByTestId("view-gallery")).toHaveCount(0);
  }
  expect(await (await ctx.request.get(sharePath(notYet))).text()).not.toContain(url);
  await page.goto(sharePath(ok));
  await expect(page.getByTestId("view-gallery")).toHaveAttribute("href", url);
  await ctx.close();
});

test("a quote edited after the client opened it is not accepted until they have seen the new price", async ({ browser }) => {
  const id = await makeDoc({ type: "quote" });
  const { ctx, page } = await visitor(browser);
  await page.goto(sharePath(id), { waitUntil: "networkidle" });
  const before = await page.getByTestId("view-amount").textContent();
  await sql("update document_items set rate = rate + 500 where document_id = $1", [id]);
  await page.getByTestId("view-accept").click();
  await page.getByTestId("view-accept-yes").click();
  await expect(page.getByTestId("view-accept-error")).toContainText("updated since you opened it");
  expect(await status(id)).toBe("sent");
  await expect(page.getByTestId("view-amount")).not.toHaveText(before!);
  await page.getByTestId("view-accept").click();
  await page.getByTestId("view-accept-yes").click();
  await expect(page.getByTestId("view-accepted")).toBeVisible();
  expect(await status(id)).toBe("accepted");
  await ctx.close();
});
