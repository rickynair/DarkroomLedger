import { test, expect, type Page } from "@playwright/test";
import { uid } from "./helpers";
import { hydrated, createCatalogItem, createClient, deleteCatalogItem, fmt, parseRm, quickInvoice, recordPay } from "./docs";
import { sql } from "./dbx";

// Document lifecycle: void, revised invoice, add-on invoice, credit, payment soft-delete and the audit log.
test.describe.configure({ mode: "serial" });

const TAG = "DLC";
const ADDON = "ZZ Overtime hour";

async function cleanup() {
  const nums = (await sql<{ number: string }>("select number from documents where client_id in (select id from clients where name like $1)", [`${TAG}%`])).map((r) => r.number);
  if (nums.length) await sql("delete from audit_log where doc_number = any($1::text[])", [nums]);
  await sql("delete from documents where client_id in (select id from clients where name like $1)", [`${TAG}%`]);
  await sql("delete from clients where name like $1", [`${TAG}%`]);
}
test.beforeAll(cleanup);
test.afterAll(cleanup);

const client = (page: Page) => createClient(page, { name: uid(TAG), name2: "" });
const collect = async (page: Page) => {
  await page.goto("/earnings");
  return parseRm(await page.getByTestId("earnings-collect-total").innerText());
};
const received = async (page: Page, ym: string) => {
  await page.goto(`/earnings?view=month&m=${ym}`);
  return parseRm(await page.getByTestId("earnings-received").innerText());
};
const audit = (number: string, action?: string) =>
  sql<{ summary: string; before: Record<string, unknown> | null; after: Record<string, unknown> | null; actor_email: string | null }>(
    "select summary, before, after, actor_email from audit_log where doc_number = $1 and ($2::text is null or action = $2) order by id", [number, action ?? null]);

test("void: reason required, excluded from outstanding, not editable/payable, PDF watermark route works", async ({ page, request }) => {
  const c = await client(page);
  const base = await collect(page);
  const inv = await quickInvoice(page, { client: c.label, rate: 1000, send: true });
  expect(await collect(page)).toBeCloseTo(base + 1000, 2);

  await page.goto(`/invoices/${inv.id}`);
  await page.getByTestId("void-open").click();
  await page.getByTestId("void-reason").fill("   ");
  await page.getByTestId("void-confirm").click();
  await expect(page.getByTestId("void-error")).toContainText(/reason/i);
  await page.getByTestId("void-reason").fill("Client cancelled the job");
  await page.getByTestId("void-confirm").click();
  await expect(page.getByTestId("doc-status")).toHaveText("Void");
  await expect(page.getByTestId("void-reason-text")).toHaveText("Client cancelled the job");
  await expect(page.getByTestId("doc-edit")).toHaveCount(0);
  await expect(page.getByTestId("payment-form")).toHaveCount(0);
  await expect(page.getByTestId("doc-delete")).toHaveCount(0);

  expect(await collect(page)).toBeCloseTo(base, 2);
  await page.goto(`/invoices/${inv.id}/edit`);
  await expect(page.getByTestId("edit-void-blocked")).toBeVisible();
  await page.goto("/invoices?status=Void");
  await expect(page.getByTestId(`doc-card-${inv.id}`)).toBeVisible();

  const res = await request.get(`/api/documents/${inv.id}/pdf`);
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toContain("application/pdf");

  const log = await audit(inv.number, "document.voided");
  expect(log).toHaveLength(1);
  expect(log[0].summary).toContain("Client cancelled the job");
  expect(log[0].actor_email).toBeTruthy();
});

test("payment soft delete + restore, void blocked while payments exist, audit entries", async ({ page }) => {
  const c = await client(page);
  const inv = await quickInvoice(page, { client: c.label, rate: 500, send: true });
  const before = await received(page, "2014-03");
  await page.goto(`/invoices/${inv.id}`);
  await recordPay(page, 100, { date: "2014-03-05", method: "Cash" });
  await expect(page.getByTestId("doc-paid")).toHaveText(fmt(100));
  expect(await received(page, "2014-03")).toBeCloseTo(before + 100, 2);

  // void is blocked while a payment exists
  await page.goto(`/invoices/${inv.id}`);
  await page.getByTestId("void-open").click();
  await page.getByTestId("void-reason").fill("Mistake");
  await page.getByTestId("void-confirm").click();
  await expect(page.getByTestId("void-error")).toContainText(/Remove or refund the payments/);

  // remove (with reason): money disappears from everywhere but the row is kept
  const row = page.locator('[data-testid^="payment-row-"]').first();
  await row.getByRole("button", { name: "Remove" }).click();
  await row.getByTestId("payment-remove-reason").fill("entered twice");
  await row.getByTestId("payment-remove-confirm").click();
  await expect(page.locator('[data-testid^="payment-row-"]')).toHaveCount(0);
  await expect(page.getByTestId("doc-paid")).toHaveText(fmt(0));
  await expect(page.getByTestId("doc-balance")).toHaveText(fmt(500));
  expect(await received(page, "2014-03")).toBeCloseTo(before, 2);
  const [{ n }] = await sql<{ n: string }>("select count(*)::text n from payments where document_id = $1 and deleted_at is not null and deleted_reason = 'entered twice'", [inv.id]);
  expect(n).toBe("1");

  // deleted line is visible (collapsed) and can be restored
  await page.goto(`/invoices/${inv.id}`);
  await page.getByTestId("deleted-payments").locator("summary").click();
  await expect(page.getByTestId("deleted-payments")).toContainText("entered twice");
  await page.locator('[data-testid^="payment-restore-"]').click();
  await expect(page.getByTestId("doc-paid")).toHaveText(fmt(100));
  expect(await received(page, "2014-03")).toBeCloseTo(before + 100, 2);

  const actions = (await sql<{ action: string }>("select action from audit_log where doc_number = $1 order by id", [inv.number])).map((r) => r.action);
  expect(actions).toEqual(expect.arrayContaining(["document.created", "document.sent", "payment.added", "payment.deleted", "payment.restored"]));

  // activity page: newest first, filterable by number
  await page.goto(`/settings/activity?q=${inv.number}`);
  const rows = page.getByTestId("activity-row");
  await expect(rows.first()).toHaveAttribute("data-action", "payment.restored");
  await expect(rows.last()).toHaveAttribute("data-action", "document.created");
  await page.goto("/settings?advanced=1");
  await page.getByTestId("settings-activity").click();
  await expect(page).toHaveURL(/\/settings\/activity$/);
  await page.getByTestId("activity-filter").fill("INV-NOPE");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("activity-empty")).toBeVisible();
});

test("revised invoice: copy, link both ways, original voided on send, payments moved", async ({ page }) => {
  const c = await client(page);
  const orig = await quickInvoice(page, { client: c.label, rate: 1500, send: true });
  await recordPay(page, 500, { date: "2014-04-02" });
  await expect(page.getByTestId("doc-paid")).toHaveText(fmt(500));

  await page.getByTestId("doc-revise").click();
  await page.waitForURL((u) => /\/invoices\/\d+$/.test(u.pathname) && !u.pathname.endsWith(`/${orig.id}`));
  const revId = Number(page.url().match(/(\d+)$/)![1]);
  const revNo = (await page.getByTestId("doc-number").innerText()).trim();
  expect(revNo).not.toBe(orig.number);
  await expect(page.getByTestId("doc-status")).toHaveText("Draft");
  await expect(page.getByTestId("doc-revision-of")).toContainText(`Revision of ${orig.number}`);
  await expect(page.getByTestId("doc-total")).toHaveText(fmt(1500));

  // edit the revision to 1700
  await page.getByTestId("doc-edit").click();
  await hydrated(page);
  await page.getByTestId("doc-item-rate-0").fill("1700");
  await page.getByTestId("doc-save").click();
  await expect(page).toHaveURL(new RegExp(`/invoices/${revId}$`));
  await expect(page.getByTestId("doc-total")).toHaveText(fmt(1700));

  // the original is untouched until the revision is sent
  await page.goto(`/invoices/${orig.id}`);
  await expect(page.getByTestId("doc-status")).toHaveText("Partially Paid");
  await expect(page.getByTestId("doc-revised-by")).toContainText(revNo);

  await page.goto(`/invoices/${revId}`);
  await page.getByTestId("revision-transfer").uncheck();
  await page.getByTestId("doc-mark-sent").click();
  await expect(page.getByTestId("revision-send-error")).toContainText(/has payments/);
  await page.getByTestId("revision-transfer").check();
  await page.getByTestId("doc-mark-sent").click();
  await expect(page.getByTestId("doc-status")).toHaveText("Partially Paid");
  await expect(page.getByTestId("doc-paid")).toHaveText(fmt(500));
  await expect(page.getByTestId("doc-balance")).toHaveText(fmt(1200));

  await page.goto(`/invoices/${orig.id}`);
  await expect(page.getByTestId("doc-status")).toHaveText("Void");
  await expect(page.getByTestId("void-reason-text")).toHaveText(`Replaced by ${revNo}`);
  await expect(page.getByTestId("doc-revised-by")).toContainText(revNo);
  await expect(page.getByTestId("doc-paid")).toHaveText(fmt(0));

  const moved = await audit(revNo, "payments.moved");
  expect(moved).toHaveLength(1);
  expect(await audit(revNo, "document.revised")).toHaveLength(1);
  // the money is counted once
  const [{ n }] = await sql<{ n: string }>("select count(*)::text n from payments where document_id = $1 and deleted_at is null", [orig.id]);
  expect(n).toBe("0");
});

test("add-on invoice: chips from catalog, linked, combined 1500 + 200", async ({ page, request }) => {
  await createCatalogItem(page, "addon", { name: ADDON, price: "100", cat: "wedding" });
  try {
    const c = await client(page);
    const main = await quickInvoice(page, { client: c.label, rate: 1500, category: "Wedding Photography", send: true });

    await page.getByTestId("addon-open").click();
    await expect(page.getByTestId("addon-chip").filter({ hasText: ADDON })).toBeVisible();
    await expect(page.getByTestId("addon-chip").filter({ hasText: "Travel" }).first()).toBeVisible();
    await page.getByTestId("addon-chip").filter({ hasText: ADDON }).click();
    await expect(page.getByTestId("addon-description")).toHaveValue(ADDON);
    await expect(page.getByTestId("addon-rate")).toHaveValue("100");
    await page.getByTestId("addon-qty").fill("2");
    await page.getByTestId("addon-create").click();

    await page.waitForURL((u) => /\/invoices\/\d+$/.test(u.pathname) && !u.pathname.endsWith(`/${main.id}`));
    const addId = Number(page.url().match(/(\d+)$/)![1]);
    const addNo = (await page.getByTestId("doc-number").innerText()).trim();
    expect(addNo).not.toBe(main.number);
    await expect(page.getByTestId("doc-addon-of")).toContainText(`Add-on to ${main.number}`);
    await expect(page.getByTestId("doc-total")).toHaveText(fmt(200));
    await expect(page.getByTestId("doc-status")).toHaveText("Draft");
    expect((await request.get(`/api/documents/${addId}/pdf`)).status()).toBe(200);
    await page.getByTestId("doc-mark-sent").click();
    await expect(page.getByTestId("doc-status")).toHaveText("Sent");

    // main invoice: related card with combined figures; its own total is unchanged
    await page.goto(`/invoices/${main.id}`);
    await expect(page.getByTestId("doc-total")).toHaveText(fmt(1500));
    await expect(page.getByTestId("related-invoices")).toContainText(addNo);
    await expect(page.getByTestId("related-total")).toHaveText(fmt(1700));
    await expect(page.getByTestId("related-paid")).toHaveText(fmt(0));
    await expect(page.getByTestId("related-balance")).toHaveText(fmt(1700));
    await recordPay(page, 500, { date: "2014-05-02" });
    await expect(page.getByTestId("related-paid")).toHaveText(fmt(500));
    await expect(page.getByTestId("related-balance")).toHaveText(fmt(1200));
    // add-on page shows the same family
    await page.goto(`/invoices/${addId}`);
    await expect(page.getByTestId("related-balance")).toHaveText(fmt(1200));
    expect(await audit(addNo, "addon.created")).toHaveLength(1);
  } finally {
    await deleteCatalogItem(page, "addon", ADDON);
  }
});

test("credit / adjustment reduces the balance; editing a sent invoice is logged with before/after", async ({ page, request }) => {
  const c = await client(page);
  const inv = await quickInvoice(page, { client: c.label, rate: 1000, send: true });
  await page.getByTestId("credit-open").click();
  await page.getByTestId("credit-amount").evaluate((i: HTMLInputElement) => i.removeAttribute("max"));
  await page.getByTestId("credit-amount").fill("5000");
  await page.getByTestId("credit-reason").fill("Too much");
  await page.getByTestId("credit-save").click();
  await expect(page.getByTestId("credit-error")).toContainText(/more than the outstanding balance/);
  await page.getByTestId("credit-amount").fill("200");
  await page.getByTestId("credit-reason").fill("Goodwill discount");
  await page.getByTestId("credit-save").click();
  await expect(page.getByTestId("doc-credited")).toHaveText(fmt(200));
  await expect(page.getByTestId("doc-balance")).toHaveText(fmt(800));
  await expect(page.getByTestId("adjustments")).toContainText("Goodwill discount");
  expect((await request.get(`/api/documents/${inv.id}/pdf`)).status()).toBe(200);
  await recordPay(page, 800);
  await expect(page.getByTestId("doc-status")).toHaveText("Paid");

  // edit a sent invoice: warning + audit with totals
  const inv2 = await quickInvoice(page, { client: c.label, rate: 1000, send: true });
  await page.getByTestId("doc-edit").click();
  await hydrated(page);
  await expect(page.getByTestId("sent-edit-warning")).toContainText("This invoice has been sent");
  await page.getByTestId("doc-item-rate-0").fill("1100");
  await page.getByTestId("doc-save").click();
  await expect(page).toHaveURL(new RegExp(`/invoices/${inv2.id}$`));
  await expect(page.getByTestId("doc-total")).toHaveText(fmt(1100));
  const log = await audit(inv2.number, "document.edited");
  expect(log).toHaveLength(1);
  expect(log[0].before?.total).toBe(1000);
  expect(log[0].after?.total).toBe(1100);
  expect(log[0].summary).toMatch(/1,000\.00 to RM 1,100\.00/);

  // deleting a draft is logged
  const draft = await quickInvoice(page, { client: c.label, rate: 10 });
  page.once("dialog", (d) => d.accept());
  await page.getByTestId("doc-delete").click();
  await expect(page).toHaveURL(/\/money\?tab=invoices$/);
  expect(await audit(draft.number, "document.deleted")).toHaveLength(1);
});
