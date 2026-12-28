/* eslint-disable @typescript-eslint/no-explicit-any */
import { test, expect, type Page } from "@playwright/test";
import { uid } from "./helpers";
import { sql } from "./dbx";
import { fmt, kl, parseRm, recordPay } from "./docs";
import { connectGoogle, fake, wipeGoogleRows } from "./google-util";
import { findUrl, openUpdate } from "./gigs-util";

// Redesign v2 step 4: Freelance stages, the four-field new job, Done / Photos given / Paid, invoicing from the list.
const TAG = uid("FJ").replace(" ", "");

async function cleanup() {
  const gigs = "select id from freelance_gigs where name like $1 or owner_name ilike $1";
  await sql(`delete from expenses where gig_id in (${gigs})`, [`${TAG}%`]);
  await sql(`delete from documents where gig_id in (${gigs}) or client_id in (select id from clients where name ilike $1)`, [`${TAG}%`]);
  await sql("delete from calendar_links where gig_id in (select id from freelance_gigs where name like $1 or owner_name ilike $1)", [`${TAG}%`]);
  await sql("delete from freelance_gigs where name like $1 or owner_name ilike $1", [`${TAG}%`]);
  await sql("delete from clients where name ilike $1", [`${TAG}%`]);
}
test.beforeAll(cleanup);
test.afterAll(cleanup);

type Seed = { date?: string | null; done?: boolean; doneAt?: string | null; photos?: boolean; paid?: boolean; paidDate?: string | null; owner?: string; clientId?: number | null; amount?: number; location?: string };
async function seed(name: string, o: Seed = {}) {
  const [r] = await sql<{ id: number }>(
    `insert into freelance_gigs (name, shoot_date, done, done_at, photos_handover, paid, paid_date, owner_name, client_id, payment_amount, location)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id`,
    [name, o.date === undefined ? kl(-3) : o.date, !!o.done, o.doneAt ?? null, o.photos ? "Complete" : "Incomplete", !!o.paid, o.paidDate ?? null,
      o.owner ?? "", o.clientId ?? null, o.amount ?? 100, o.location ?? ""]);
  return r.id;
}
async function client(name: string) {
  const [r] = await sql<{ id: number }>("insert into clients (name, kind) values ($1,'freelance') returning id", [name]);
  return r.id;
}
/** The whole row, so a tap that touches any other column shows up. */
const row = async (id: number) => (await sql<{ j: Record<string, any> }>("select to_jsonb(g) j from freelance_gigs g where id = $1", [id]))[0].j;
const changed = (a: Record<string, any>, b: Record<string, any>) => Object.keys(a).filter((k) => k !== "updated_at" && JSON.stringify(a[k]) !== JSON.stringify(b[k])).sort();
const same = async (id: number, before: Record<string, any>) => expect.poll(async () => changed(before, await row(id))).toEqual([]);

const listIds = async (page: Page) =>
  (await page.locator('[data-testid="job-list"] [data-testid^="gig-card-"]').evaluateAll((els) => els.map((e) => Number(e.getAttribute("data-testid")!.slice(9)))));
const find = (name: string, qs = "") => findUrl(name, qs);
const ready = (page: Page, testid: string) => page.waitForFunction((t) => {
  const el = document.querySelector(`[data-testid="${t}"]`);
  return !!el && Object.keys(el).some((k) => k.startsWith("__reactProps"));
}, testid);
async function openList(page: Page, url: string, id: number) {
  await page.goto(url);
  await ready(page, `gig-done-${id}`);
}

/* ------------------------------------------------------------ stages ------------------------------------------------ */

test("stage rules, tab counts and each tab's order", async ({ page }) => {
  const t = `${TAG} stage`;
  const up = {
    undated: await seed(`${t} undated`, { date: null }),
    later: await seed(`${t} later`, { date: kl(20) }),
    today: await seed(`${t} today`, { date: kl(0) }), // today is not past
    futurePaidPhotos: await seed(`${t} future paid`, { date: kl(5), paid: true, photos: true }), // not shot, not done
  };
  const wait = {
    pastNothing: await seed(`${t} past nothing`, { date: kl(-10) }),
    pastOwesPhotos: await seed(`${t} past photos`, { date: kl(-5), paid: true }),
    pastUnpaid: await seed(`${t} past unpaid`, { date: kl(-1), photos: true }),
    doneFuture: await seed(`${t} done future`, { date: kl(3), done: true }),
  };
  const comp = {
    pastNotTicked: await seed(`${t} complete not ticked`, { date: kl(-8), paid: true, photos: true }), // done = false
    ticked: await seed(`${t} complete ticked`, { date: kl(-2), paid: true, photos: true, done: true }),
    todayDone: await seed(`${t} complete today`, { date: kl(0), paid: true, photos: true, done: true }),
  };
  const q = encodeURIComponent(t);
  await page.goto(`/freelance?q=${q}&tab=upcoming`);
  for (const [tab, label, n] of [["upcoming", "Upcoming", 4], ["waiting", "Waiting", 4], ["completed", "Completed", 3]] as const)
    await expect(page.getByTestId(`freelance-tab-${tab}`)).toHaveText(new RegExp(`^${label}\\s*${n}$`));
  expect(await listIds(page)).toEqual([up.today, up.futurePaidPhotos, up.later, up.undated]); // soonest first, undated last
  await page.getByTestId("freelance-tab-waiting").click();
  await expect(page.getByTestId("freelance-tab-waiting")).toHaveAttribute("aria-current", "page");
  await expect.poll(() => listIds(page)).toEqual([wait.pastNothing, wait.pastOwesPhotos, wait.pastUnpaid, wait.doneFuture]); // oldest first
  await page.getByTestId("freelance-tab-completed").click();
  await expect.poll(() => listIds(page)).toEqual([comp.todayDone, comp.ticked, comp.pastNotTicked]); // newest first
  expect((await row(comp.pastNotTicked)).done).toBe(false);

  // the default tab (no filter) is Upcoming and never holds a past job
  await page.goto("/freelance");
  await expect(page.getByTestId("freelance-tab-upcoming")).toHaveAttribute("aria-current", "page");
  const shown = await listIds(page);
  for (const id of Object.values(up)) expect(shown).toContain(id);
  for (const id of [...Object.values(wait), ...Object.values(comp)]) expect(shown).not.toContain(id);
  await cleanup();
});

test("old ?status= links open the matching tab or filter", async ({ page }) => {
  const t = `${TAG} old`;
  const up = await seed(`${t} up`, { date: kl(9) });
  const wait = await seed(`${t} wait`);
  const paid = await seed(`${t} paid`, { paid: true, photos: true });
  const q = encodeURIComponent(t);
  for (const [status, tab, ids] of [["Upcoming", "upcoming", [up]], ["To+invoice", "waiting", [wait]], ["Awaiting+payment", "waiting", [wait]]] as const) {
    await page.goto(`/freelance?status=${status}&q=${q}`);
    await expect(page.getByTestId(`freelance-tab-${tab}`)).toHaveAttribute("aria-current", "page");
    expect(await listIds(page), status).toEqual(ids);
  }
  await page.goto(`/freelance?status=Paid&q=${q}`);
  expect(await listIds(page)).toEqual([paid]);
  await page.goto(`/jobs?kind=freelance&status=To+invoice&q=${q}`);
  await expect(page).toHaveURL(/\/freelance\?/);
  expect(await listIds(page)).toEqual([wait]);
  await page.goto(`/freelance?status=junk`);
  await expect(page.getByTestId("freelance-tab-upcoming")).toHaveAttribute("aria-current", "page");
  await cleanup();
});

test("empty tabs say what is missing and offer the next step", async ({ page }) => {
  await sql("alter table freelance_gigs rename to freelance_gigs_hold");
  try {
    await sql("create table freelance_gigs (like freelance_gigs_hold including all)");
    await page.goto("/freelance?tab=upcoming");
    await expect(page.getByTestId("jobs-empty")).toContainText("No jobs yet.");
    await seed(`${TAG} only`, { date: kl(2) });
    for (const [tab, text] of [["waiting", "Nothing is waiting on photos or payment."], ["completed", "No completed jobs yet."]] as const) {
      await page.goto(`/freelance?tab=${tab}`);
      await expect(page.getByTestId("jobs-empty")).toContainText(text);
      await expect(page.getByTestId("jobs-empty").getByRole("link", { name: "Add a job" })).toHaveAttribute("href", "/freelance/new");
    }
    await sql("update freelance_gigs set shoot_date = $1", [kl(-2)]);
    await page.goto("/freelance");
    await expect(page.getByTestId("jobs-empty")).toContainText("No upcoming jobs.");
  } finally {
    const [t] = await sql<{ held: string | null }>("select to_regclass('freelance_gigs_hold')::text held");
    if (t.held) {
      await sql("drop table if exists freelance_gigs");
      await sql("alter table freelance_gigs_hold rename to freelance_gigs");
    }
  }
});

/* ------------------------------------------------------------ four-field new job ------------------------------------ */

type Quick = { date: string; location?: string; who: string; amount: string };
async function fillQuick(page: Page, v: Quick) {
  await ready(page, "gig-owner");
  await page.getByTestId("gig-date").fill(v.date);
  if (v.location !== undefined) await page.getByTestId("gig-location").fill(v.location);
  await page.getByTestId("gig-owner").fill(v.who);
  await page.getByTestId("gig-amount").fill(v.amount);
}
const clientsLike = (name: string) => sql<{ id: number; name: string; kind: string }>("select id, name, kind from clients where lower(name) = lower($1)", [name]);
const gigsBy = (who: string) => sql<any>("select *, shoot_date::text shoot_date from freelance_gigs where lower(owner_name) = lower($1) order by id", [who]);

test("one button, four fields, Save: job, one freelance client, Upcoming, toast 'Saved'", async ({ page }) => {
  await wipeGoogleRows();
  const who = `${TAG} Sai Foto`;
  await page.goto("/freelance");
  await page.getByTestId("job-new").click(); // tap 1
  const sheet = page.getByTestId("form-sheet");
  await expect(sheet).toBeVisible();
  for (const t of ["gig-date", "gig-location", "gig-owner", "gig-amount"]) await expect(sheet.getByTestId(t)).toBeVisible();
  for (const t of ["gig-client", "gig-new-client", "gig-paid"]) await expect(sheet.getByTestId(t)).toHaveCount(0);
  for (const t of ["gig-name", "gig-role", "gig-notes", "gig-contact", "gig-end-time"]) await expect(sheet.getByTestId(t)).toBeHidden();
  await fillQuick(page, { date: kl(30), location: "Loon Sing Hall", who, amount: "700" });
  await page.getByTestId("gig-save").click(); // tap 2
  await expect(page.getByTestId("toast")).toHaveText("Saved");
  await expect(page).toHaveURL(/\/freelance$/);
  await expect(sheet).toHaveCount(0);
  const [c] = await clientsLike(who);
  expect(c.kind).toBe("freelance");
  const [g] = await gigsBy(who);
  expect(g).toMatchObject({ name: `${who} · Loon Sing Hall`, client_id: c.id, shoot_date: kl(30), location: "Loon Sing Hall", payment_amount: "700.00", paid: false, done: false, photos_handover: "Incomplete", shooter_role: "Main" });
  await expect(page.getByTestId(`gig-card-${g.id}`)).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("toast")).toHaveCount(0); // a refresh stays quiet

  // same name in other capitals reuses the client
  await page.goto("/freelance/new");
  await fillQuick(page, { date: kl(31), who: who.toUpperCase(), amount: "1" });
  await page.getByTestId("gig-save").click();
  await expect(page.getByTestId("toast")).toContainText("Saved");
  expect((await clientsLike(who)).length).toBe(1);
  const all = await gigsBy(who);
  expect(all.map((x) => x.client_id)).toEqual([c.id, c.id]);
});

test("an invalid new job creates neither a job nor a client", async ({ page }) => {
  const who = `${TAG} Invalid Co`;
  await page.goto("/freelance/new");
  await ready(page, "gig-owner");
  await page.getByTestId("gig-save").click();
  for (const m of ["Pick the shoot date", "Enter who hired you", "Enter an amount like 800 or 800.50"]) await expect(page.getByRole("alert").filter({ hasText: m })).toBeVisible();
  await expect(page.getByTestId("gig-date")).toBeFocused();
  await fillQuick(page, { date: kl(4), who, amount: "abc" });
  await page.getByTestId("gig-save").click();
  await expect(page.getByRole("alert").filter({ hasText: "Enter an amount" })).toBeVisible();
  // passes the browser checks, rejected by the server
  await page.getByTestId("gig-amount").fill("10");
  await page.getByTestId("gig-start-time").fill("15:00");
  await page.getByTestId("gig-more").click();
  await page.getByTestId("gig-end-time").fill("09:00");
  await page.getByTestId("gig-save").click();
  await expect(page.getByTestId("gig-error")).toContainText("End time must be after");
  await expect(page.getByTestId("gig-owner")).toHaveValue(who);
  expect(await clientsLike(who)).toEqual([]);
  expect(await gigsBy(who)).toEqual([]);
});

test("a past date lands on Waiting", async ({ page }) => {
  const who = `${TAG} Past Co`;
  await page.goto("/freelance/new");
  await fillQuick(page, { date: kl(-6), who, amount: "50" });
  await page.getByTestId("gig-save").click();
  await expect(page.getByTestId("toast")).toContainText("Saved");
  await expect(page).toHaveURL(/\/freelance\?tab=waiting$/);
  const [g] = await gigsBy(who);
  expect(g.done).toBe(false);
  await expect(page.getByTestId("freelance-tab-waiting")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId(`gig-card-${g.id}`)).toBeVisible();
  await page.goto("/freelance");
  await expect(page.getByTestId("job-new")).toBeVisible();
  await expect(page.getByTestId(`gig-card-${g.id}`)).toHaveCount(0);
});

test("clash warning on a taken date never blocks saving", async ({ page }) => {
  const who = `${TAG} Clash Co`, date = kl(45);
  await seed(`${TAG} already there`, { date });
  await page.goto("/freelance/new");
  await fillQuick(page, { date, who, amount: "20" });
  await expect(page.getByTestId("clash-warning")).toContainText("already have");
  await expect(page.getByTestId("clash-warning")).toContainText(`${TAG} already there`);
  await page.getByTestId("gig-save").click();
  await expect(page.getByTestId("toast")).toContainText("Saved");
  expect((await gigsBy(who)).length).toBe(1);
});

test("a save that fails shows an error and keeps what was typed", async ({ page }) => {
  const who = `${TAG} Offline Save`;
  await page.goto("/freelance/new");
  await fillQuick(page, { date: kl(7), location: "Klang", who, amount: "75" });
  await page.route("**/*", (r) => (r.request().method() === "POST" ? r.abort() : r.continue()));
  await page.getByTestId("gig-save").click();
  await expect(page.getByRole("alert").filter({ hasText: /./ }).or(page.getByRole("heading", { name: /couldn.t load/i })).first()).toBeVisible();
  await expect(page.getByTestId("gig-owner"), "the form and what was typed are still there").toHaveValue(who);
  await expect(page.getByTestId("gig-location")).toHaveValue("Klang");
  expect(await gigsBy(who)).toEqual([]);
});

test("connected: Save sends the event to Google and says so", async ({ page }) => {
  const who = `${TAG} Cal Co`;
  await fake.reset();
  await wipeGoogleRows();
  try {
    await connectGoogle(page);
    await fake.clearLog();
    await page.goto("/freelance/new");
    await fillQuick(page, { date: kl(50), location: "Nilai", who, amount: "900" });
    await page.getByTestId("gig-save").click();
    await expect(page.getByTestId("toast")).toHaveText("Saved and added to your calendar");
    await expect(page).not.toHaveURL(/saved=/);
    const events = await fake.events();
    expect(events.length).toBe(1);
    expect(events[0]).toMatchObject({ colorId: "5", location: "Nilai" });
    expect(events[0].summary).toContain(who);
    expect(events[0].start.dateTime ?? events[0].start.date).toContain(kl(50));
    expect((await fake.writes("POST")).length).toBe(1);

    await fake.config({ failWrites: true });
    await page.goto("/freelance/new");
    await fillQuick(page, { date: kl(51), who, amount: "1" });
    await page.getByTestId("gig-save").click();
    await expect(page.getByTestId("calendar-fail")).toContainText("Saved, but the calendar entry failed");
    await expect(page.getByTestId("toast")).toHaveText("Saved");
    expect((await gigsBy(who)).length).toBe(2);
  } finally {
    await fake.reset();
    await wipeGoogleRows();
  }
});

/* ------------------------------------------------------------ toggles ----------------------------------------------- */

const COLS = { done: ["done", "done_at"], photos: ["photos_handover"], paid: ["paid", "paid_date"] } as const;
type Key = keyof typeof COLS;
const ORDERS: Key[][] = [["done", "photos", "paid"], ["done", "paid", "photos"], ["photos", "done", "paid"], ["photos", "paid", "done"], ["paid", "done", "photos"], ["paid", "photos", "done"]];

test("Done, Photos given, Paid in any order: one tap each, only their own columns", async ({ page }) => {
  test.setTimeout(180_000);
  for (const order of ORDERS) {
    const name = `${TAG} order ${order.join("-")}`;
    const id = await seed(name, { date: kl(12) }); // not shot yet
    await openList(page, find(name), id);
    await openUpdate(page, id); // not shot yet, so the buttons are folded
    for (const key of order) {
      const before = await row(id);
      const btn = page.getByTestId(`gig-${key}-${id}`);
      await expect(btn).toHaveAttribute("aria-pressed", "false");
      await btn.click();
      await expect(btn).toHaveAttribute("aria-pressed", "true");
      await expect.poll(async () => changed(before, await row(id)), `${order}: ${key}`).toEqual([...COLS[key]].sort());
      await expect(btn).toBeEnabled();
    }
    expect(await row(id)).toMatchObject({ done: true, done_at: kl(0), photos_handover: "Complete", paid: true, paid_date: kl(0) });
    await expect(page.getByTestId("toast")).toContainText("Moved to Completed.");
    await expect(page.getByTestId(`job-status-g${id}`)).toHaveText("Completed");
    await page.reload();
    for (const key of order) await expect(page.getByTestId(`gig-${key}-${id}`)).toHaveAttribute("aria-pressed", "true");
  }
});

test("Undo puts back the exact previous row, for turning on and for turning off", async ({ page }) => {
  test.setTimeout(120_000);
  const states: [string, Seed, Key[]][] = [
    ["blank", {}, ["done", "photos", "paid"]],
    ["set", { done: true, doneAt: "2020-01-05", photos: true, paid: true, paidDate: "2020-01-09" }, ["done", "photos", "paid"]],
    ["legacy paid without a date", { paid: true }, ["paid"]],
    ["done without a date", { done: true }, ["done"]],
  ];
  for (const [label, o, keys] of states) {
    const name = `${TAG} undo ${label}`;
    const id = await seed(name, o);
    await openList(page, find(name), id);
    for (const key of keys) {
      const before = await row(id);
      const btn = page.getByTestId(`gig-${key}-${id}`);
      const was = (await btn.getAttribute("aria-pressed"))!;
      await btn.click();
      await expect.poll(async () => changed(before, await row(id)).length, `${label} ${key}`).toBeGreaterThan(0);
      await page.getByTestId("toast-undo").click();
      await same(id, before);
      await expect(btn).toHaveAttribute("aria-pressed", was);
      await expect(page.getByTestId("toast")).toHaveCount(0);
    }
  }
});

test("a tap that moves the job leaves the tab, says where it went, Undo brings it back; toast goes after 5s", async ({ page }) => {
  const name = `${TAG} moves`;
  const id = await seed(name, { date: kl(2) });
  await openList(page, "/freelance", id);
  await openUpdate(page, id);
  await page.getByTestId(`gig-done-${id}`).click();
  await expect(page.getByTestId("toast")).toContainText("Marked done. Moved to Waiting.");
  await expect(page.getByTestId(`gig-card-${id}`)).toHaveCount(0);
  await page.getByTestId("toast-undo").click(); // still works after the row has gone
  await expect(page.getByTestId(`gig-card-${id}`)).toBeVisible();
  expect(await row(id)).toMatchObject({ done: false, done_at: null });

  await openUpdate(page, id); // back before its shoot day: folded again
  await page.getByTestId(`gig-photos-${id}`).click();
  const t0 = Date.now();
  await expect(page.getByTestId("toast")).toBeVisible();
  await page.mouse.move(0, 0);
  await page.waitForTimeout(3500);
  await expect(page.getByTestId("toast")).toBeVisible();
  await expect(page.getByTestId("toast")).toHaveCount(0, { timeout: 5000 });
  expect(Date.now() - t0).toBeGreaterThanOrEqual(4500);
});

test("paid date: tap the date to change it; only paid_date moves, Undo restores it", async ({ page }) => {
  const name = `${TAG} paid date`;
  const id = await seed(name);
  await openList(page, find(name), id);
  await page.getByTestId(`gig-paid-${id}`).click();
  await expect.poll(async () => (await row(id)).paid_date).toBe(kl(0));
  const before = await row(id);
  await page.getByTestId(`gig-paiddate-${id}-edit`).click();
  const input = page.getByTestId(`gig-paiddate-${id}`);
  await expect(input).toHaveAttribute("max", kl(0));
  await input.fill(kl(-4));
  await expect.poll(async () => changed(before, await row(id))).toEqual(["paid_date"]);
  expect((await row(id)).paid_date).toBe(kl(-4));
  await expect(page.getByTestId("toast")).toContainText("Paid date changed.");
  await page.getByTestId("toast-undo").click();
  await same(id, before);
  await page.reload();
  await expect(page.getByTestId(`gig-paid-${id}`)).toHaveAttribute("aria-pressed", "true");
});

test("when saving fails the button goes back and an error shows", async ({ page }) => {
  const name = `${TAG} offline`;
  const id = await seed(name);
  await openList(page, find(name), id);
  const before = await row(id);
  await page.route("**/*", (r) => (r.request().method() === "POST" ? r.abort() : r.continue()));
  for (const key of ["done", "photos", "paid"] as const) {
    const btn = page.getByTestId(`gig-${key}-${id}`);
    await btn.click();
    await expect(page.getByTestId("toast")).toContainText("Couldn't save that. Nothing was changed.");
    await expect(btn).toHaveAttribute("aria-pressed", "false");
    await expect(btn).toBeEnabled();
    await expect(page.getByTestId("toast-undo")).toHaveCount(0);
  }
  await same(id, before);
  // the invoice sheet reports a failure too
  await page.unroute("**/*");
  const owned = await seed(`${TAG} offline inv`, { owner: `${TAG} Offline Studio` });
  await openList(page, find(`${TAG} offline inv`), owned);
  await page.getByTestId("gig-create-invoice").first().click();
  await page.route("**/*", (r) => (r.request().method() === "POST" ? r.abort() : r.continue()));
  await page.getByTestId("invoice-create").click();
  await expect(page.getByTestId("invoice-error")).toContainText("Couldn't create the invoice");
  expect(await sql("select 1 from documents where gig_id = $1", [owned])).toEqual([]);
});

/* ------------------------------------------------------------ invoicing --------------------------------------------- */

const docsFor = (id: number) => sql<{ id: number; status: string; client_id: number; number: string }>("select id, status, client_id, number from documents where gig_id = $1 and doc_type = 'invoice' order by id", [id]);

test("Invoice on the card: two taps, the draft matches the preview, expense included", async ({ page }) => {
  const who = `${TAG} Preview Studio`;
  const cid = await client(who);
  const name = `${TAG} preview`;
  const id = await seed(name, { owner: who, clientId: cid, amount: 800, location: "Penang" });
  await sql("insert into expenses (amount, spent_date, vendor, category, reimbursable, gig_id) values (12.5, $1, 'Toll', 'Travel', true, $2), (40, $1, 'Petrol', 'Travel', false, $2)", [kl(-3), id]);
  await openList(page, find(name), id);
  await page.getByTestId("gig-create-invoice").first().click(); // tap 1
  const sheet = page.getByTestId("invoice-sheet");
  const lines = await sheet.getByTestId("invoice-lines").locator("li").evaluateAll((els) => els.map((e) => [...e.children].map((c) => c.textContent!)));
  await expect(sheet.getByTestId("invoice-total")).toHaveText(fmt(812.5));
  await expect(sheet).toContainText(who);
  await expect(sheet).toContainText("Penang");
  await page.getByTestId("invoice-create").dblclick(); // tap 2; a double tap makes one invoice
  await expect(sheet.getByTestId("sheet-gig-view-invoice")).toBeVisible();
  const docs = await docsFor(id);
  expect(docs.length).toBe(1);
  expect(docs[0]).toMatchObject({ status: "draft", client_id: cid });
  const items = await sql<{ description: string; rate: string; qty: string }>("select description, rate, qty from document_items where document_id = $1 order by position", [docs[0].id]);
  expect(items.map((i) => [i.description, fmt(Number(i.rate) * Number(i.qty))])).toEqual(lines);
  await page.getByTestId("invoice-sheet-close").click();
  await expect(page.getByTestId(`gig-card-${id}`)).toContainText("Invoice: Draft");
  await expect(page.getByTestId("gig-view-invoice").first()).toContainText(docs[0].number);
});

test("a job without a client gets one from who hired me", async ({ page }) => {
  const who = `${TAG} Fresh Agency`;
  const name = `${TAG} fresh`;
  const id = await seed(name, { owner: who });
  await openList(page, find(name), id);
  await page.getByTestId("gig-create-invoice").first().click();
  await page.getByTestId("invoice-create").click();
  await expect(page.getByTestId("sheet-gig-view-invoice")).toBeVisible();
  const cs = await clientsLike(who);
  expect(cs.map((c) => c.kind)).toEqual(["freelance"]);
  expect((await row(id)).client_id).toBe(cs[0].id);
  expect((await docsFor(id))[0].client_id).toBe(cs[0].id);
});

test("Invoice all: one draft per shot unpaid job; paid and future jobs skipped; a double tap adds nothing", async ({ page }) => {
  const who = `${TAG} Bulk Studio`;
  const a = await seed(`${TAG} bulk a`, { owner: who, date: kl(-9) });
  const b = await seed(`${TAG} bulk b`, { owner: who.toUpperCase(), date: kl(-8) });
  const c = await seed(`${TAG} bulk c`, { owner: who, date: kl(-7) });
  const paid = await seed(`${TAG} bulk paid`, { owner: who, paid: true });
  const future = await seed(`${TAG} bulk future`, { owner: who, date: kl(8) });
  await page.goto("/freelance?tab=waiting");
  const btn = page.locator('[data-testid^="invoice-all-"]').filter({ hasText: new RegExp(`Invoice all 3 for ${who}`, "i") });
  await expect(btn).toContainText(fmt(300));
  await ready(page, `gig-done-${a}`);
  await btn.click();
  await expect(page.getByTestId("invoice-all-sheet").locator("li")).toHaveCount(3);
  await page.getByTestId("invoice-all-confirm").dblclick();
  await expect(page.getByTestId("toast")).toContainText("Created 3 draft invoices.");
  for (const id of [a, b, c]) expect((await docsFor(id)).map((d) => d.status)).toEqual(["draft"]);
  for (const id of [paid, future]) expect(await docsFor(id)).toEqual([]);
  expect((await clientsLike(who)).length).toBe(1);
  await expect(btn).toHaveCount(0);
});

test("Invoice all re-checks each job: one paid meanwhile is skipped and named", async ({ page }) => {
  const who = `${TAG} Stale Studio`;
  const ids = [await seed(`${TAG} stale 1`, { owner: who }), await seed(`${TAG} stale 2`, { owner: who }), await seed(`${TAG} stale 3`, { owner: who })];
  await page.goto("/freelance?tab=waiting");
  await ready(page, `gig-done-${ids[0]}`);
  await page.locator('[data-testid^="invoice-all-"]').filter({ hasText: who }).click();
  await sql("update freelance_gigs set paid = true where id = $1", [ids[1]]);
  await page.getByTestId("invoice-all-confirm").click();
  await expect(page.getByTestId("invoice-all-failed")).toContainText("Created 2 of 3");
  await expect(page.getByTestId("invoice-all-failed")).toContainText(`${TAG} stale 2: already paid`);
  expect((await docsFor(ids[1])).length).toBe(0);
});

test("Paid on a job with a sent invoice records one payment; Undo removes only that one; earnings count once", async ({ page }) => {
  const who = `${TAG} Sent Studio`;
  const name = `${TAG} sent`;
  const id = await seed(name, { owner: who, amount: 800 });
  const received = async () => { await page.goto("/earnings"); return parseRm(await page.getByTestId("earnings-received").innerText()); };
  await openList(page, find(name), id);
  await page.getByTestId("gig-create-invoice").first().click();
  await page.getByTestId("invoice-create").click();
  await expect(page.getByTestId("sheet-gig-view-invoice")).toBeVisible();
  const [doc] = await docsFor(id);
  const base = await received();
  await page.goto(`/invoices/${doc.id}`);
  await page.getByTestId("doc-mark-sent").click();
  await expect(page.getByTestId("doc-status")).not.toHaveText("Draft");
  await recordPay(page, 300);
  await expect(page.getByTestId("doc-paid")).toHaveText(fmt(300));
  const pays = () => sql<{ id: number; amount: string; deleted: boolean }>("select id, amount, deleted_at is not null deleted from payments where document_id = $1 order by id", [doc.id]);
  expect(await received()).toBeCloseTo(base + 300, 2);

  await openList(page, find(name), id);
  const before = await row(id);
  await page.getByTestId(`gig-paid-${id}`).click(); // one tap
  await expect(page.getByTestId("toast")).toContainText(`Payment recorded on ${doc.number}.`);
  expect((await pays()).map((p) => [Number(p.amount), p.deleted])).toEqual([[300, false], [500, false]]);
  expect(await row(id)).toMatchObject({ paid: true, paid_date: kl(0) });
  await page.getByTestId("toast-undo").click();
  await expect.poll(async () => (await pays()).map((p) => [Number(p.amount), p.deleted])).toEqual([[300, false], [500, true]]);
  await same(id, before);
  await expect(page.getByTestId(`gig-paid-${id}`)).toHaveAttribute("aria-pressed", "false");
  expect(await received()).toBeCloseTo(base + 300, 2);

  await openList(page, find(name), id);
  await page.getByTestId(`gig-paid-${id}`).click();
  await expect.poll(async () => (await row(id)).paid).toBe(true);
  expect(await received()).toBeCloseTo(base + 800, 2); // 800 once, not 800 + the job's own amount
  await page.goto(find(name));
  // once settled, the button opens the invoice instead of un-ticking
  await expect(page.getByTestId(`gig-paid-${id}`)).toHaveAttribute("href", `/invoices/${doc.id}`);
});

/* ------------------------------------------------------------ desktop, job page, delete ----------------------------- */

test("desktop: list beside detail, a tap in the detail updates the list; phone: page with a back link", async ({ page }) => {
  const name = `${TAG} split`;
  const id = await seed(name);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`/freelance/${id}`);
  await ready(page, `detail-gig-done-${id}`);
  await expect(page.getByTestId("split-list")).toBeVisible();
  await expect(page.getByTestId("split-detail")).toBeVisible();
  await expect(page.getByTestId("freelance-back")).toBeHidden();
  await expect(page.getByTestId(`gig-card-${id}`)).toHaveAttribute("aria-current", "true");
  for (const key of ["done", "photos", "paid"] as const) {
    await page.getByTestId(`detail-gig-${key}-${id}`).click();
    await expect(page.getByTestId(`gig-${key}-${id}`)).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId(`detail-gig-${key}-${id}`)).toBeEnabled();
  }
  await expect(page.getByTestId("detail-stage")).toHaveText("Completed");

  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`/freelance/${id}`);
  await expect(page.getByTestId("gig-detail")).toBeVisible();
  await expect(page.getByTestId("split-list")).toBeHidden();
  await page.getByTestId("freelance-back").click();
  await expect(page).toHaveURL(/\/freelance$/);
  await expect(page.getByTestId("split-list")).toBeVisible();
});

test("Rows view at 1280 scrolls inside itself only and its buttons work", async ({ page }) => {
  const name = `${TAG} rows ${"W".repeat(60)}`;
  const id = await seed(name, { owner: `${TAG} ${"O".repeat(60)}`, location: "L".repeat(80), amount: 123456789.99 });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(find(name));
  await page.getByTestId("freelance-view-rows").click();
  const table = page.getByTestId("job-table");
  await expect(table).toBeVisible();
  await expect(page.getByTestId("job-list")).toBeHidden();
  const m = await table.evaluate((e) => ({ right: e.getBoundingClientRect().right, ox: getComputedStyle(e).overflowX, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  expect(m.sw).toBeLessThanOrEqual(m.cw);
  expect(m.right).toBeLessThanOrEqual(m.cw);
  expect(m.ox).toBe("auto");
  await ready(page, `row-gig-done-${id}`);
  await page.getByTestId(`row-gig-done-${id}`).click();
  await expect.poll(async () => (await row(id)).done).toBe(true);
});

test("delete asks for confirmation naming the job", async ({ page }) => {
  const name = `${TAG} delete me`;
  const id = await seed(name);
  await page.goto(`/freelance/${id}`);
  await ready(page, "detail-delete");
  let asked = "";
  page.once("dialog", (d) => { asked = d.message(); d.dismiss(); });
  await page.getByTestId("detail-delete").click();
  expect(asked).toContain(name);
  expect((await sql("select 1 from freelance_gigs where id = $1", [id])).length).toBe(1);
  page.once("dialog", (d) => d.accept());
  await page.getByTestId("detail-delete").click();
  await expect(page).toHaveURL(/\/freelance\?deleted=1/);
  expect(await sql("select 1 from freelance_gigs where id = $1", [id])).toEqual([]);
});

/* ------------------------------------------------------------ layout ------------------------------------------------ */

for (const [width, height] of [[375, 812], [768, 1024], [1280, 800]]) {
  test(`${width}x${height}: no sideways scroll, text >= 12px, targets >= 44px on list, job and new`, async ({ page }) => {
    const owner = `${TAG} Layout Studio with a fairly long business name`;
    const id = await seed(`${TAG} layout ${width}`, { owner, location: "Dewan Serbaguna Majlis Perbandaran Seremban", paid: true, paidDate: kl(-1), date: kl(4) });
    await page.setViewportSize({ width, height });
    for (const path of ["/freelance", `/freelance/${id}`, "/freelance/new"]) {
      await page.goto(path);
      await expect(page.getByTestId(path === "/freelance/new" ? "gig-save" : "job-new").first(), path).toBeAttached();
      await page.waitForLoadState("networkidle");
      const r = await page.evaluate(() => {
        const root = document.querySelector("dialog[open]") ?? document.body;
        const seen = (e: Element) => e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && e.getBoundingClientRect().width > 1 && e.getBoundingClientRect().height > 1 && !e.closest(".sr-only");
        const label = (e: Element) => `${e.tagName.toLowerCase()} ${e.getAttribute("data-testid") ?? ""} "${(e.textContent ?? "").trim().slice(0, 30)}"`;
        const small = [...root.querySelectorAll("*")].filter((e) => seen(e) && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()) && parseFloat(getComputedStyle(e).fontSize) < 12).map(label);
        const targets = [...root.querySelectorAll("a[href], button, input:not([type=hidden]), select, textarea, summary")].filter(seen)
          .map((e) => ((e as HTMLInputElement).type === "checkbox" ? e.closest("label") ?? e : e))
          .filter((e) => { const b = e.getBoundingClientRect(); return b.width < 43.5 || b.height < 43.5; })
          .filter((e) => !(e as HTMLAnchorElement).href?.endsWith("#content"))
          .map((e) => `${label(e)} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`);
        return { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, small, targets, inner: root === document.body ? 0 : [...root.querySelectorAll("div")].filter((d) => getComputedStyle(d).overflowY === "auto" && d.scrollWidth > d.clientWidth).length };
      });
      expect.soft(r.sw, `${path} scrollWidth`).toBeLessThanOrEqual(r.cw);
      expect.soft(r.inner, `${path} sheet scrolls sideways`).toBe(0);
      expect.soft(r.small, `${path} text under 12px`).toEqual([]);
      expect.soft(r.targets, `${path} targets under 44px`).toEqual([]);
    }
  });
}
