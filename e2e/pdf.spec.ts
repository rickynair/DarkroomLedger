import { test, expect, request as pwRequest } from "@playwright/test";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { uid } from "./helpers";
import { sql } from "./dbx";
import {
  addEvent, chip, createCatalogItem, createClient, fillItem, fmt, hydrated, kl, markSent, openNewDoc, recordPay, saveDoc, totals,
} from "./docs";

test.describe.configure({ mode: "serial" });

const hasPdftotext = spawnSync("pdftotext", ["-v"]).status !== null;
function pdfText(buf: Buffer): string {
  const dir = mkdtempSync(join(tmpdir(), "pdf-"));
  const f = join(dir, "x.pdf");
  writeFileSync(f, buf);
  return execFileSync("pdftotext", ["-enc", "UTF-8", f, "-"]).toString().replace(/\s+/g, " ");
}

let inv: { id: number; number: string };
let quote: { id: number; number: string };
let stageId: number;
const S = { client: "", display: "", pkg: uid("PdfPkg"), terms: `TermsMarker ${Date.now()} & <b>bold</b> "quoted"` };
const inc = ["Inclusion Alpha one", "Inclusion Beta two"];
const T = totals({ lines: [[1, 4000], [3, 50]], discount: 10, tax: 6 });

test("setup: invoice and quote with special characters", async ({ page }) => {
  S.client = uid("O'Neil");
  const c = await createClient(page, { name: S.client, name2: "Ana & <Co> \"Q\"" });
  S.display = c.display;
  await createCatalogItem(page, "package", { name: S.pkg, price: "4000", inclusions: inc });
  for (const type of ["invoice", "quote"] as const) {
    await openNewDoc(page, type, { client: c.label, category: "Wedding Photography" });
    await chip(page, S.pkg).click();
    await page.getByTestId("doc-add-item").click();
    await fillItem(page, 1, "Prints & frames <A4>", 3, 50);
    await addEvent(page, 0, { label: "Big day", date: kl(20), start: "09:00", end: "17:00", venue: "Venue & Co <Hall>" });
    await page.getByTestId("doc-discount-value").fill("10");
    await page.getByTestId("doc-tax-toggle").check();
    await page.getByTestId("doc-tax-rate").fill("6");
    await page.getByTestId("doc-terms").fill(S.terms);
    if (type === "invoice") await page.getByTestId("stage-preset").click();
    const d = await saveDoc(page, type);
    if (type === "invoice") {
      inv = d;
      await markSent(page);
      await page.getByTestId("stage-issue-0").click();
      await page.waitForURL(/stage\/\d+/);
      stageId = Number(page.url().match(/stage\/(\d+)/)![1]);
      await page.goto(`/invoices/${d.id}`);
      await recordPay(page, 100, { method: "DuitNow" });
      await expect(page.getByTestId("payment-ok")).toBeVisible();
    } else quote = d;
  }
});

test("invoice pdf: 200, headers, %PDF", async ({ page }) => {
  const r = await page.request.get(`/api/documents/${inv.id}/pdf`);
  expect(r.status()).toBe(200);
  expect(r.headers()["content-type"]).toContain("application/pdf");
  expect(r.headers()["content-disposition"]).toContain(inv.number);
  expect((await r.body()).subarray(0, 5).toString()).toBe("%PDF-");
  const dl = await page.request.get(`/api/documents/${inv.id}/pdf?download=1`);
  expect(dl.headers()["content-disposition"]).toContain("attachment");
});

test("detail page PDF link points to the PDF", async ({ page }) => {
  await page.goto(`/invoices/${inv.id}`);
  await expect(page.getByTestId("doc-pdf")).toHaveAttribute("href", `/pdf?doc=${inv.id}`);
});

// Regression: on a phone's home-screen app the bare PDF had no Back button and Download did nothing.
test.describe("in-app PDF viewer (phone, home-screen style)", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("View PDF opens inside the app with Back, the page(s) render, and the bottom bar is still there", async ({ page }) => {
    await page.goto(`/invoices/${inv.id}`);
    await page.getByTestId("doc-pdf").click();
    await expect(page).toHaveURL(new RegExp(`/pdf\\?doc=${inv.id}$`));
    await expect(page.getByTestId("pdf-title")).toContainText(inv.number);
    await expect(page.getByTestId("pdf-pages").locator("canvas").first()).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId("pdf-error")).toHaveCount(0);
    await expect(page.getByTestId("nav-bottom")).toBeVisible();
    const back = page.getByTestId("pdf-back");
    expect((await back.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await back.click();
    await expect(page).toHaveURL(new RegExp(`/invoices/${inv.id}$`));
  });

  test("Download uses the share sheet when the phone offers one (files shared, page stays put)", async ({ page }) => {
    await page.goto(`/invoices/${inv.id}`);
    await page.evaluate(() => {
      const w = window as unknown as { __shared: { name: string; type: string; size: number } | null };
      w.__shared = null;
      navigator.canShare = (d?: ShareData) => !!d?.files?.length;
      navigator.share = async (d?: ShareData) => { const f = d!.files![0]; w.__shared = { name: f.name, type: f.type, size: f.size }; };
    });
    await page.getByTestId("doc-pdf-download").click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __shared: unknown }).__shared)).toMatchObject({ name: `${inv.number}.pdf`, type: "application/pdf" });
    await expect(page).toHaveURL(new RegExp(`/invoices/${inv.id}$`));
  });

  test("Download falls back to a real file download without share support", async ({ page }) => {
    await page.goto(`/invoices/${inv.id}`);
    await page.evaluate(() => { (navigator as unknown as { canShare?: unknown }).canShare = undefined; });
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("doc-pdf-download").click()]);
    expect(dl.suggestedFilename()).toBe(`${inv.number}.pdf`);
    await expect(page).toHaveURL(new RegExp(`/invoices/${inv.id}$`));
  });

  test("viewer works from a quote and a stage invoice, and rejects unknown ids", async ({ page }) => {
    await page.goto(`/quotes/${quote.id}`);
    await page.getByTestId("doc-pdf").click();
    await expect(page.getByTestId("pdf-pages").locator("canvas").first()).toBeVisible({ timeout: 30_000 });
    await page.getByTestId("pdf-back").click();
    await expect(page).toHaveURL(new RegExp(`/quotes/${quote.id}$`));
    await page.goto(`/pdf?doc=${inv.id}&stage=${stageId}`);
    await expect(page.getByTestId("pdf-pages").locator("canvas").first()).toBeVisible({ timeout: 30_000 });
    expect((await page.goto(`/pdf?doc=999999`))!.status()).toBe(404);
    expect((await page.goto(`/pdf?doc=${inv.id}&stage=999999`))!.status()).toBe(404);
    expect((await page.goto(`/pdf?doc=${inv.id}&payment=999999`))!.status()).toBe(404);
  });
});

test("?stage= works; bad stage 404", async ({ page }) => {
  const r = await page.request.get(`/api/documents/${inv.id}/pdf?stage=${stageId}`);
  expect(r.status()).toBe(200);
  expect((await r.body()).subarray(0, 4).toString()).toBe("%PDF");
  const bad = await page.request.get(`/api/documents/${inv.id}/pdf?stage=99999999`);
  expect(bad.status()).toBe(404);
});

test("unauthenticated request never gets the PDF (redirect or 401)", async ({ baseURL }) => {
  const anon = await pwRequest.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
  const r = await anon.get(`/api/documents/${inv.id}/pdf`, { maxRedirects: 0 });
  expect([307, 302, 401]).toContain(r.status());
  expect(r.headers()["content-type"] ?? "").not.toContain("application/pdf");
  await anon.dispose();
});

test("unknown id 404; garbage id 404", async ({ page }) => {
  expect((await page.request.get("/api/documents/99999999/pdf")).status()).toBe(404);
  expect((await page.request.get("/api/documents/abc/pdf")).status()).toBe(404);
});

test.describe("pdf content (pdftotext)", () => {
  test.skip(!hasPdftotext, "pdftotext not installed");

  test("invoice pdf text", async ({ page }) => {
    const text = pdfText(await (await page.request.get(`/api/documents/${inv.id}/pdf`)).body());
    expect(text).toContain("Invoice");
    expect(text).not.toContain("Quotation");
    expect(text).toContain(inv.number);
    expect(text).toContain(S.client);
    expect(text).toContain("Generated with Darkroom Ledger");
    expect(text).toContain(S.pkg);
    for (const i of inc) expect(text).toContain(i);
    expect(text).toContain("Prints & frames <A4>");
    expect(text).toContain("Venue & Co <Hall>");
    expect(text).toContain(fmt(T.subtotal));
    expect(text).toContain(fmt(T.total));
    expect(text).toContain(fmt(T.tax));
    expect(text).toContain("Discount (10%)");
    expect(text).toContain("TermsMarker");
    expect(text).toContain(`& <b>bold</b> "quoted"`);
    // payment schedule + payments
    expect(text).toContain("Payment schedule");
    expect(text).toContain("Booking deposit");
    expect(text).toContain(fmt(r2(T.total * 0.3)));
    expect(text).toContain("Balance due");
    expect(text).toContain(fmt(T.total - 100));
  });

  test("special characters in client names render", async ({ page }) => {
    const text = pdfText(await (await page.request.get(`/api/documents/${inv.id}/pdf`)).body());
    expect(text).toContain(`Ana & <Co> "Q"`);
  });

  test("stage pdf shows amount due for the stage", async ({ page }) => {
    const text = pdfText(await (await page.request.get(`/api/documents/${inv.id}/pdf?stage=${stageId}`)).body());
    expect(text).toContain("Amount due (Booking deposit)");
    expect(text).toContain(fmt(r2(T.total * 0.3) - 100 > 0 ? r2(T.total * 0.3) - 100 : r2(T.total * 0.3)));
  });

  test("quote pdf says Quotation, no payment sections", async ({ page }) => {
    const text = pdfText(await (await page.request.get(`/api/documents/${quote.id}/pdf`)).body());
    expect(text).toContain("Quotation");
    expect(text).not.toMatch(/\bInvoice\b/);
    expect(text).toContain(quote.number);
    expect(text).toContain(S.client);
    expect(text).toContain("Generated with Darkroom Ledger");
    expect(text).toContain(fmt(T.total));
    for (const i of inc) expect(text).toContain(i);
    expect(text).toContain("TermsMarker");
    expect(text).not.toContain("Payment schedule");
    expect(text).not.toContain("Balance due");
  });
});

function r2(n: number) { return Math.round((n + Number.EPSILON) * 100) / 100; }
void hydrated; void kl;

test("a full agreement prints every clause, on both the invoice and the quotation", async ({ page }) => {
  test.skip(!hasPdftotext, "pdftotext not installed");
  // The approved Wedding wording, as saved in the app: the .md without its title, status line and markdown marks.
  const terms = readFileSync("docs/terms/wedding-and-reception.md", "utf8").split("\n").slice(4).join("\n").replace(/^## /gm, "").replace(/\*\*/g, "").trim();
  const flat = (s: string) => s.replace(/\s+/g, "");
  for (const id of [inv.id, quote.id]) {
    const [old] = await sql<{ terms_text: string }>("select terms_text from documents where id = $1", [id]);
    try {
      await sql("update documents set terms_text = $2 where id = $1", [id, terms]);
      const text = flat(pdfText(await (await page.request.get(`/api/documents/${id}/pdf`)).body()).replace(/Generated with Darkroom Ledger\s+Page \d+ of \d+/g, ""));
      const lines = terms.split("\n").filter((l) => l.trim());
      expect(lines.length).toBeGreaterThan(60);
      for (const l of lines) expect(text).toContain(flat(l));
    } finally { await sql("update documents set terms_text = $2 where id = $1", [id, old.terms_text]); }
  }
});
