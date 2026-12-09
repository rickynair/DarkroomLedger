import { test, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { uid } from "./helpers";
import { sql } from "./dbx";
import { createClient, quickInvoice, recordPay, fillItem, markSent, openNewDoc, saveDoc } from "./docs";

// DuitNow QR + payment reference + PAID / PARTIALLY PAID stamp on invoice PDFs, and the settings upload round trip.
test.describe.configure({ mode: "serial" });

function pdfText(buf: Buffer): string {
  const dir = mkdtempSync(join(tmpdir(), "pdf-"));
  const f = join(dir, "x.pdf");
  writeFileSync(f, buf);
  return execFileSync("pdftotext", ["-enc", "UTF-8", f, "-"]).toString().replace(/\s+/g, " ");
}
const pdf = async (page: import("@playwright/test").Page, url: string) => {
  const r = await page.request.get(url);
  expect(r.status()).toBe(200);
  expect(r.headers()["content-type"]).toContain("application/pdf");
  return r.body();
};

let qrPng: Buffer;
let backup: Record<string, unknown> | undefined;
let inv: { id: number; number: string };
let stagedInv: { id: number; number: string };
let quote: { id: number; number: string };

test.beforeAll(async () => {
  // a chunky chessboard standing in for a QR code
  const cells = Array.from({ length: 21 * 21 }, (_, i) => ((Math.floor(i / 21) + (i % 21)) % 2 ? 255 : 0));
  const raw = Buffer.alloc(21 * 21 * 3);
  cells.forEach((v, i) => raw.fill(v, i * 3, i * 3 + 3));
  qrPng = await sharp(raw, { raw: { width: 21, height: 21, channels: 3 } }).resize(210, 210, { kernel: "nearest" }).png().toBuffer();
  const [b] = await sql("select duitnow_id, duitnow_qr_data, payment_reference_prefix, bank_name, bank_account_no from business_profile where id = 1");
  backup = b;
});
test.afterAll(async () => {
  if (!backup) return;
  await sql(
    "update business_profile set duitnow_id=$1, duitnow_qr_data=$2, payment_reference_prefix=$3, bank_name=$4, bank_account_no=$5 where id = 1",
    [backup.duitnow_id, backup.duitnow_qr_data, backup.payment_reference_prefix, backup.bank_name, backup.bank_account_no],
  );
});

test("setup: no QR yet, an invoice, a staged invoice and a quote", async ({ page }) => {
  await sql("update business_profile set duitnow_qr_data = null, duitnow_id = '', payment_reference_prefix = '', bank_name = 'Maybank', bank_account_no = '5566778899' where id = 1");
  const c = await createClient(page, { name: uid("Qr"), name2: "" });
  inv = await quickInvoice(page, { client: c.label, rate: 1000, send: true });
  stagedInv = await quickInvoice(page, { client: c.label, rate: 2000, preset: true, send: true });
  await openNewDoc(page, "quote", { client: c.label });
  await fillItem(page, 0, "Shoot", 1, 500);
  quote = await saveDoc(page, "quote");
  await markSent(page);
});

test("PDFs render without a QR: reference shown, no QR block", async ({ page }) => {
  const text = pdfText(await pdf(page, `/api/documents/${inv.id}/pdf`));
  expect(text).toContain("Account no: 5566778899");
  expect(text).toContain(`Payment reference: ${inv.number}`);
  expect(text).not.toContain("Scan to pay with DuitNow");
  expect(text).toContain("Amount paid");
  expect(text).toContain("Balance due");
  expect(text).not.toContain("PARTIALLY PAID");
  expect(text).not.toMatch(/\bPAID\b/);
});

test("settings: upload the QR, set DuitNow ID and reference prefix, round trip, then remove", async ({ page }) => {
  await page.goto("/settings?advanced=1");
  await expect(page.getByTestId("settings-qr-preview")).toHaveCount(0);
  await page.getByTestId("settings-duitnow-id").fill("0198765432");
  await page.getByTestId("settings-payment-reference-prefix").fill("DL-");
  await page.getByTestId("settings-duitnow-qr").setInputFiles({ name: "qr.png", mimeType: "image/png", buffer: qrPng });
  await expect(page.getByTestId("settings-qr-preview")).toBeVisible();
  await page.getByTestId("settings-save").click();
  await expect(page.getByTestId("settings-saved")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("settings-qr-preview")).toBeVisible();
  await expect(page.getByTestId("settings-duitnow-id")).toHaveValue("0198765432");
  await expect(page.getByTestId("settings-payment-reference-prefix")).toHaveValue("DL-");

  // stored as a plain PNG data URL and served by the preview route
  const [row] = await sql<{ d: string }>("select duitnow_qr_data d from business_profile where id = 1");
  expect(row.d.startsWith("data:image/png;base64,")).toBe(true);
  const img = await page.request.get("/duitnow-qr");
  expect(img.status()).toBe(200);
  expect(img.headers()["content-type"]).toBe("image/png");
  expect((await sharp(await img.body()).metadata()).width).toBe(210);

  // logo is untouched by the QR upload
  await expect(page.getByTestId("settings-save")).toBeVisible();

  // remove + save
  await page.getByTestId("settings-qr-remove").click();
  await page.getByTestId("settings-save").click();
  await expect(page.getByTestId("settings-saved")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("settings-qr-preview")).toHaveCount(0);
  expect((await page.request.get("/duitnow-qr")).status()).toBe(404);
  await expect(page.getByTestId("settings-duitnow-id")).toHaveValue("0198765432");
});

test("settings: QR validation (size, type, fake image)", async ({ page }) => {
  await page.goto("/settings?advanced=1");
  await page.getByTestId("settings-duitnow-qr").setInputFiles({ name: "big.png", mimeType: "image/png", buffer: Buffer.concat([qrPng, Buffer.alloc(600 * 1024)]) });
  await expect(page.getByTestId("settings-qr-error")).toContainText("500KB");
  await page.getByTestId("settings-duitnow-qr").setInputFiles({ name: "x.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
  await expect(page.getByTestId("settings-qr-error")).toContainText(/PNG, JPEG or WebP/);
  await page.getByTestId("settings-duitnow-qr").setInputFiles({ name: "fake.png", mimeType: "image/png", buffer: Buffer.from("not really a png at all") });
  await page.getByTestId("settings-save").click();
  await expect(page.getByTestId("settings-qr-error")).toContainText(/valid PNG, JPEG or WebP/);
  const [row] = await sql<{ d: string | null }>("select duitnow_qr_data d from business_profile where id = 1");
  expect(row.d).toBeNull();
});

test("with a QR: invoice PDF shows QR block, DuitNow ID and prefixed reference; quotes do not", async ({ page }) => {
  await sql("update business_profile set duitnow_qr_data = $1, duitnow_id = '0198765432', payment_reference_prefix = 'DL-' where id = 1", [
    `data:image/png;base64,${qrPng.toString("base64")}`,
  ]);
  const plain = await pdf(page, `/api/documents/${inv.id}/pdf`);
  const text = pdfText(plain);
  expect(text).toContain("Scan to pay with DuitNow");
  expect(text).toContain("0198765432");
  expect(text).toContain(`Payment reference: DL-${inv.number}`);
  expect(text).toContain("RM 1,000.00");
  expect(plain.subarray(0, 5).toString()).toBe("%PDF-");
  // the QR image is embedded
  expect(plain.toString("latin1")).toContain("/Subtype /Image");

  // stage invoice: QR block carries the stage amount (30% of 2000)
  const st = await page.request.get(`/invoices/${stagedInv.id}`);
  expect(st.status()).toBe(200);
  const [stage] = await sql<{ id: number }>("select id from payment_stages where document_id = $1 order by position, id limit 1", [stagedInv.id]);
  const stText = pdfText(await pdf(page, `/api/documents/${stagedInv.id}/pdf?stage=${stage.id}`));
  expect(stText).toContain("Scan to pay with DuitNow");
  expect(stText).toContain("RM 600.00");
  expect(stText).toContain(`DL-${stagedInv.number}`);

  // quote: no payment QR, no reference
  const qText = pdfText(await pdf(page, `/api/documents/${quote.id}/pdf`));
  expect(qText).toContain("QUOTATION");
  expect(qText).not.toContain("Scan to pay");
  expect(qText).not.toContain("Payment reference");
  expect(qText).not.toContain("PAID");

});

test("stamp and totals: unpaid has none, partial says PARTIALLY PAID, settled says PAID and drops the QR", async ({ page }) => {
  await page.goto(`/invoices/${inv.id}`);
  let text = pdfText(await pdf(page, `/api/documents/${inv.id}/pdf`));
  expect(text).not.toContain("PARTIALLY PAID");

  await recordPay(page, 250);
  await expect(page.getByTestId("doc-paid")).toHaveText("RM 250.00");
  text = pdfText(await pdf(page, `/api/documents/${inv.id}/pdf`));
  expect(text).toContain("PARTIALLY PAID");
  expect(text).toContain("Amount paid");
  expect(text).toContain("RM 750.00"); // balance due
  expect(text).toContain("Scan to pay with DuitNow");
  expect(text).toContain("Payment reference");

  await recordPay(page, 750);
  await expect(page.getByTestId("fully-paid")).toBeVisible();
  text = pdfText(await pdf(page, `/api/documents/${inv.id}/pdf`));
  expect(text).toMatch(/\bPAID\b/);
  expect(text).not.toContain("PARTIALLY PAID");
  expect(text).not.toContain("Scan to pay with DuitNow");
  expect(text).not.toContain("Payment reference");
  expect(text).toContain("Balance due");
  expect(text).toContain("RM 0.00");

  // receipts still render
  const [p] = await sql<{ id: number }>("select id from payments where document_id = $1 order by id limit 1", [inv.id]);
  const rr = await page.request.get(`/api/documents/${inv.id}/receipt?payment=${p.id}`);
  expect(rr.status()).toBe(200);
  expect(rr.headers()["content-type"]).toContain("application/pdf");

  // stage invoice: a settled stage reads PAID
  const [stage] = await sql<{ id: number }>("select id from payment_stages where document_id = $1 order by position, id limit 1", [stagedInv.id]);
  await page.goto(`/invoices/${stagedInv.id}`);
  await recordPay(page, 600, { stage: String(stage.id) });
  await expect(page.getByTestId("doc-paid")).toHaveText("RM 600.00");
  const s = pdfText(await pdf(page, `/api/documents/${stagedInv.id}/pdf?stage=${stage.id}`));
  expect(s).toMatch(/\bPAID\b/);
  expect(s).not.toContain("Scan to pay with DuitNow");
});

test("a corrupt QR value does not break the PDF", async ({ page }) => {
  const [open] = await sql<{ id: number }>("select id from documents where id = $1", [stagedInv.id]);
  await sql("update business_profile set duitnow_qr_data = 'data:image/png;base64,AAAA' where id = 1");
  const text = pdfText(await pdf(page, `/api/documents/${open.id}/pdf`));
  expect(text).not.toContain("Scan to pay with DuitNow");
  expect(text).toContain("Payment reference");
});
