import { test, expect } from "@playwright/test";
import { createClient, kl, quickInvoice, recordPay } from "./docs";
import { makeZip, crc32 } from "../src/lib/zip";

test("zip writer: entries, names and CRC are valid", () => {
  const z = makeZip([{ name: "a.txt", data: new TextEncoder().encode("hello") }, { name: "d/b.csv", data: new TextEncoder().encode("x,y\n1,2\n") }]);
  expect(Array.from(z.slice(0, 4))).toEqual([0x50, 0x4b, 0x03, 0x04]);
  expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  const text = Buffer.from(z).toString("latin1");
  expect(text).toContain("a.txt");
  expect(text).toContain("d/b.csv");
});

test("Money has a year-end pack zip with the CSVs, the invoice PDF and a receipt", async ({ page }) => {
  const c = await createClient(page);
  const inv = await quickInvoice(page, { client: c.label, rate: 321, send: true });
  await recordPay(page, 321, { date: kl(0) });
  await page.goto("/money?tab=earnings");
  const link = page.getByTestId("acct-yearend");
  await expect(link).toBeVisible();
  const href = (await link.getAttribute("href"))!;
  const res = await page.request.get(href);
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toContain("application/zip");
  const body = Buffer.from(await res.body()).toString("latin1");
  for (const n of ["README.txt", "summary.csv", "invoices.csv", "payments.csv", "expenses.csv", `invoices/${inv.number}.pdf`, `receipts/RCT-${inv.number}-1.pdf`]) expect(body).toContain(n);
  expect((await page.request.get("/settings/export/year-end.zip?year=2020")).status()).toBe(200);
});
