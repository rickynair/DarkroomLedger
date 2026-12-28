import { test, expect, type Page } from "@playwright/test";
import { uid } from "./helpers";
import { sql } from "./dbx";
import { createCatalogItem, createClient, deleteCatalogItem, fillItem, kl, markSent, openFolds, openNewDoc, saveDoc } from "./docs";
import { createBooking } from "./bk";

// Polish round, slice A: accept a quote, package on documents, one due date and deposit, folded form, send from the draft.
test.describe.configure({ mode: "serial" });

const bookingStatus = async (id: number) => (await sql<{ status: string }>("select status from bookings where id = $1", [id]))[0].status;

/** A quote for a new job in the given state, marked sent. */
async function sentQuoteForJob(page: Page, status: string) {
  const c = await createClient(page, { name: uid("Acc"), name2: "" });
  const title = uid("AccJob");
  const bookingId = await createBooking(page, { title, client: c.label, status, events: [{ label: "Shoot", date: kl(20) }] });
  await page.goto(`/quotes/new?booking=${bookingId}`);
  await openFolds(page);
  await fillItem(page, 0, "Coverage", 1, 900);
  const q = await saveDoc(page, "quote");
  await markSent(page);
  return { ...q, bookingId };
}

test("accepting a quote confirms an enquiry, then offers the deposit invoice once", async ({ page }) => {
  const q = await sentQuoteForJob(page, "enquiry");
  expect(await bookingStatus(q.bookingId)).toBe("enquiry");
  await sql("update bookings set deposit_percent = 40 where id = $1", [q.bookingId]);
  await page.reload();
  await page.getByTestId("quote-accept").click();
  await expect(page.getByTestId("doc-status")).toHaveText("Accepted");
  expect(await bookingStatus(q.bookingId)).toBe("confirmed");
  const log = await sql("select 1 from audit_log where action = 'quote.accepted' and doc_number = $1", [q.number]);
  expect(log).toHaveLength(1);
  await expect(page.getByTestId("quote-convert")).toHaveText("Create deposit invoice");
  await page.getByTestId("quote-convert").click();
  await expect(page).toHaveURL(/\/invoices\/\d+\/edit$/);
  await openFolds(page);
  await expect(page.getByTestId("stage-amount-0")).toHaveValue("40");
  await expect(page.getByTestId("stage-amount-1")).toHaveValue("60");
  await page.goto(`/quotes/${q.id}`);
  await expect(page.getByTestId("quote-convert")).toHaveCount(0);
});

test("accepting a quote never moves a job that is past enquiry", async ({ page }) => {
  const q = await sentQuoteForJob(page, "shot");
  await page.getByTestId("quote-accept").click();
  await expect(page.getByTestId("doc-status")).toHaveText("Accepted");
  expect(await bookingStatus(q.bookingId)).toBe("shot");
});

test("the job's package starts the invoice and quote line, at the agreed amount", async ({ page }) => {
  const pkg = { name: uid("PolishPkg"), inc: ["6 hours", "Online gallery"] };
  await createCatalogItem(page, "package", { name: pkg.name, price: "5000", inclusions: pkg.inc });
  const c = await createClient(page, { name: uid("Pkg"), name2: "" });
  const bookingId = await createBooking(page, { title: uid("PkgJob"), client: c.label, category: "Wedding Photography", notes: `Package: ${pkg.name}\nBring lights` });
  await sql("update bookings set expected_amount = 4200 where id = $1", [bookingId]);
  for (const type of ["invoice", "quote"]) {
    await page.goto(`/${type}s/new?booking=${bookingId}`);
    await expect(page.getByTestId("doc-item-desc-0")).toHaveValue(pkg.name);
    await expect(page.getByTestId("doc-item-rate-0")).toHaveValue("4200");
    await expect(page.getByTestId("doc-item-inclusions-0").locator("li")).toHaveText(pkg.inc);
  }
  await deleteCatalogItem(page, "package", pkg.name);
  await page.goto(`/invoices/new?booking=${bookingId}`);
  await expect(page.getByTestId("doc-item-inclusions-0")).toHaveCount(0);
});

test("the form is folded, still saves folded fields, and due date and deposit agree", async ({ page }) => {
  const c = await createClient(page, { name: uid("Fold"), name2: "" });
  await openNewDoc(page, "invoice", { client: c.label, deposit: true });
  await page.reload();
  await expect(page.getByTestId("doc-client")).toBeVisible();
  await expect(page.getByTestId("doc-issue-date")).toBeHidden();
  await expect(page.getByTestId("doc-terms")).toBeHidden();
  await expect(page.getByTestId("doc-fold-schedule-summary")).toContainText("Booking deposit 30%");
  await page.getByTestId("doc-client").selectOption({ label: c.label });
  await fillItem(page, 0, "Folded", 1, 1000);
  await openFolds(page);
  await page.getByTestId("stage-due-0").fill(kl(3));
  await page.getByTestId("stage-due-1").fill(kl(25));
  await expect(page.getByTestId("doc-due-date")).toHaveValue(kl(3));
  await page.getByTestId("doc-terms").fill("A 50% deposit confirms your date. Balance due within 14 days.");
  await expect(page.getByTestId("terms-deposit-warning")).toContainText("50%");
  await page.getByTestId("terms-deposit-fix").click();
  await expect(page.getByTestId("doc-terms")).toHaveValue("A 30% deposit confirms your date. Balance due within 14 days.");
  await expect(page.getByTestId("terms-deposit-warning")).toHaveCount(0);
  await page.reload();
  await page.getByTestId("doc-client").selectOption({ label: c.label });
  await fillItem(page, 0, "Folded", 1, 1000);
  // saved with every section closed
  const inv = await saveDoc(page);
  await expect(page.getByTestId("doc-due")).not.toHaveText("—");
  const [row] = await sql<{ due: string; dep: string; n: string }>(
    `select d.due_date::text due, s.due_date::text dep, (select count(*) from payment_stages where document_id = d.id) n
     from documents d join payment_stages s on s.document_id = d.id and s.position = 0 where d.id = $1`, [inv.id]);
  expect(Number(row.n)).toBe(2);
  expect(row.due).toBe(row.dep);
});

test("a section with an error opens itself", async ({ page }) => {
  await openNewDoc(page, "quote");
  await page.getByTestId("doc-issue-date").fill("");
  await page.locator("[data-fold=dates] > summary").click();
  await expect(page.getByTestId("doc-issue-date")).toBeHidden();
  await fillItem(page, 0, "No date", 1, 10);
  await page.getByTestId("doc-save").click();
  await expect(page.getByTestId("doc-issue-date")).toBeVisible();
});

test("a draft sends on WhatsApp, asking for a missing number first", async ({ page }) => {
  await page.context().route("https://wa.me/**", (r) => r.fulfill({ status: 200, body: "ok" }));
  const c = await createClient(page, { name: uid("Send"), name2: "" });
  for (const type of ["quote", "invoice"] as const) {
    await openNewDoc(page, type, { client: c.label });
    await fillItem(page, 0, "To send", 1, 300);
    const d = await saveDoc(page, type);
    if (type === "quote") {
      // no phone yet
      await page.getByTestId("doc-send-phone-input").fill("123");
      await page.getByTestId("doc-send-wa").click();
      await expect(page.getByTestId("doc-send-error")).toBeVisible();
      await page.getByTestId("doc-send-phone-input").fill("012-345 6789");
    }
    const popup = page.waitForEvent("popup");
    await page.getByTestId("doc-send-wa").click();
    const tab = await popup;
    await tab.waitForURL(/wa\.me\/60123456789\?text=/);
    expect(decodeURIComponent(tab.url()).replace(/\+/g, " ")).toContain(d.number);
    await tab.close();
    await expect(page.getByTestId("doc-status")).toHaveText("Sent");
    await expect(page.getByTestId("doc-send-wa")).toHaveCount(0);
  }
});
