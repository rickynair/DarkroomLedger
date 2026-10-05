import { test, expect } from "@playwright/test";
import { uid } from "./helpers";
import { sql } from "./dbx";
import { createClient, fillItem, fmt, kl, markSent, openNewDoc, quickInvoice, saveDoc } from "./docs";

// WhatsApp reminders: Reminders page, invoice/quote buttons, Home nudge card, "Reminded ..." tracking.
test.describe.configure({ mode: "serial" });

const R: {
  withPhone: string; noPhone: string; display: string; noDisplay: string;
  overdue?: { id: number; number: string }; staged?: { id: number; number: string }; noPhoneInv?: { id: number; number: string };
  quote?: { id: number; number: string }; freshQuote?: { id: number; number: string };
} = { withPhone: uid("Remy"), noPhone: uid("Nophone"), display: "", noDisplay: "" };
let bizBackup: Record<string, unknown> | undefined;

const decode = (href: string) => decodeURIComponent(href.split("?text=")[1] ?? "");

test.beforeAll(async () => {
  const [b] = await sql("select bank_name, bank_account_name, bank_account_no, duitnow_id, payment_reference_prefix, name from business_profile where id = 1");
  bizBackup = b;
});
test.afterAll(async () => {
  if (!bizBackup) return;
  const b = bizBackup;
  await sql(
    "update business_profile set bank_name=$1, bank_account_name=$2, bank_account_no=$3, duitnow_id=$4, payment_reference_prefix=$5, name=$6 where id = 1",
    [b.bank_name, b.bank_account_name, b.bank_account_no, b.duitnow_id, b.payment_reference_prefix, b.name],
  );
});

test("setup: clients, overdue / staged invoices and quotes", async ({ page }) => {
  await sql(
    "update business_profile set name='Remind Studio', bank_name='Maybank', bank_account_name='Remind Studio', bank_account_no='1122334455', duitnow_id='0198765432', payment_reference_prefix='' where id = 1",
  );
  const c1 = await createClient(page, { name: R.withPhone, name2: "" });
  const c2 = await createClient(page, { name: R.noPhone, name2: "" });
  R.display = c1.display; R.noDisplay = c2.display;
  await sql("update clients set phone = '012-345 6789' where name = $1", [R.withPhone]);

  // 1. plain invoice, overdue 5 days
  R.overdue = await quickInvoice(page, { client: c1.label, rate: 500 });
  await page.getByTestId("doc-edit").click();
  await page.getByTestId("doc-issue-date").fill(kl(-20));
  await page.getByTestId("doc-due-date").fill(kl(-5));
  await page.getByTestId("doc-save").click();
  await page.waitForURL(new RegExp(`/invoices/${R.overdue.id}$`));
  await markSent(page);

  // 2. staged invoice: deposit overdue 3 days, 2nd payment due in 4 days, balance far away
  R.staged = await quickInvoice(page, { client: c1.label, rate: 1000, preset: true, stageDue: { 0: kl(-3), 1: kl(4), 2: kl(40) }, send: true });

  // 3. overdue invoice for a client with no phone
  R.noPhoneInv = await quickInvoice(page, { client: c2.label, rate: 250 });
  await page.getByTestId("doc-edit").click();
  await page.getByTestId("doc-issue-date").fill(kl(-30));
  await page.getByTestId("doc-due-date").fill(kl(-9));
  await page.getByTestId("doc-save").click();
  await page.waitForURL(new RegExp(`/invoices/${R.noPhoneInv.id}$`));
  await markSent(page);

  // 4. quotes: one sent 5 days ago, one sent just now
  for (const k of ["quote", "freshQuote"] as const) {
    await openNewDoc(page, "quote", { client: c1.label });
    await fillItem(page, 0, "Shoot", 1, k === "quote" ? 3200 : 100);
    const d = await saveDoc(page, "quote");
    await markSent(page);
    R[k] = d;
  }
  await sql("update documents set sent_at = now() - interval '5 days' where id = $1", [R.quote!.id]);
});

test("reminders page: grouped, sorted by urgency, with correct wa.me links", async ({ page }) => {
  await page.goto("/reminders");
  await expect(page.getByRole("heading", { level: 1, name: "Reminders" })).toBeVisible();
  await expect(page.getByTestId("reminders-empty")).toHaveCount(0);

  const overdue = page.getByTestId("reminders-overdue");
  const soon = page.getByTestId("reminders-soon");
  const quotes = page.getByTestId("reminders-quote");
  await expect(overdue).toBeVisible();
  await expect(soon).toBeVisible();
  await expect(quotes).toBeVisible();

  // plain overdue invoice
  const inv = overdue.locator(`[data-testid^=reminder-row-inv-${R.overdue!.id}]`);
  await expect(inv).toContainText(R.display);
  await expect(inv).toContainText(R.overdue!.number);
  await expect(inv.getByTestId("reminder-amount")).toHaveText(fmt(500));
  await expect(inv.getByTestId("reminder-days")).toHaveText("5 days overdue");
  const href = (await inv.getByTestId("reminder-wa").getAttribute("href"))!;
  expect(href.startsWith("https://wa.me/60123456789?text=")).toBe(true);
  const text = decode(href);
  expect(text).toContain(`Hi ${R.withPhone.split(" ")[0]},`);
  expect(text).toContain(R.overdue!.number);
  expect(text).toContain("RM 500.00");
  expect(text).toContain("Maybank");
  expect(text).toContain("1122334455");
  expect(text).toContain("DuitNow ID: 0198765432");
  expect(text).toContain(`Payment reference: ${R.overdue!.number}`);
  expect(text.trim().endsWith("Remind Studio")).toBe(true);
  await expect(inv.getByTestId("reminder-wa")).toHaveAttribute("target", "_blank");
  await expect(inv.getByTestId("reminder-wa")).toHaveAttribute("rel", /noopener/);

  // overdue deposit stage (30% of 1000)
  const stageRow = overdue.locator(`[data-testid^=reminder-row-stage-]`).filter({ hasText: R.staged!.number });
  await expect(stageRow).toHaveCount(1);
  await expect(stageRow.getByTestId("reminder-amount")).toHaveText(fmt(300));
  await expect(stageRow.getByTestId("reminder-days")).toHaveText("3 days overdue");
  const sText = decode((await stageRow.getByTestId("reminder-wa").getAttribute("href"))!);
  expect(sText).toContain("booking deposit");
  expect(sText).toContain("RM 300.00");

  // 2nd payment stage due in 4 days sits under "soon"; the far-away balance stage is not listed
  const soonRow = soon.locator(`[data-testid^=reminder-row-stage-]`).filter({ hasText: R.staged!.number });
  await expect(soonRow).toHaveCount(1);
  await expect(soonRow.getByTestId("reminder-amount")).toHaveText(fmt(400));
  await expect(soonRow.getByTestId("reminder-days")).toHaveText("Due in 4 days");
  await expect(page.locator(`[data-testid^=reminder-row-stage-]`).filter({ hasText: R.staged!.number })).toHaveCount(2);

  // most overdue first within the group (9d no-phone < ... check order by days)
  const days = await overdue.getByTestId("reminder-days").allInnerTexts();
  const n = days.map((d) => Number(d.match(/\d+/)![0]));
  expect(n).toEqual([...n].sort((a, b) => b - a));

  // client without a phone: no WhatsApp button, a link to add one
  const noPhone = overdue.locator(`[data-testid^=reminder-row-inv-${R.noPhoneInv!.id}]`);
  await expect(noPhone).toBeVisible();
  await expect(noPhone.getByTestId("reminder-wa")).toHaveCount(0);
  await expect(noPhone.getByTestId("reminder-add-phone")).toHaveAttribute("href", /\/clients\/\d+$/);

  // quotes: only the one sent 5 days ago
  await expect(quotes.locator(`[data-testid^=reminder-row-quote-${R.quote!.id}]`)).toBeVisible();
  await expect(quotes.locator(`[data-testid^=reminder-row-quote-${R.freshQuote!.id}]`)).toHaveCount(0);
  const q = quotes.locator(`[data-testid^=reminder-row-quote-${R.quote!.id}]`);
  await expect(q.getByTestId("reminder-days")).toHaveText("Sent 5 days ago");
  await expect(q.getByTestId("reminder-wa")).toHaveText("Follow up on WhatsApp");
  const qText = decode((await q.getByTestId("reminder-wa").getAttribute("href"))!);
  expect(qText).toContain(R.quote!.number);
  expect(qText).toContain("RM 3,200.00");
  expect(qText).not.toContain("Maybank");
});

test("tapping the button records the reminder and the row says 'Reminded today'", async ({ page, context }) => {
  await context.route("https://wa.me/**", (r) => r.fulfill({ body: "ok", contentType: "text/html" }));
  await page.goto("/reminders");
  const row = page.locator(`[data-testid^=reminder-row-inv-${R.overdue!.id}]`);
  await expect(row.getByTestId("reminder-reminded")).toHaveCount(0);
  await page.waitForFunction(() => Object.keys(document.querySelector("[data-testid=reminder-wa]")!).some((k) => k.startsWith("__reactProps")));
  const [popup] = await Promise.all([context.waitForEvent("page"), row.getByTestId("reminder-wa").click()]);
  expect(popup.url()).toContain("https://wa.me/60123456789");
  await popup.close();
  await expect.poll(async () => (await sql<{ c: number }>("select reminder_count c from documents where id = $1", [R.overdue!.id]))[0].c).toBe(1);
  const [d] = await sql<{ t: unknown }>("select last_reminded_at t from documents where id = $1", [R.overdue!.id]);
  expect(d.t).not.toBeNull();
  await page.reload();
  await expect(row.getByTestId("reminder-reminded")).toHaveText("Reminded today");

  // stage taps are tracked on the stage too
  const stageRow = page.locator(`[data-testid^=reminder-row-stage-]`).filter({ hasText: R.staged!.number }).first();
  const [p2] = await Promise.all([context.waitForEvent("page"), stageRow.getByTestId("reminder-wa").click()]);
  await p2.close();
  await expect.poll(async () => (await sql<{ c: number }>("select coalesce(sum(reminder_count),0)::int c from payment_stages where document_id = $1", [R.staged!.id]))[0].c).toBe(1);

  // a second tap counts again and the label says so
  const [p3] = await Promise.all([context.waitForEvent("page"), row.getByTestId("reminder-wa").click()]);
  await p3.close();
  await expect.poll(async () => (await sql<{ c: number }>("select reminder_count c from documents where id = $1", [R.overdue!.id]))[0].c).toBe(2);
  await page.reload();
  await expect(row.getByTestId("reminder-reminded")).toHaveText("Reminded today (2 times)");

  // "2 days ago"
  await sql("update documents set last_reminded_at = now() - interval '2 days', reminder_count = 1 where id = $1", [R.overdue!.id]);
  await page.reload();
  await expect(row.getByTestId("reminder-reminded")).toHaveText("Reminded 2 days ago");
});

test("invoice page: Remind button, stage buttons, hint when the client has no phone", async ({ page }) => {
  await page.goto(`/invoices/${R.overdue!.id}`);
  const btn = page.getByTestId("doc-remind-wa");
  await expect(btn).toHaveText("Remind on WhatsApp");
  const href = (await btn.getAttribute("href"))!;
  expect(href.startsWith("https://wa.me/60123456789?text=")).toBe(true);
  expect(decode(href)).toContain("RM 500.00");
  await expect(btn).toHaveAttribute("target", "_blank");
  await expect(btn).toHaveAttribute("rel", /noopener/);
  await expect(page.getByTestId("doc-reminded")).toHaveText("Reminded 2 days ago");
  const box = await btn.boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(44);

  // staged invoice: per-stage Remind (not on settled/far stages? every outstanding stage), text mentions the stage
  await page.goto(`/invoices/${R.staged!.id}`);
  await expect(page.getByTestId("doc-remind-wa")).toBeVisible();
  const st0 = decode((await page.getByTestId("stage-remind-0").getAttribute("href"))!);
  expect(st0).toContain("booking deposit");
  expect(st0).toContain("RM 300.00");
  const st1 = decode((await page.getByTestId("stage-remind-1").getAttribute("href"))!);
  expect(st1).toContain("RM 400.00");
  await expect(page.getByTestId("stage-reminded-0")).toHaveCount(1); // stage tapped in the previous test

  // no phone: hint linking to the client, no button
  await page.goto(`/invoices/${R.noPhoneInv!.id}`);
  await expect(page.getByTestId("doc-remind-wa")).toHaveCount(0);
  const hint = page.getByTestId("doc-remind-nophone");
  await expect(hint).toContainText("Add a mobile number");
  await expect(hint.getByRole("link", { name: "Edit client" })).toHaveAttribute("href", /\/clients\/\d+$/);

  // a settled invoice has no reminder button
  await sql("insert into payments (document_id, amount, paid_date) values ($1, 250, current_date)", [R.noPhoneInv!.id]);
  await page.goto(`/invoices/${R.noPhoneInv!.id}`);
  await expect(page.getByTestId("fully-paid")).toBeVisible();
  await expect(page.getByTestId("doc-remind-wa")).toHaveCount(0);
  await expect(page.getByTestId("doc-remind-nophone")).toHaveCount(0);
});

test("thank-you link appears once there is a payment", async ({ page }) => {
  await sql("insert into payments (document_id, amount, paid_date) values ($1, 100, current_date)", [R.overdue!.id]);
  await page.goto(`/invoices/${R.overdue!.id}`);
  const t = decode((await page.getByTestId("doc-thanks-wa").getAttribute("href"))!);
  expect(t).toContain("payment of RM 100.00");
  expect(t).toContain("remaining balance is RM 400.00");
});

test("quote page: follow-up only after a few days", async ({ page }) => {
  await page.goto(`/quotes/${R.quote!.id}`);
  const href = (await page.getByTestId("quote-follow-wa").getAttribute("href"))!;
  expect(href.startsWith("https://wa.me/60123456789?text=")).toBe(true);
  expect(decode(href)).toContain(R.quote!.number);
  await page.goto(`/quotes/${R.freshQuote!.id}`);
  await expect(page.getByTestId("quote-follow-wa")).toHaveCount(0);
});

test("client page has WhatsApp and call links", async ({ page }) => {
  const [c] = await sql<{ id: number }>("select id from clients where name = $1", [R.withPhone]);
  await page.goto(`/clients/${c.id}`);
  await expect(page.getByTestId("client-whatsapp")).toHaveAttribute("href", "https://wa.me/60123456789");
  await expect(page.getByTestId("client-call")).toHaveAttribute("href", "tel:+60123456789");
  const [c2] = await sql<{ id: number }>("select id from clients where name = $1", [R.noPhone]);
  await page.goto(`/clients/${c2.id}`);
  await expect(page.getByTestId("client-contact")).toHaveCount(0);
});

test("home: 'Needs a nudge' card with a badge, and a link from Invoices; no new bottom-nav tab", async ({ page }) => {
  await page.goto("/");
  const card = page.getByTestId("home-nudge");
  await expect(card).toHaveAttribute("href", "/reminders");
  const badge = Number(await page.getByTestId("home-nudge-badge").innerText());
  await page.goto("/reminders");
  const rows = await page.locator("[data-testid^=reminder-row-]").count();
  expect(badge).toBe(rows);
  expect(rows).toBeGreaterThanOrEqual(4);
  await page.goto("/invoices");
  await expect(page.getByTestId("doc-reminders-link")).toHaveAttribute("href", "/reminders");
  await page.getByTestId("doc-reminders-link").click();
  await expect(page).toHaveURL(/\/reminders$/);
  // the bottom nav keeps its existing tabs
  const nav = page.getByRole("navigation").filter({ hasText: "Home" }).last();
  await expect(nav.getByRole("link", { name: /reminders/i })).toHaveCount(0);
});

test("settled and drafted items drop off; empty state reads 'You're all caught up'", async ({ page }) => {
  // pay everything of ours off, void nothing: settle our invoices and move the quote to accepted
  await sql(
    `insert into payments (document_id, amount, paid_date)
     select d.id, 1000, current_date from documents d where d.id = $1`, [R.staged!.id]);
  await sql("update documents set status = 'accepted' where id = any($1::int[])", [[R.quote!.id, R.freshQuote!.id]]);
  await sql("insert into payments (document_id, amount, paid_date) values ($1, 400, current_date)", [R.overdue!.id]);
  await page.goto("/reminders");
  await expect(page.locator(`[data-testid^=reminder-row-]`).filter({ hasText: R.display })).toHaveCount(0);
  // the shared database may hold rows from other specs; when it is empty the friendly message shows
  const empty = page.getByTestId("reminders-empty");
  if (await empty.count()) await expect(empty).toContainText("You're all caught up");
  await page.goto("/");
  if (!(await page.getByTestId("home-nudge-badge").count())) await expect(page.getByTestId("home-nudge")).toContainText("You're all caught up");
});
