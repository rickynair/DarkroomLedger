import { test, expect } from "@playwright/test";
import { uid } from "./helpers";
import { hydrated, createClient, fmt, kl, quickInvoice, recordPay } from "./docs";

test.describe.configure({ mode: "serial" });

test("payments: partial, overpay, zero, auto-allocation, delete recalculates, reaches Paid", async ({ page }) => {
  const client = await createClient(page, { name: uid("Payer"), name2: "Two" });
  const inv = await quickInvoice(page, { client: client.label, rate: 1000, preset: true, send: true });
  const status = page.getByTestId("doc-status");
  await expect(status).toHaveText("Sent");
  await expect(page.getByTestId("doc-balance")).toHaveText(fmt(1000));
  await expect(page.getByTestId("stage-outstanding-0")).toHaveText(`${fmt(300)} outstanding`);

  // partial payment on deposit
  const stageOpts = page.getByTestId("payment-stage").locator("option");
  await expect(stageOpts).toHaveCount(4); // auto + 3 stages
  const dep = (await stageOpts.nth(1).getAttribute("value"))!;
  await recordPay(page, 100, { stage: dep, method: "Cash" });
  await expect(page.getByTestId("payment-ok")).toBeVisible();
  await expect(status).toHaveText("Partially Paid");
  await expect(page.getByTestId("doc-paid")).toHaveText(fmt(100));
  await expect(page.getByTestId("doc-balance")).toHaveText(fmt(900));
  await expect(page.getByTestId("stage-outstanding-0")).toHaveText(`${fmt(200)} outstanding`);

  // overpay: exceeds balance (native max bypassed)
  await page.locator("[data-testid=payment-form]").evaluate((f: HTMLFormElement) => (f.noValidate = true));
  await recordPay(page, 5000);
  await expect(page.getByTestId("payment-error")).toContainText(/exceeds the outstanding balance/i);
  // overpay vs stage
  await recordPay(page, 250, { stage: dep });
  await expect(page.getByTestId("payment-error")).toContainText(/exceeds what is still due/i);
  // zero and negative
  await recordPay(page, 0);
  await expect(page.getByTestId("payment-error")).toContainText(/greater than 0/i);
  await recordPay(page, -5);
  await expect(page.getByTestId("payment-error")).toContainText(/greater than 0/i);
  await expect(page.getByTestId("doc-paid")).toHaveText(fmt(100));

  // finish the deposit
  await recordPay(page, 200, { stage: dep });
  await expect(page.getByTestId("stage-outstanding-0")).toHaveText("Settled");
  // auto payment goes to the earliest unpaid stage (2nd payment)
  await recordPay(page, 150, { stage: "" });
  await expect(page.getByTestId("doc-paid")).toHaveText(fmt(450));
  await expect(page.getByTestId("stage-outstanding-1")).toHaveText(`${fmt(250)} outstanding`);
  await expect(page.getByTestId("stage-outstanding-2")).toHaveText(`${fmt(300)} outstanding`);
  // an auto payment bigger than the 2nd stage spills into the balance stage
  await recordPay(page, 300);
  await expect(page.getByTestId("stage-outstanding-1")).toHaveText("Settled");
  await expect(page.getByTestId("stage-outstanding-2")).toHaveText(`${fmt(250)} outstanding`);

  // delete the 300 payment -> recalculates
  const rows = page.locator('[data-testid^="payment-row-"]');
  await expect(rows).toHaveCount(4);
  const row = rows.filter({ hasText: fmt(300) }).last();
  await row.getByRole("button", { name: "Remove" }).click();
  await row.getByTestId("payment-remove-confirm").click();
  await expect(rows).toHaveCount(3);
  await expect(page.getByTestId("doc-paid")).toHaveText(fmt(450));
  await expect(page.getByTestId("stage-outstanding-1")).toHaveText(`${fmt(250)} outstanding`);
  await expect(page.getByTestId("stage-outstanding-2")).toHaveText(`${fmt(300)} outstanding`);
  await expect(status).toHaveText("Partially Paid");

  // pay the rest -> Paid
  await recordPay(page, 550);
  await expect(page.getByTestId("fully-paid")).toBeVisible();
  await expect(status).toHaveText("Paid");
  await expect(page.getByTestId("doc-balance")).toHaveText(fmt(0));
  await expect(page.getByTestId("payment-form")).toHaveCount(0);
  await expect(page.getByTestId("stage-outstanding-2")).toHaveText("Settled");
  // paid invoice cannot be deleted
  await expect(page.getByTestId("doc-delete")).toHaveCount(0);
  void inv;
});

test("payment on a draft invoice is not possible", async ({ page }) => {
  const client = await createClient(page, { name: uid("DraftPay"), name2: "" });
  await quickInvoice(page, { client: client.label });
  await expect(page.getByTestId("payment-form")).toHaveCount(0);
});

test("Overdue status when a stage due date is in the past; clears when that stage is paid", async ({ page }) => {
  const client = await createClient(page, { name: uid("Late"), name2: "" });
  const inv = await quickInvoice(page, {
    client: client.label, rate: 1000, preset: true, stageDue: { 0: kl(-5) }, send: true,
  });
  await expect(page.getByTestId("doc-status")).toHaveText("Overdue");
  await page.goto("/invoices?status=Overdue");
  await expect(page.getByTestId(`doc-card-${inv.id}`)).toBeVisible();
  await page.goto(`/invoices/${inv.id}`);
  await recordPay(page, 300, { stage: "" });
  await expect(page.getByTestId("doc-paid")).toHaveText(fmt(300));
  await expect(page.getByTestId("doc-status")).toHaveText("Partially Paid");
});

test("Overdue also applies to unpaid single-due-date invoice (no stages)", async ({ page }) => {
  const client = await createClient(page, { name: uid("LateNoStage"), name2: "" });
  await page.goto("/invoices/new");
  const { openNewDoc, fillItem, saveDoc, markSent } = await import("./docs");
  await openNewDoc(page, "invoice", { client: client.label });
  await fillItem(page, 0, "Late job", 1, 400);
  await page.getByTestId("doc-issue-date").fill(kl(-30));
  await page.getByTestId("doc-due-date").fill(kl(-10));
  await saveDoc(page);
  await markSent(page);
  await expect(page.getByTestId("doc-status")).toHaveText("Overdue");
});

test("due-date boundary uses Malaysia time (due yesterday in KL is Overdue)", async ({ page }) => {
  const utcToday = new Date().toISOString().slice(0, 10);
  test.skip(utcToday === kl(0), "only differs between 00:00 and 08:00 Malaysia time");
  const client = await createClient(page, { name: uid("TZ"), name2: "" });
  await quickInvoice(page, { client: client.label, rate: 100, send: true });
  await page.getByTestId("doc-edit").click();
  await hydrated(page);
  await page.getByTestId("doc-issue-date").fill(kl(-10));
  await page.getByTestId("doc-due-date").fill(kl(-1));
  await page.getByTestId("doc-save").click();
  await expect(page.getByTestId("doc-status")).toHaveText("Overdue");
});

test("sent invoice due 3 days ago (issued 10 days ago) is Overdue regardless of timezone", async ({ page }) => {
  const client = await createClient(page, { name: uid("Overdue3"), name2: "" });
  await quickInvoice(page, { client: client.label, rate: 100, send: true });
  await page.getByTestId("doc-edit").click();
  await hydrated(page);
  await page.getByTestId("doc-issue-date").fill(kl(-10));
  await page.getByTestId("doc-due-date").fill(kl(-3));
  await page.getByTestId("doc-save").click();
  await expect(page.getByTestId("doc-status")).toHaveText("Overdue");
});
