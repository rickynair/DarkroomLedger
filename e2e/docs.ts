import { expect, type Page, type Locator } from "@playwright/test";
import { uid } from "./helpers";

export const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const fmt = (n: number) => "RM " + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const parseRm = (s: string) => Number(s.replace(/[^0-9.\-]/g, ""));

/** YYYY-MM-DD in Malaysia time, offset by `days`. */
export function kl(days = 0) {
  const base = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kuala_Lumpur" });
  const d = new Date(`${base}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function totals(o: {
  lines: [number, number][]; discountType?: "percent" | "amount"; discount?: number; tax?: number;
}) {
  const subtotal = r2(o.lines.reduce((s, [q, r]) => s + q * r, 0));
  const dv = o.discount ?? 0;
  const discount = r2(Math.min(subtotal, o.discountType === "amount" ? dv : (subtotal * dv) / 100));
  const after = r2(subtotal - discount);
  const tax = o.tax ? r2((after * o.tax) / 100) : 0;
  return { subtotal, discount, after, tax, total: r2(after + tax) };
}

/** Wait until React has hydrated the form (React attaches __reactProps$ to DOM nodes). */
export async function hydrated(page: Page, testid = "doc-form") {
  await page.waitForFunction(
    (t) => {
      const f = document.querySelector(`[data-testid=${t}]`);
      return !!f && Object.keys(f).some((k) => k.startsWith("__reactProps"));
    },
    testid,
  );
  if (testid === "doc-form") await openFolds(page);
}

/** Open every folded section of the invoice/quote form, as a user would, so its fields can be filled. */
export async function openFolds(page: Page) {
  const closed = page.locator("[data-testid=doc-form] details[data-fold]:not([open]) > summary");
  while (await closed.count()) await closed.first().click();
}

export async function createClient(page: Page, o: { name?: string; name2?: string; company?: string } = {}) {
  const name = o.name ?? uid("Arun");
  const name2 = o.name2 ?? "Priya";
  await page.goto("/clients/new?kind=own");
  await hydrated(page, "client-save").catch(() => {});
  await page.getByTestId("client-name").fill(name);
  if (name2) await page.getByTestId("client-name2").fill(name2);
  if (o.company) await page.getByTestId("client-company").fill(o.company);
  await page.getByTestId("client-save").click();
  await expect(page).toHaveURL(/\/clients$/);
  return { name, name2, company: o.company, label: (name2 ? `${name} & ${name2}` : name) + (o.company ? ` (${o.company})` : ""), display: name2 ? `${name} & ${name2}` : name };
}

export async function createCatalogItem(
  page: Page, kind: "package" | "unit" | "addon",
  o: { name: string; price: string; unit?: string; inclusions?: string[]; cat?: string },
) {
  await page.goto(`/catalog?cat=${o.cat ?? "wedding"}`);
  const d = page.getByTestId(`add-${kind}`);
  await d.locator("summary").click();
  await d.getByTestId(`${kind}-name`).fill(o.name);
  await d.getByTestId(`${kind}-price`).fill(o.price);
  if (o.unit) await d.getByTestId("unit-label").fill(o.unit);
  if (o.inclusions) await d.getByTestId("package-inclusions").fill(o.inclusions.join("\n"));
  await d.getByTestId(`${kind}-save`).click();
  await expect(page.getByTestId("catalog-saved")).toBeVisible();
}

export async function deleteCatalogItem(page: Page, kind: string, name: string, cat = "wedding") {
  await page.goto(`/catalog?cat=${cat}`);
  const card = page.getByTestId(`section-${kind}`).getByTestId(`${kind}-card`).filter({ hasText: name });
  if (!(await card.count())) return;
  await card.locator("summary").first().click();
  await card.getByTestId(`${kind}-delete`).click();
}

/** New invoices start with the deposit-first schedule; most specs want a blank schedule, so untick it unless `deposit: true`. */
export async function openNewDoc(page: Page, type: "invoice" | "quote", o: { client?: string; category?: string; deposit?: boolean } = {}) {
  await page.goto(`/${type}s/new`);
  await hydrated(page);
  if (type === "invoice" && !o.deposit) {
    const t = page.getByTestId("deposit-toggle");
    if (await t.count()) await t.uncheck();
  }
  if (o.client) await page.getByTestId("doc-client").selectOption({ label: o.client });
  if (o.category) {
    await page.getByTestId("doc-category").selectOption({ label: o.category });
  }
}

export const chip = (page: Page, name: string): Locator =>
  page.getByTestId("doc-chips").getByRole("button").filter({ hasText: name });

export async function fillItem(page: Page, n: number, desc: string, qty: string | number, rate: string | number) {
  await page.getByTestId(`doc-item-desc-${n}`).fill(desc);
  await page.getByTestId(`doc-item-qty-${n}`).fill(String(qty));
  await page.getByTestId(`doc-item-rate-${n}`).fill(String(rate));
}

export async function addEvent(page: Page, n: number, e: { label: string; date: string; start?: string; end?: string; venue?: string }) {
  if ((await page.getByTestId(`doc-event-${n}`).count()) === 0) await page.getByTestId("doc-add-event").click();
  await page.getByTestId(`doc-event-label-${n}`).fill(e.label);
  await page.getByTestId(`doc-event-date-${n}`).fill(e.date);
  if (e.start) await page.getByTestId(`doc-event-start-${n}`).fill(e.start);
  if (e.end) await page.getByTestId(`doc-event-end-${n}`).fill(e.end);
  if (e.venue) await page.getByTestId(`doc-event-venue-${n}`).fill(e.venue);
}

export async function saveDoc(page: Page, type: "invoice" | "quote" = "invoice") {
  await page.getByTestId("doc-save").click();
  await page.waitForURL(new RegExp(`/${type}s/\\d+$`));
  const id = Number(page.url().match(/\/(\d+)$/)![1]);
  const number = (await page.getByTestId("doc-number").innerText()).trim();
  return { id, number };
}

export async function markSent(page: Page) {
  await page.getByTestId("doc-mark-sent").click();
  await expect(page.getByTestId("doc-status")).not.toHaveText("Draft");
}

/** Create (and save as draft) a simple invoice with one free-form line. */
export async function quickInvoice(
  page: Page,
  o: { client: string; rate?: number; qty?: number; preset?: boolean; stageDue?: Record<number, string>; category?: string; desc?: string;
       events?: { label: string; date: string; start?: string; end?: string; venue?: string }[]; send?: boolean },
) {
  await openNewDoc(page, "invoice", { client: o.client, category: o.category });
  await fillItem(page, 0, o.desc ?? "Quick line", o.qty ?? 1, o.rate ?? 1000);
  for (const [i, e] of (o.events ?? []).entries()) await addEvent(page, i, e);
  if (o.preset) await page.getByTestId("stage-preset").click();
  for (const [i, d] of Object.entries(o.stageDue ?? {})) await page.getByTestId(`stage-due-${i}`).fill(d);
  const r = await saveDoc(page, "invoice");
  if (o.send) await markSent(page);
  return r;
}

export async function deleteDoc(page: Page, type: "invoice" | "quote", id: number) {
  await page.goto(`/${type}s/${id}`);
  const btn = page.getByTestId("doc-delete");
  if (!(await btn.count())) return;
  page.once("dialog", (d) => d.accept());
  await btn.click();
  await expect(page).toHaveURL(new RegExp(`/money\\?tab=${type}s$`));
}

export async function recordPay(page: Page, amount: number | string, o: { stage?: string; method?: string; date?: string } = {}) {
  if (o.date) await page.getByTestId("payment-date").fill(o.date);
  await page.getByTestId("payment-amount").fill(String(amount));
  if (o.method) await page.getByTestId("payment-method").fill(o.method);
  if (o.stage !== undefined) await page.getByTestId("payment-stage").selectOption(o.stage);
  await page.getByTestId("payment-save").click();
}
