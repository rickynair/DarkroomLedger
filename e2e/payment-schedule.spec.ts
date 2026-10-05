import { test, expect } from "@playwright/test";
import { uid } from "./helpers";
import { createClient, fillItem, fmt, hydrated, markSent, openNewDoc, saveDoc } from "./docs";

test.describe.configure({ mode: "serial" });

test("preset 30/40/30, mismatch warning, send rejected on mismatch, fix + send, issue deposit stage invoice + PDF", async ({ page }) => {
  const client = await createClient(page, { name: uid("Sched"), name2: "Partner" });
  await openNewDoc(page, "invoice", { client: client.label });
  await fillItem(page, 0, "Wedding coverage", 1, 1000);

  // no stages by default
  await expect(page.getByTestId("stage-summary")).toHaveCount(0);
  await page.getByTestId("stage-preset").click();
  await expect(page.getByTestId("stage-rm-0")).toHaveText(fmt(300));
  await expect(page.getByTestId("stage-rm-1")).toHaveText(fmt(400));
  await expect(page.getByTestId("stage-rm-2")).toHaveText(fmt(300));
  await expect(page.getByTestId("stage-summary")).toContainText(`Stages total ${fmt(1000)} of ${fmt(1000)}`);
  await expect(page.getByTestId("stage-summary")).not.toHaveAttribute("role", "alert");

  // edit -> mismatch
  await page.getByTestId("stage-amount-1").fill("35");
  await expect(page.getByTestId("stage-rm-1")).toHaveText(fmt(350));
  await expect(page.getByTestId("stage-summary")).toContainText(`Off by ${fmt(50)}`);
  await expect(page.getByTestId("stage-summary")).toHaveAttribute("role", "alert");
  // totals change also flips the stage amounts (percent stages follow the total)
  await page.getByTestId("doc-item-rate-0").fill("2000");
  await expect(page.getByTestId("stage-rm-0")).toHaveText(fmt(600));
  await page.getByTestId("doc-item-rate-0").fill("1000");

  // drafts may be saved with mismatching stages
  const inv = await saveDoc(page);
  await expect(page.getByTestId("doc-status")).toHaveText("Draft");
  // no issue buttons / payment form while draft
  await expect(page.getByTestId("stage-issue-0")).toHaveCount(0);
  await expect(page.getByTestId("payment-form")).toHaveCount(0);

  // send rejected
  await page.getByTestId("doc-mark-sent").click();
  await expect(page.getByTestId("doc-mark-sent-error")).toContainText(/add up to/i);
  await page.reload();
  await expect(page.getByTestId("doc-status")).toHaveText("Draft");

  // fix and send
  await page.getByTestId("doc-edit").click();
  await hydrated(page);
  await page.getByTestId("stage-amount-1").fill("40");
  await expect(page.getByTestId("stage-summary")).not.toHaveAttribute("role", "alert");
  await page.getByTestId("doc-save").click();
  await page.waitForURL(new RegExp(`/invoices/${inv.id}$`));
  await markSent(page);
  await expect(page.getByTestId("doc-status")).toHaveText("Sent");

  // an edit of a sent invoice with mismatching stages is rejected
  await page.getByTestId("doc-edit").click();
  await hydrated(page);
  await page.getByTestId("stage-amount-2").fill("20");
  await page.getByTestId("doc-save").click();
  await expect(page.getByTestId("doc-error")).toContainText(/add up to/i);
  await page.goBack();

  // issue stage invoice for the deposit
  await expect(page.getByTestId("stage-view-0")).toHaveCount(0);
  await page.getByTestId("stage-issue-0").click();
  await expect(page).toHaveURL(new RegExp(`/invoices/${inv.id}/stage/\\d+$`));
  await expect(page.getByTestId("stage-invoice-amount")).toHaveText(fmt(300));
  await expect(page.getByTestId("stage-invoice")).toContainText(client.display);
  await expect(page.getByTestId("stage-pdf")).toHaveAttribute("href", new RegExp(`/pdf\\?doc=${inv.id}&stage=\\d+$`));
  const href = await page.getByTestId("stage-pdf-download").getAttribute("data-src");
  expect(href).toMatch(new RegExp(`/api/documents/${inv.id}/pdf\\?stage=\\d+`));
  const res = await page.request.get(href!);
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toContain("application/pdf");
  expect((await res.body()).subarray(0, 4).toString()).toBe("%PDF");
  // back on the invoice the stage is marked as issued
  await page.getByRole("link", { name: "Back to invoice" }).click();
  await expect(page.getByTestId("stage-row-0")).toContainText("Issued");
  await expect(page.getByTestId("stage-view-0")).toBeVisible();
  await expect(page.getByTestId("stage-issue-1")).toBeVisible();
});

test("custom RM stages: amounts in RM must also match; zero-amount stage rejected", async ({ page }) => {
  const client = await createClient(page, { name: uid("RMStage"), name2: "" });
  await openNewDoc(page, "invoice", { client: client.label });
  await fillItem(page, 0, "Shoot", 1, 500);
  await page.getByTestId("stage-add").click();
  await expect(page.getByTestId("stage-label-0")).toHaveValue("Booking deposit");
  await page.getByTestId("stage-type-0").selectOption("amount");
  await page.getByTestId("stage-amount-0").fill("200");
  await page.getByTestId("stage-add").click();
  await page.getByTestId("stage-label-1").fill("Balance");
  await page.getByTestId("stage-type-1").selectOption("amount");
  await page.getByTestId("stage-amount-1").fill("250");
  await expect(page.getByTestId("stage-summary")).toContainText(`Off by ${fmt(50)}`);
  await page.getByTestId("stage-amount-1").fill("300");
  await expect(page.getByTestId("stage-summary")).not.toHaveAttribute("role", "alert");
  // zero amount stage
  await page.getByTestId("stage-add").click();
  await page.getByTestId("stage-label-2").fill("Zero");
  await page.getByTestId("stage-amount-2").fill("0");
  await page.getByTestId("doc-save").click();
  await expect(page.getByTestId("doc-error")).toContainText(/greater than 0/i);
  await page.getByTestId("stage-remove-2").click();
  const inv = await saveDoc(page);
  await markSent(page);
  await expect(page.getByTestId("stage-row-0")).toContainText(fmt(200));
  await expect(page.getByTestId("stage-row-1")).toContainText(fmt(300));
  expect(inv.id).toBeGreaterThan(0);
});
