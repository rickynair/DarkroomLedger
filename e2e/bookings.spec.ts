import { test, expect } from "@playwright/test";
import { uid } from "./helpers";
import {
  createClient, deleteDoc, fillItem, fmt, hydrated, kl, markSent, openNewDoc, quickInvoice, recordPay, saveDoc,
} from "./docs";
import { createBooking, deleteBooking, fillBooking, selectedText } from "./bk";

test.describe.configure({ mode: "serial" });

test("create booking with events; detail, list card, edit, status, delete confirm", async ({ page }) => {
  const c = await createClient(page, { name: uid("BkArun"), name2: "Priya", company: "Acme" });
  const title = uid("Wedding Bk");
  const id = await createBooking(page, {
    title, client: c.label, category: "Wedding Photography", status: "editing", album: true, rounds: "2 rounds",
    dueDate: kl(20), dueTime: "PM", notes: "Bring the spare lens",
    events: [
      { label: "Wedding day", date: kl(11), start: "09:00", end: "18:00", venue: "Grand Hall", crew: "Anbu + Ravi", notes: "Drone allowed" },
      { label: "Engagement", date: kl(5), start: "10:00", end: "12:00", venue: "Hotel Alpha" },
    ],
  });
  await expect(page.getByTestId("booking-title")).toHaveText(title);
  await expect(page.getByTestId("booking-client")).toContainText(c.display);
  await expect(page.getByTestId("booking-client")).toContainText("Acme");
  await expect(page.getByTestId("booking-category")).toHaveText("Wedding Photography");
  await expect(page.getByTestId("booking-status")).toHaveText("Editing");
  await expect(page.getByTestId("booking-summary")).toContainText("Yes · 2 rounds");
  await expect(page.getByTestId("booking-summary")).toContainText("PM");
  await expect(page.locator("main")).toContainText("Bring the spare lens");
  // events are sorted by date: engagement first
  await expect(page.getByTestId("booking-event-row-0")).toContainText("Engagement");
  await expect(page.getByTestId("booking-event-row-0")).toContainText("10:00–12:00");
  await expect(page.getByTestId("booking-event-row-1")).toContainText("Wedding day");
  await expect(page.getByTestId("booking-event-row-1")).toContainText("Crew: Anbu + Ravi");
  await expect(page.getByTestId("booking-event-row-1")).toContainText("Drone allowed");
  await expect(page.getByTestId("booking-invoiced")).toHaveText(fmt(0));
  await expect(page.getByTestId("booking-documents")).toContainText("Nothing linked yet");

  // list card
  await page.goto(`/bookings?q=${encodeURIComponent(title)}`);
  const card = page.getByTestId(`booking-card-${id}`);
  await expect(card).toContainText(title);
  await expect(card).toContainText(c.display);
  await expect(card).toContainText("Wedding Photography");
  await expect(page.getByTestId(`booking-card-status-${id}`)).toHaveText("Editing");
  await expect(page.getByTestId(`booking-card-progress-${id}`)).toHaveText("0/17");

  // edit: values round-trip, change status, remove event
  await page.goto(`/bookings/${id}/edit`);
  await hydrated(page, "booking-form");
  await expect(page.getByTestId("booking-title")).toHaveValue(title);
  await expect(page.getByTestId("booking-status")).toHaveValue("editing");
  await expect(page.getByTestId("booking-has-album")).toBeChecked();
  await expect(page.getByTestId("booking-amendment-rounds")).toHaveValue("2 rounds");
  await expect(page.getByTestId("booking-due-time")).toHaveValue("PM");
  await expect(page.getByTestId("booking-event-label-0")).toHaveValue("Engagement");
  await expect(page.getByTestId("booking-event-crew-1")).toHaveValue("Anbu + Ravi");
  await page.getByTestId("booking-event-remove-0").click();
  await fillBooking(page, { title: title + " v2", status: "delivered" });
  await page.getByTestId("booking-save").click();
  await page.waitForURL(new RegExp(`/bookings/${id}$`));
  await expect(page.getByTestId("booking-title")).toHaveText(title + " v2");
  await expect(page.getByTestId("booking-status")).toHaveText("Delivered");
  await expect(page.locator('[data-testid^="booking-event-row-"]')).toHaveCount(1);
  await expect(page.getByTestId("booking-event-row-0")).toContainText("Wedding day");

  // delete: dismiss keeps, accept removes
  page.once("dialog", (d) => { expect(d.message()).toMatch(/delete this booking/i); d.dismiss(); });
  await page.getByTestId("booking-delete").click();
  await expect(page).toHaveURL(new RegExp(`/bookings/${id}$`));
  page.once("dialog", (d) => d.accept());
  await page.getByTestId("booking-delete").click();
  await expect(page).toHaveURL(/\/bookings$/);
  expect((await page.goto(`/bookings/${id}`))?.status()).toBe(404);
});

test("booking validation: title required, end after start, values kept", async ({ page }) => {
  await page.goto("/bookings/new");
  await hydrated(page, "booking-form");
  await page.getByTestId("booking-save").click();
  await expect(page.getByTestId("booking-error")).toHaveText("Please enter a booking title.");
  await page.getByTestId("booking-notes").fill("keep me");
  await page.getByTestId("booking-title").fill("   ");
  await page.getByTestId("booking-save").click();
  await expect(page.getByTestId("booking-error")).toContainText(/booking title/i);
  await page.getByTestId("booking-title").fill("Validation booking");
  await page.getByTestId("booking-add-event").click();
  await page.getByTestId("booking-event-date-0").fill(kl(3));
  await page.getByTestId("booking-event-start-0").fill("18:00");
  await page.getByTestId("booking-event-end-0").fill("09:00");
  await expect(page.locator("main").getByRole("alert").filter({ hasText: "End time must be after" })).toBeVisible();
  await page.getByTestId("booking-save").click();
  await expect(page.getByTestId("booking-error")).toContainText(/Event 1: end time must be after the start time/);
  await expect(page.getByTestId("booking-title")).toHaveValue("Validation booking");
  await expect(page.getByTestId("booking-notes")).toHaveValue("keep me");
  await expect(page).toHaveURL(/\/bookings\/new$/);
  // equal times also rejected
  await page.getByTestId("booking-event-end-0").fill("18:00");
  await page.getByTestId("booking-save").click();
  await expect(page.getByTestId("booking-error")).toContainText(/end time must be after/i);
  // event with a label but no date is allowed (date optional)
  await page.getByTestId("booking-event-start-0").fill("");
  await page.getByTestId("booking-event-end-0").fill("");
  await page.getByTestId("booking-event-date-0").fill("");
  await page.getByTestId("booking-event-label-0").fill("TBC shoot");
  await page.getByTestId("booking-save").click();
  await page.waitForURL(/\/bookings\/\d+$/);
  await expect(page.getByTestId("booking-event-row-0")).toContainText("TBC shoot");
  await deleteBooking(page, Number(page.url().match(/(\d+)$/)![1]));
});

/** The status/category selects live in a collapsed "Filters" disclosure. */
async function openFilters(page: import("@playwright/test").Page) {
  const open = await page.getByTestId("booking-filters").evaluate((s) => (s.parentElement as HTMLDetailsElement).open);
  if (!open) await page.getByTestId("booking-filters").click();
  await expect(page.getByTestId("booking-filter-status")).toBeVisible();
}

test("booking list: search, status and category filters, empty state", async ({ page }) => {
  const tag = uid("Filt");
  const a = await createClient(page, { name: uid("FiltA"), name2: "", company: `Co${Date.now()}` });
  const b = await createClient(page, { name: uid("FiltB"), name2: "Second" });
  const id1 = await createBooking(page, { title: `${tag} alpha`, client: a.label, category: "Wedding Photography", status: "enquiry" });
  const id2 = await createBooking(page, { title: `${tag} beta`, client: b.label, category: "Corporate Events", status: "shot" });
  await page.goto("/bookings");
  await page.getByTestId("booking-search").fill(tag);
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page.getByTestId(`booking-card-${id1}`)).toBeVisible();
  await expect(page.getByTestId(`booking-card-${id2}`)).toBeVisible();
  // by client name, second name and company, case-insensitive
  await page.goto(`/bookings?q=${encodeURIComponent(a.name.toUpperCase())}`);
  await expect(page.getByTestId(`booking-card-${id1}`)).toBeVisible();
  await page.goto(`/bookings?q=${encodeURIComponent(b.name2)}`);
  await expect(page.getByTestId(`booking-card-${id2}`)).toBeVisible();
  await expect(page.getByTestId(`booking-card-${id1}`)).toHaveCount(0);
  await page.goto(`/bookings?q=${encodeURIComponent(a.company!)}`);
  await expect(page.getByTestId(`booking-card-${id1}`)).toBeVisible();
  // status filter through the UI
  await page.goto(`/bookings?q=${encodeURIComponent(tag)}`);
  await expect(page.getByTestId("booking-filter-status")).toBeHidden(); // collapsed by default
  await openFilters(page);
  await page.getByTestId("booking-filter-status").selectOption("shot");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByTestId(`booking-card-${id2}`)).toBeVisible();
  await expect(page.getByTestId(`booking-card-${id1}`)).toHaveCount(0);
  // an active filter keeps the disclosure open, says so in its label, and keeps its value
  await expect(page.getByTestId("booking-filters")).toContainText("(on)");
  await expect(page.getByTestId("booking-filter-status")).toBeVisible();
  await expect(page.getByTestId("booking-filter-status")).toHaveValue("shot");
  await expect(page.getByTestId("booking-search")).toHaveValue(tag);
  // category filter
  await page.getByTestId("booking-filter-status").selectOption("");
  await page.getByTestId("booking-filter-category").selectOption({ label: "Wedding Photography" });
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByTestId(`booking-card-${id1}`)).toBeVisible();
  await expect(page.getByTestId(`booking-card-${id2}`)).toHaveCount(0);
  // combined mismatch -> empty
  await openFilters(page);
  await page.getByTestId("booking-filter-status").selectOption("shot");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByTestId("bookings-empty")).toContainText("No bookings match");
  // Clear filters resets everything
  await page.getByTestId("booking-clear").click();
  await expect(page).toHaveURL(/\/bookings$/);
  await expect(page.getByTestId("booking-search")).toHaveValue("");
  // wildcard characters are literal
  await page.goto("/bookings?q=%25_%25");
  await expect(page.getByTestId("bookings-empty")).toBeVisible();
  await deleteBooking(page, id1);
  await deleteBooking(page, id2);
});

test("booking -> new invoice prefilled; financials n/m follow draft, sent, paid; quote not counted", async ({ page }) => {
  const c = await createClient(page, { name: uid("BkInv"), name2: "Pair" });
  const title = uid("Linked");
  const id = await createBooking(page, {
    title, client: c.label, category: "Wedding Photography",
    events: [{ label: "Ceremony", date: kl(12), start: "10:00", end: "12:00", venue: "St Mary" }, { label: "Dinner", date: kl(12), start: "19:00", end: "22:00", venue: "Hall B" }],
  });
  await page.getByTestId("booking-new-invoice").click();
  await expect(page).toHaveURL(new RegExp(`/invoices/new\\?booking=${id}$`));
  await hydrated(page);
  expect(await selectedText(page.getByTestId("doc-client"))).toBe(c.label);
  expect(await selectedText(page.getByTestId("doc-category"))).toBe("Wedding Photography");
  expect(await selectedText(page.getByTestId("doc-booking"))).toBe(title);
  await expect(page.getByTestId("doc-event-label-0")).toHaveValue("Ceremony");
  await expect(page.getByTestId("doc-event-venue-1")).toHaveValue("Hall B");
  await expect(page.getByTestId("doc-event-start-0")).toHaveValue("10:00");
  await expect(page.getByTestId("doc-terms")).not.toHaveValue("");
  await fillItem(page, 0, "Coverage", 1, 1000);
  const inv = await saveDoc(page);
  await expect(page.getByTestId("doc-booking-link")).toHaveText(`Booking: ${title}`);
  await expect(page.getByTestId("doc-create-booking")).toHaveCount(0);

  await page.getByTestId("doc-booking-link").click();
  await expect(page).toHaveURL(new RegExp(`/bookings/${id}$`));
  await expect(page.getByTestId("booking-documents")).toContainText(inv.number);
  // draft invoices are not counted as invoiced
  await expect(page.getByTestId("booking-invoiced")).toHaveText(fmt(0));
  await expect(page.getByTestId("booking-balance")).toHaveText(fmt(0));
  // send -> invoiced
  await page.goto(`/invoices/${inv.id}`);
  await markSent(page);
  await page.goto(`/bookings/${id}`);
  await expect(page.getByTestId("booking-invoiced")).toHaveText(fmt(1000));
  await expect(page.getByTestId("booking-paid")).toHaveText(fmt(0));
  await expect(page.getByTestId("booking-balance")).toHaveText(fmt(1000));
  // pay 400
  await page.goto(`/invoices/${inv.id}`);
  await recordPay(page, 400);
  await expect(page.getByTestId("payment-ok")).toBeVisible();
  await page.goto(`/bookings/${id}`);
  await expect(page.getByTestId("booking-paid")).toHaveText(fmt(400));
  await expect(page.getByTestId("booking-balance")).toHaveText(fmt(600));
  // list card shows invoiced / paid and balance
  await page.goto(`/bookings?q=${encodeURIComponent(title)}`);
  // (compact rows show only what is left to collect; invoiced / paid are on the booking page, checked above)
  await expect(page.getByTestId(`booking-card-${id}`)).toContainText(`${fmt(600)} to collect`);

  // quote for the booking: prefilled too, and never counted
  await page.goto(`/bookings/${id}`);
  await page.getByTestId("booking-new-quote").click();
  await expect(page).toHaveURL(new RegExp(`/quotes/new\\?booking=${id}$`));
  await hydrated(page);
  expect(await selectedText(page.getByTestId("doc-booking"))).toBe(title);
  expect(await selectedText(page.getByTestId("doc-client"))).toBe(c.label);
  await fillItem(page, 0, "Quote line", 1, 5000);
  const q = await saveDoc(page, "quote");
  await page.goto(`/bookings/${id}`);
  await expect(page.getByTestId("booking-documents")).toContainText(q.number);
  await expect(page.getByTestId("booking-invoiced")).toHaveText(fmt(1000));
  await expect(page.getByTestId("booking-balance")).toHaveText(fmt(600));
  await deleteDoc(page, "quote", q.id);
});

test("doc form: booking select lists bookings and can relink / unlink", async ({ page }) => {
  const c = await createClient(page, { name: uid("Relink"), name2: "" });
  const t1 = uid("RelinkA"), t2 = uid("RelinkB");
  const b1 = await createBooking(page, { title: t1, client: c.label });
  const b2 = await createBooking(page, { title: t2, client: c.label });
  await openNewDoc(page, "invoice", { client: c.label });
  await fillItem(page, 0, "x", 1, 10);
  await page.getByTestId("doc-booking").selectOption({ label: t1 });
  const inv = await saveDoc(page);
  await expect(page.getByTestId("doc-booking-link")).toContainText(t1);
  await page.getByTestId("doc-edit").click();
  await hydrated(page);
  await page.getByTestId("doc-booking").selectOption({ label: t2 });
  await page.getByTestId("doc-save").click();
  await page.waitForURL(new RegExp(`/invoices/${inv.id}$`));
  await expect(page.getByTestId("doc-booking-link")).toContainText(t2);
  await page.getByTestId("doc-edit").click();
  await hydrated(page);
  await page.getByTestId("doc-booking").selectOption("");
  await page.getByTestId("doc-save").click();
  await page.waitForURL(new RegExp(`/invoices/${inv.id}$`));
  await expect(page.getByTestId("doc-booking-link")).toHaveCount(0);
  await expect(page.getByTestId("doc-create-booking")).toBeVisible();
  await deleteDoc(page, "invoice", inv.id);
  await deleteBooking(page, b1);
  await deleteBooking(page, b2);
});

test("create booking from an invoice and from a quote", async ({ page }) => {
  const c = await createClient(page, { name: uid("FromInv"), name2: "Mate" });
  const inv = await quickInvoice(page, {
    client: c.label, category: "Corporate Events", rate: 500,
    events: [{ label: "Conference", date: kl(9), start: "09:00", end: "17:00", venue: "KLCC" }],
  });
  await expect(page.getByTestId("doc-booking-link")).toHaveCount(0);
  await page.getByTestId("doc-create-booking").click();
  await expect(page).toHaveURL(/\/bookings\/\d+$/);
  const bid = Number(page.url().match(/(\d+)$/)![1]);
  await expect(page.getByTestId("booking-title")).toHaveText(`${c.display} - Corporate Events`);
  await expect(page.getByTestId("booking-category")).toHaveText("Corporate Events");
  await expect(page.getByTestId("booking-client")).toContainText(c.display);
  await expect(page.getByTestId("booking-status")).toHaveText("Confirmed");
  await expect(page.getByTestId("booking-event-row-0")).toContainText("Conference");
  await expect(page.getByTestId("booking-event-row-0")).toContainText("KLCC");
  await expect(page.getByTestId("booking-documents")).toContainText(inv.number);
  await page.goto(`/invoices/${inv.id}`);
  await expect(page.getByTestId("doc-booking-link")).toBeVisible();
  await expect(page.getByTestId("doc-create-booking")).toHaveCount(0);

  // quote
  await openNewDoc(page, "quote", { client: c.label, category: "Award Ceremony" });
  await fillItem(page, 0, "Awards", 1, 900);
  const q = await saveDoc(page, "quote");
  await page.getByTestId("doc-create-booking").click();
  await expect(page).toHaveURL(/\/bookings\/\d+$/);
  const bid2 = Number(page.url().match(/(\d+)$/)![1]);
  expect(bid2).not.toBe(bid);
  await expect(page.getByTestId("booking-title")).toHaveText(`${c.display} - Award Ceremony`);
  await expect(page.getByTestId("booking-documents")).toContainText(q.number);
  await page.goto(`/quotes/${q.id}`);
  await expect(page.getByTestId("doc-booking-link")).toBeVisible();
  await expect(page.getByTestId("doc-create-booking")).toHaveCount(0);

  // deleting a booking keeps the documents and re-offers "create booking"
  await deleteBooking(page, bid2);
  await page.goto(`/quotes/${q.id}`);
  await expect(page.getByTestId("doc-number")).toHaveText(q.number);
  await expect(page.getByTestId("doc-booking-link")).toHaveCount(0);
  await expect(page.getByTestId("doc-create-booking")).toBeVisible();
  await deleteDoc(page, "quote", q.id);
  await deleteBooking(page, bid);
  await page.goto(`/invoices/${inv.id}`);
  await expect(page.getByTestId("doc-number")).toHaveText(inv.number);
  await deleteDoc(page, "invoice", inv.id);
});

test("quote convert: creates a booking when none, keeps the existing one otherwise", async ({ page }) => {
  const c = await createClient(page, { name: uid("Conv"), name2: "" });
  // (a) quote without booking
  await openNewDoc(page, "quote", { client: c.label, category: "Wedding Photography" });
  await fillItem(page, 0, "Convert me", 1, 700);
  const q1 = await saveDoc(page, "quote");
  await page.getByTestId("quote-convert").click();
  await expect(page).toHaveURL(/\/invoices\/\d+\/edit$/);
  await hydrated(page);
  const inv1 = Number(page.url().match(/invoices\/(\d+)\/edit/)![1]);
  const sel = await selectedText(page.getByTestId("doc-booking"));
  expect(sel).not.toBe("No booking");
  expect(sel).toContain(c.display);
  await page.goto(`/quotes/${q1.id}`);
  const href1 = await page.getByTestId("doc-booking-link").getAttribute("href");
  expect(href1).toMatch(/^\/bookings\/\d+$/);
  await page.goto(`/invoices/${inv1}`);
  expect(await page.getByTestId("doc-booking-link").getAttribute("href")).toBe(href1);

  // (b) quote that already has a booking keeps it (no second booking)
  const bid = await createBooking(page, { title: uid("ConvKeep"), client: c.label });
  await page.goto(`/bookings/${bid}`);
  await page.getByTestId("booking-new-quote").click();
  await hydrated(page);
  await fillItem(page, 0, "Keep booking", 1, 300);
  const q2 = await saveDoc(page, "quote");
  await page.getByTestId("quote-convert").click();
  await expect(page).toHaveURL(/\/invoices\/\d+\/edit$/);
  const inv2 = Number(page.url().match(/invoices\/(\d+)\/edit/)![1]);
  await page.goto(`/invoices/${inv2}`);
  expect(await page.getByTestId("doc-booking-link").getAttribute("href")).toBe(`/bookings/${bid}`);
  await page.goto(`/quotes/${q2.id}`);
  expect(await page.getByTestId("doc-booking-link").getAttribute("href")).toBe(`/bookings/${bid}`);
  await page.goto(`/bookings/${bid}`);
  await expect(page.getByTestId("booking-documents").locator("li")).toHaveCount(2);
  await deleteDoc(page, "invoice", inv2);
});

test("booking: unknown id 404; filter by unknown status ignored", async ({ page }) => {
  expect((await page.goto("/bookings/99999999"))?.status()).toBe(404);
  await page.goto("/bookings?status=bogus");
  await expect(page.getByRole("heading", { name: "Bookings" })).toBeVisible();
});
