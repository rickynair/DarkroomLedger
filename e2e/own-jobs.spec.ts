import { test, expect, type Page } from "@playwright/test";
import { uid } from "./helpers";
import { sql } from "./dbx";
import { fmt, hydrated, kl, quickInvoice, recordPay } from "./docs";
import { editSection, openJobMenu, openMore } from "./bk";
import { connectGoogle, fake, wipeGoogleRows } from "./google-util";

// Redesign v2 step 5: the Own jobs list, the four-field new-job sheet and the sectioned job page.
const TAG = uid("Ownj");

test.afterAll(async () => {
  await sql("delete from documents where client_id in (select id from clients where name like $1)", [`${TAG}%`]);
  await sql("delete from bookings where title like $1 or client_id in (select id from clients where name like $1)", [`${TAG}%`]);
  await sql("delete from clients where name like $1", [`${TAG}%`]);
});

type Seed = { status?: string; date?: string | null; venue?: string; client?: number | null; delivered?: string | null; amount?: number | null };
async function addJob(title: string, o: Seed = {}) {
  const [b] = await sql<{ id: number }>(
    "insert into bookings (title, status, client_id, delivered_date, expected_amount) values ($1,$2,$3,$4,$5) returning id",
    [title, o.status ?? "confirmed", o.client ?? null, o.delivered ?? null, o.amount ?? null]);
  if (o.date !== null) await sql("insert into booking_events (booking_id, position, event_date, venue) values ($1,0,$2,$3)", [b.id, o.date ?? kl(20), o.venue ?? ""]);
  return b.id;
}
async function addClient(name: string) {
  const [c] = await sql<{ id: number }>("insert into clients (kind, name) values ('own', $1) returning id", [name]);
  return c.id;
}
/** A sent invoice linked to the job, optionally part or fully paid. */
async function addInvoice(page: Page, jobId: number, client: string, rate: number, paid = 0) {
  const inv = await quickInvoice(page, { client, rate, send: true });
  await sql("update documents set booking_id = $1 where id = $2", [jobId, inv.id]);
  if (paid) {
    await recordPay(page, paid);
    // the form goes away once nothing is owed, so check the record itself
    await expect.poll(async () => (await sql("select 1 from payments where document_id = $1", [inv.id])).length).toBe(1);
  }
  return inv;
}
const job = async (id: number) =>
  (await sql<Record<string, string | null>>(
    `select title, status, notes, gallery_url, expected_amount::text, delivered_date::text, due_date::text, deposit_percent::text, deposit_due::text, balance_due::text,
     album_status, client_id::text, checklist::text from bookings where id = $1`, [id]))[0];
const days = (id: number) =>
  sql<{ id: number; event_date: string | null; start_time: string | null; end_time: string | null; venue: string; crew: string; notes: string; label: string }>(
    "select id, event_date::text, start_time::text, end_time::text, venue, crew, notes, label from booking_events where booking_id = $1 order by position, id", [id]);
const newId = (page: Page) => Number(new URL(page.url()).pathname.match(/^\/own\/(\d+)$/)![1]);

/* --------------------------------- the list ---------------------------------- */

test("stage rules put each job in its tab with the right counts and at most one next step", async ({ page }) => {
  const t = `${TAG} stage`;
  const cname = `${TAG} payer`;
  const c = await addClient(cname);
  const enquiry = await addJob(`${t} enquiry`, { status: "enquiry", client: c });
  const future = await addJob(`${t} future`, { date: kl(30), client: c });
  const past = await addJob(`${t} past`, { date: kl(-5), client: c });
  const shot = await addJob(`${t} shot`, { status: "shot", date: kl(-4), client: c });
  const owed = await addJob(`${t} owed`, { status: "delivered", date: kl(-10), client: c, delivered: kl(-2) });
  const done = await addJob(`${t} done`, { status: "delivered", date: kl(-12), client: c, delivered: kl(-3) });
  const gone = await addJob(`${t} gone`, { status: "cancelled", date: kl(9), client: c });
  await addInvoice(page, owed, cname, 400);
  await addInvoice(page, done, cname, 300, 300);

  const q = encodeURIComponent(t);
  const tabs = { upcoming: [enquiry, future], progress: [past, shot, owed], done: [done, gone] } as const;
  const all = Object.values(tabs).flat();
  for (const [tab, ids] of Object.entries(tabs)) {
    await page.goto(`/own?tab=${tab}&q=${q}`);
    await expect(page.getByTestId(`own-tab-${tab}`)).toHaveAttribute("aria-current", "page");
    await expect(page.getByTestId("own-tab-upcoming")).toHaveText("Upcoming2");
    await expect(page.getByTestId("own-tab-progress")).toHaveText("In progress3");
    await expect(page.getByTestId("own-tab-done")).toHaveText("Done2");
    for (const id of all) await expect(page.getByTestId(`booking-card-${id}`), `${tab} ${id}`).toHaveCount((ids as readonly number[]).includes(id) ? 1 : 0);
  }

  // A search with no tab spans every stage; one next step per card, none on paid or cancelled jobs.
  await page.goto(`/own?q=${q}`);
  await expect(page.getByTestId("job-list").locator(":scope > li")).toHaveCount(7);
  for (const id of all) {
    const li = page.getByTestId("job-list").locator(":scope > li").filter({ has: page.getByTestId(`booking-card-${id}`) });
    expect(await li.locator(`[data-testid="next-b${id}"], [data-testid="next-b${id}-phone"]`).count(), `steps on ${id}`).toBeLessThanOrEqual(1);
  }
  await expect(page.getByTestId(`next-b${enquiry}`)).toHaveText("Create quote");
  await expect(page.getByTestId(`next-b${past}`)).toHaveText("Create invoice");
  await expect(page.getByTestId(`next-b${owed}`)).toHaveText("Mark paid"); // sent and not yet overdue
  await expect(page.getByTestId(`next-b${done}`)).toHaveCount(0);
  await expect(page.getByTestId(`next-b${gone}`)).toHaveCount(0);
  await expect(page.getByTestId(`job-status-b${done}`)).toHaveText("Paid");
  await expect(page.getByTestId(`job-status-b${gone}`)).toHaveText("Cancelled");

  // Stage and month filters with no tab also span all stages.
  await page.goto(`/own?q=${q}&stage=cancelled`);
  await expect(page.getByTestId(`booking-card-${gone}`)).toBeVisible();
  await page.goto(`/own?q=${q}&ym=${kl(30).slice(0, 7)}`);
  await expect(page.getByTestId(`booking-card-${future}`)).toBeVisible();

  // Upcoming is the tab you land on.
  await page.goto("/own");
  await expect(page.getByTestId("own-tab-upcoming")).toHaveAttribute("aria-current", "page");
});

test("paid but not delivered: one tap on the list card delivers it; the job page has no second Mark delivered step", async ({ page }) => {
  const cname = `${TAG} del`;
  const c = await addClient(cname);
  const id = await addJob(`${TAG} paidshot`, { status: "shot", date: kl(-3), client: c });
  await addInvoice(page, id, cname, 200, 200);

  await page.goto(`/own/${id}`);
  await expect(page.getByTestId("mark-delivered")).toBeVisible();
  await expect(page.getByTestId("section-money").getByRole("button", { name: "Mark delivered" })).toHaveCount(0);
  await expect(page.getByTestId("split-detail").getByRole("button", { name: "Mark delivered" })).toHaveCount(0);

  await page.goto(`/own?q=${encodeURIComponent(`${TAG} paidshot`)}`);
  await expect(page.getByTestId(`next-b${id}`)).toHaveText("Mark delivered");
  await page.getByTestId(`next-b${id}`).click(); // one tap
  await expect(page.getByTestId("toast")).toContainText("Marked as delivered");
  expect(await job(id)).toMatchObject({ status: "delivered", delivered_date: kl(0) });
  await expect(page.getByTestId(`next-b${id}`)).toHaveCount(0);
  await page.getByTestId("toast-undo").click();
  await expect(page.getByTestId(`next-b${id}`)).toHaveText("Mark delivered");
  expect(await job(id)).toMatchObject({ status: "shot", delivered_date: null });
});

/* ------------------------------- the new sheet ------------------------------- */

async function openSheet(page: Page) {
  await page.goto("/own/new");
  await hydrated(page, "booking-form");
}

test("new job: four fields, new client with phone, package fills the price, calendar gets the event", async ({ page }) => {
  const [pkg] = await sql<{ id: number; price: string; category_id: number; category: string }>(
    `select i.id, i.price::float::text price, c.id category_id, c.name category from catalog_items i join categories c on c.id = i.category_id
     where i.kind = 'package' and i.active and c.active order by c.sort, c.id, i.sort, i.id limit 1`);
  const name = `${TAG} Nadia`;
  await fake.reset();
  await wipeGoogleRows();
  try {
    await connectGoogle(page);
    await fake.clearLog();

    await page.goto("/own");
    await page.getByTestId("job-new").click(); // one tap to the form
    await expect(page.getByTestId("form-sheet")).toBeVisible();
    await hydrated(page, "booking-form");
    // Only the short set of fields is open; the rest is tucked away.
    await expect(page.getByTestId("booking-title")).toBeHidden();
    await expect(page.getByTestId("booking-notes")).toBeHidden();
    await expect(page.getByTestId("booking-plan-toggle")).not.toBeChecked();

    await page.getByTestId("booking-client").fill(name);
    await page.getByTestId("client-new").click();
    await page.getByTestId("booking-client-phone").fill("012-555 7788");
    await page.getByTestId("booking-event-date-0").fill(kl(45));
    await page.getByTestId("booking-event-start-0").fill("14:30");
    await page.getByTestId("booking-event-venue-0").fill("Glasshouse Seputeh");
    await page.getByTestId("booking-package").selectOption(String(pkg.id));
    await expect(page.getByTestId("booking-expected")).toHaveValue(pkg.price);
    await page.getByTestId("booking-save").click();

    await page.waitForURL(/\/own\/\d+/);
    await expect(page.getByTestId("toast")).toContainText("Saved and added to your calendar");
    await expect(page.getByTestId("form-sheet")).toHaveCount(0);
    await expect(page).toHaveURL(/\/own\/\d+$/); // the one-off ?cal is dropped, so a refresh stays quiet
    const id = newId(page);
    await expect(page.getByTestId("booking-client")).toContainText(name);
    await expect(page.getByTestId("booking-event-row-0")).toContainText("Glasshouse Seputeh");
    await expect(page.getByTestId("section-money")).toContainText(fmt(Number(pkg.price)));

    const clients = await sql<{ id: number; kind: string; phone: string }>("select id, kind, phone from clients where name = $1", [name]);
    expect(clients).toEqual([{ id: expect.any(Number), kind: "own", phone: "012-555 7788" }]);
    expect(await job(id)).toMatchObject({ status: "confirmed", client_id: String(clients[0].id), expected_amount: Number(pkg.price).toFixed(2) });

    const evs = (await fake.events()).filter((e) => String(e.summary).includes(name));
    expect(evs).toHaveLength(1);
    expect(evs[0]).toMatchObject({ colorId: "11", location: "Glasshouse Seputeh" });
    expect(evs[0].start.dateTime).toBe(`${kl(45)}T14:30:00`);
    expect(await fake.writes("POST")).toHaveLength(1);

    // Editing When patches the same entry, never a second one.
    await fake.clearLog();
    await editSection(page, "when");
    await page.getByTestId("booking-event-venue-0").fill("Perdana Garden");
    await page.getByTestId("when-save").click();
    await expect(page.getByTestId("when-saved")).toHaveText("Saved and calendar updated.");
    expect(await fake.writes("POST")).toHaveLength(0);
    expect(await fake.writes("PATCH")).toHaveLength(1);
    expect((await fake.events()).find((e) => e.id === evs[0].id)!.location).toBe("Perdana Garden");
  } finally {
    await wipeGoogleRows();
    await fake.reset();
  }
});

test("new job without Google: an existing client is picked from the list, a deposit is optional, lands with Saved", async ({ page }) => {
  const name = `${TAG} Existing`;
  const c = await addClient(name);
  await openSheet(page);
  await page.getByTestId("booking-client").fill(name.slice(0, -2));
  await page.getByTestId(`client-option-${c}`).click();
  await page.getByTestId("booking-event-date-0").fill(kl(50));
  await page.getByTestId("booking-expected").fill("2,400");
  await page.getByTestId("booking-plan-toggle").check();
  await page.getByTestId("booking-dep-pct").fill("25");
  await page.getByTestId("booking-save").click();
  await page.waitForURL(/\/own\/\d+/);
  await expect(page.getByTestId("toast")).toHaveText("Saved");
  await expect(page.getByTestId("booking-plan-summary")).toContainText(`25% deposit ${fmt(600)}`);
  expect((await sql("select 1 from clients where name = $1", [name])).length).toBe(1);
  expect(await job(newId(page))).toMatchObject({ client_id: String(c), expected_amount: "2400.00", deposit_percent: "25.00", balance_due: kl(50) });
});

test("Enter in the client field with the list open saves a new client's job; an existing name is not duplicated", async ({ page }) => {
  const fresh = `${TAG} Enterkey`;
  const known = `${TAG} Onfile`;
  const knownId = await addClient(known);
  for (const [typed, name] of [[fresh, fresh], [known.toLowerCase(), known]]) {
    await openSheet(page);
    await page.getByTestId("booking-client").fill(typed);
    await expect(page.getByRole("listbox", { name: "Clients" })).toBeVisible();
    await page.getByTestId("booking-client").press("Enter");
    await page.waitForURL(/\/own\/\d+$/);
    const rows = await sql<{ id: number }>("select id from clients where lower(name) = lower($1)", [name]);
    expect(rows, name).toHaveLength(1);
    if (name === known) expect(rows[0].id).toBe(knownId);
    expect((await job(newId(page))).client_id).toBe(String(rows[0].id));
  }
});

test("at 375px the inline phone form's Save button stays on one line", async ({ page }) => {
  const cname = `${TAG} nophone`;
  const c = await addClient(cname);
  const t = `${TAG} phoneform`;
  const id = await addJob(t, { client: c });
  const inv = await quickInvoice(page, { client: cname, rate: 300 }); // a draft: the next step is Send, which needs a number
  await sql("update documents set booking_id = $1 where id = $2", [id, inv.id]);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`/own?q=${encodeURIComponent(t)}`);
  const save = page.getByTestId(`next-b${id}-phone-save`);
  await expect(save).toBeVisible();
  const box = (await save.boundingBox())!;
  expect(box.height).toBeLessThanOrEqual(48);
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(box.width).toBeGreaterThanOrEqual(44);
});

test("invalid save shows the error by the field and creates no stray client or job", async ({ page }) => {
  const name = `${TAG} Stray`;
  const count = async () => (await sql<{ c: string; b: string }>("select (select count(*) from clients)::text c, (select count(*) from bookings)::text b"))[0];
  await openSheet(page);
  const before = await count();
  await page.getByTestId("booking-save").click();
  await expect(page.getByRole("alert").filter({ hasText: "Choose a client" })).toBeVisible();
  await expect(page.getByTestId("booking-client")).toBeFocused();
  await expect(page.getByTestId("booking-client")).toHaveAttribute("aria-invalid", "true");

  await page.getByTestId("booking-client").fill(name);
  await page.getByTestId("client-new").click();
  await page.getByTestId("booking-expected").fill("abc");
  await page.getByTestId("booking-save").click();
  await expect(page.getByRole("alert").filter({ hasText: "Enter the amount" })).toBeVisible();
  await expect(page.getByTestId("booking-expected")).toBeFocused();

  // Rejected by the server (venue too long): the client is in the same transaction, so nothing is kept.
  await page.getByTestId("booking-expected").fill("100");
  await page.getByTestId("booking-event-venue-0").fill("v".repeat(301));
  await page.getByTestId("booking-save").click();
  await expect(page.getByTestId("booking-error")).toBeVisible();
  await expect(page.getByTestId("booking-client")).toHaveValue(name);
  await expect(page).toHaveURL(/\/own\/new$/);
  expect(await count()).toEqual(before);
});

test("Esc closes a clean sheet; a dirty sheet asks first", async ({ page }) => {
  await openSheet(page);
  await page.getByTestId("form-sheet-close").focus();
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/\/own$/);
  await expect(page.getByTestId("form-sheet")).toHaveCount(0);

  await openSheet(page);
  await page.getByTestId("booking-event-venue-0").fill("Keep me");
  let asked = 0;
  page.once("dialog", (d) => { asked++; expect(d.message()).toContain("Close without saving"); d.dismiss(); });
  await page.keyboard.press("Escape");
  await expect.poll(() => asked).toBe(1);
  await expect(page.getByTestId("booking-event-venue-0")).toHaveValue("Keep me");
  page.once("dialog", (d) => d.accept());
  await page.getByTestId("form-sheet-close").click();
  await expect(page).toHaveURL(/\/own$/);
  await expect(page.getByTestId("form-sheet")).toHaveCount(0);
});

/* ------------------------------- the job page -------------------------------- */

async function richJob(title: string) {
  const id = await addJob(title, { status: "editing", date: kl(14), venue: "Old Venue", amount: 1000 });
  await sql("update bookings set notes='first note', gallery_url='https://a.example/g', due_date=$2, deposit_percent=30, deposit_due=$3, balance_due=$4 where id=$1", [id, kl(30), kl(2), kl(12)]);
  await sql("update booking_events set notes='bring drone', crew='Ravi', start_time='09:00', end_time='11:00' where booking_id=$1", [id]);
  return id;
}

test("When & where saves only the shoot days; event notes survive", async ({ page }) => {
  const id = await richJob(`${TAG} when`);
  const [before] = await days(id);
  await page.goto(`/own/${id}`);
  await editSection(page, "when");
  await sql("update bookings set notes='changed elsewhere', gallery_url='https://b.example/g', expected_amount=7777, status='shot' where id=$1", [id]);
  await page.getByTestId("booking-event-venue-0").fill("New Venue");
  await page.getByTestId("when-save").click();
  await expect(page.getByTestId("when-saved")).toBeVisible();
  expect(await job(id)).toMatchObject({ notes: "changed elsewhere", gallery_url: "https://b.example/g", expected_amount: "7777.00", status: "shot", deposit_percent: "30.00" });
  expect(await days(id)).toEqual([{ ...before, venue: "New Venue" }]);
});

test("Money saves only the money", async ({ page }) => {
  const id = await richJob(`${TAG} money`);
  await page.goto(`/own/${id}`);
  await editSection(page, "money");
  await sql("update bookings set notes='changed elsewhere', gallery_url='https://b.example/g', status='shot' where id=$1", [id]);
  await sql("update booking_events set venue='Elsewhere' where booking_id=$1", [id]);
  await page.getByTestId("booking-expected").fill("2600");
  await page.getByTestId("money-save").click();
  await expect(page.getByTestId("money-saved")).toBeVisible();
  expect(await job(id)).toMatchObject({ expected_amount: "2600.00", notes: "changed elsewhere", gallery_url: "https://b.example/g", status: "shot", due_date: kl(30) });
  expect((await days(id))[0]).toMatchObject({ venue: "Elsewhere", notes: "bring drone" });
});

test("Delivery saves only delivery", async ({ page }) => {
  const id = await richJob(`${TAG} delivery`);
  await page.goto(`/own/${id}`);
  await editSection(page, "delivery");
  await sql("update bookings set notes='changed elsewhere', expected_amount=4321, deposit_percent=50, status='shot' where id=$1", [id]);
  await sql("update booking_events set venue='Elsewhere' where booking_id=$1", [id]);
  await page.getByTestId("gallery-url").fill("https://c.example/new");
  await page.getByTestId("delivery-save").click();
  await expect(page.getByTestId("delivery-saved")).toBeVisible();
  expect(await job(id)).toMatchObject({ gallery_url: "https://c.example/new", notes: "changed elsewhere", expected_amount: "4321.00", deposit_percent: "50.00", status: "shot" });
  expect((await days(id))[0]).toMatchObject({ venue: "Elsewhere", notes: "bring drone" });
});

test("Notes saves only the notes", async ({ page }) => {
  const id = await richJob(`${TAG} notes`);
  await page.goto(`/own/${id}`);
  await editSection(page, "notes");
  await sql("update bookings set expected_amount=999, gallery_url='https://d.example/g', status='shot' where id=$1", [id]);
  await sql("update booking_events set venue='Elsewhere' where booking_id=$1", [id]);
  await page.getByTestId("booking-notes").fill("second note");
  await page.getByTestId("notes-save").click();
  await expect(page.getByTestId("notes-saved")).toBeVisible();
  expect(await job(id)).toMatchObject({ notes: "second note", expected_amount: "999.00", gallery_url: "https://d.example/g", status: "shot" });
  expect((await days(id))[0]).toMatchObject({ venue: "Elsewhere", notes: "bring drone" });
});

test("Cancel and Esc discard; only one section is open at a time", async ({ page }) => {
  const id = await richJob(`${TAG} discard`);
  await page.goto(`/own/${id}`);
  const forms = page.locator('[data-testid^="form-"]:not([data-testid="form-sheet"])');

  await editSection(page, "notes");
  await page.getByTestId("booking-notes").fill("thrown away");
  page.once("dialog", (d) => d.accept());
  await page.getByTestId("notes-cancel").click();
  await expect(forms).toHaveCount(0);
  await expect(page.getByTestId("section-edit-notes")).toBeFocused();
  await expect(page.getByTestId("section-notes")).toContainText("first note");

  await editSection(page, "money");
  await page.getByTestId("booking-expected").fill("5");
  page.once("dialog", (d) => d.accept());
  await page.getByTestId("booking-expected").press("Escape");
  await expect(forms).toHaveCount(0);
  expect(await job(id)).toMatchObject({ notes: "first note", expected_amount: "1000.00" });

  // Opening another section closes a clean one without asking.
  await editSection(page, "when");
  await page.getByTestId("section-edit-notes").click();
  await expect(forms).toHaveCount(1);
  await expect(page.getByTestId("form-notes")).toBeVisible();

  // With unsaved changes it asks first.
  await page.getByTestId("booking-notes").fill("not saved yet");
  page.once("dialog", (d) => d.dismiss());
  await page.getByTestId("section-edit-money").click();
  await expect(page.getByTestId("booking-notes")).toHaveValue("not saved yet");
  await expect(forms).toHaveCount(1);
  page.once("dialog", (d) => d.accept());
  await page.getByTestId("section-edit-money").click();
  await expect(page.getByTestId("form-money")).toBeVisible();
  await expect(forms).toHaveCount(1);
  expect((await job(id)).notes).toBe("first note");
});

test("leaving a changed section with Cancel or Esc asks first; an unchanged one closes without asking", async ({ page }) => {
  const id = await richJob(`${TAG} ask`);
  await page.goto(`/own/${id}`);
  const form = page.getByTestId("form-notes");
  const notes = page.getByTestId("booking-notes");
  let asked = 0, accept = false;
  page.on("dialog", (d) => { asked++; void (accept ? d.accept() : d.dismiss()); });

  await editSection(page, "notes");
  await page.getByTestId("notes-cancel").click();
  await expect(form).toHaveCount(0);
  await editSection(page, "notes");
  await notes.press("Escape");
  await expect(form).toHaveCount(0);
  expect(asked).toBe(0);

  await editSection(page, "notes");
  await notes.fill("keep this text");
  await page.getByTestId("notes-cancel").click();
  await expect.poll(() => asked).toBe(1);
  await expect(notes).toHaveValue("keep this text");
  await notes.press("Escape");
  await expect.poll(() => asked).toBe(2);
  await expect(notes).toHaveValue("keep this text");

  accept = true;
  await page.getByTestId("notes-cancel").click();
  await expect(form).toHaveCount(0);
  expect(asked).toBe(3);
  expect((await job(id)).notes).toBe("first note");
});

test("When & where opened before the shoot days were recreated elsewhere refuses to save; the new days survive", async ({ page }) => {
  const id = await richJob(`${TAG} stale`);
  await page.goto(`/own/${id}`);
  await editSection(page, "when");
  await sql("delete from booking_events where booking_id = $1", [id]);
  await sql("insert into booking_events (booking_id, position, event_date, venue, notes) values ($1,0,$2,'Replaced Hall','new day one'), ($1,1,$3,'Second Hall','new day two')", [id, kl(15), kl(16)]);
  const fresh = await days(id);
  await page.getByTestId("booking-event-venue-0").fill("Stale Venue");
  await page.getByTestId("when-save").click();
  await expect(page.getByTestId("when-error")).toBeVisible();
  expect(await days(id)).toEqual(fresh);
});

test("a section that fails validation keeps what was typed and saves nothing", async ({ page }) => {
  const id = await richJob(`${TAG} invalid`);
  await page.goto(`/own/${id}`);
  await editSection(page, "money");
  await page.getByTestId("booking-expected").fill("lots");
  await page.getByTestId("money-save").click();
  await expect(page.getByTestId("money-error")).toContainText("Enter the agreed amount");
  await expect(page.getByTestId("booking-expected")).toHaveValue("lots");
  page.once("dialog", (d) => d.accept());
  await page.getByTestId("money-cancel").click();

  await editSection(page, "when");
  await page.getByTestId("booking-event-end-0").fill("08:00");
  await page.getByTestId("when-save").click();
  await expect(page.getByTestId("when-error")).toContainText("end time must be after the start time");
  expect(await job(id)).toMatchObject({ expected_amount: "1000.00" });
  expect((await days(id))[0].end_time).toBe("11:00:00");
});

for (const start of [{ status: "shot", delivered: null }, { status: "confirmed", delivered: null }, { status: "editing", delivered: "2020-02-03" }]) {
  test(`Photos delivered: one tap, Undo restores ${start.status} / ${start.delivered ?? "no date"}`, async ({ page }) => {
    const id = await addJob(`${TAG} photos ${start.status}`, { status: start.status, date: kl(-2), delivered: start.delivered });
    await page.goto(`/own/${id}`);
    await page.getByTestId("mark-delivered").click();
    await expect(page.getByTestId("unmark-delivered")).toHaveAttribute("aria-pressed", "true");
    expect(await job(id)).toMatchObject({ status: "delivered", delivered_date: start.delivered ?? kl(0) });
    await page.getByTestId("toast-undo").click({ timeout: 5000 });
    await expect(page.getByTestId("mark-delivered")).toHaveAttribute("aria-pressed", "false");
    await expect.poll(async () => job(id)).toMatchObject({ status: start.status, delivered_date: start.delivered });
  });
}

test("unticking Photos delivered can be undone, with the original delivered date", async ({ page }) => {
  const id = await addJob(`${TAG} untick`, { status: "delivered", date: kl(-20), delivered: "2021-04-05" });
  await page.goto(`/own/${id}`);
  await page.getByTestId("unmark-delivered").click();
  await expect(page.getByTestId("booking-status")).toHaveText("Editing");
  expect(await job(id)).toMatchObject({ status: "editing", delivered_date: null });
  await page.getByTestId("toast-undo").click({ timeout: 5000 });
  await expect(page.getByTestId("booking-status")).toHaveText("Delivered");
  expect(await job(id)).toMatchObject({ status: "delivered", delivered_date: "2021-04-05" });
});

test("Cancel job is in the menu; Undo restores the exact status and delivered date", async ({ page }) => {
  const id = await addJob(`${TAG} cancel`, { status: "editing", date: kl(-6), delivered: "2022-07-08" });
  await page.goto(`/own/${id}`);
  await openJobMenu(page);
  await page.getByTestId("booking-cancel").click();
  await expect(page.getByTestId("toast")).toContainText("Job cancelled");
  await expect(page.getByTestId("booking-status")).toHaveText("Cancelled");
  expect((await job(id)).status).toBe("cancelled");
  await page.getByTestId("toast-undo").click({ timeout: 5000 });
  await expect(page.getByTestId("booking-status")).toHaveText("Editing");
  expect(await job(id)).toMatchObject({ status: "editing", delivered_date: "2022-07-08" });
});

test("Duplicate copies client, venue, crew and amount but no date, documents or delivery", async ({ page }) => {
  const cname = `${TAG} dup`;
  const c = await addClient(cname);
  const id = await addJob(`${TAG} original`, { status: "delivered", date: kl(-8), venue: "Dup Hall", client: c, delivered: kl(-1), amount: 1800 });
  await sql("update booking_events set crew='Mei', start_time='10:00', end_time='12:00' where booking_id=$1", [id]);
  await sql("update bookings set gallery_url='https://e.example/g', due_date=$2, deposit_percent=30, deposit_due=$2, balance_due=$2, checklist='{\"prep_shoot\":true}' where id=$1", [id, kl(1)]);
  await addInvoice(page, id, cname, 1800);

  await page.goto(`/own/${id}`);
  await openJobMenu(page);
  await page.getByTestId("booking-duplicate").click();
  await expect(page).not.toHaveURL(new RegExp(`/own/${id}$`));
  await page.waitForURL(/\/own\/\d+$/);
  const copy = newId(page);
  await expect(page.getByTestId("booking-documents")).toContainText("Nothing linked yet");
  expect(await job(copy)).toMatchObject({
    title: `${TAG} original`, status: "confirmed", client_id: String(c), expected_amount: "1800.00", gallery_url: "",
    delivered_date: null, due_date: null, deposit_percent: null, deposit_due: null, balance_due: null, checklist: "{}",
  });
  expect(await days(copy)).toEqual([expect.objectContaining({ venue: "Dup Hall", crew: "Mei", event_date: null, start_time: null, end_time: null })]);
  expect((await sql("select 1 from documents where booking_id = $1", [copy])).length).toBe(0);
  expect((await sql("select 1 from documents where booking_id = $1", [id])).length).toBe(1);
});

test("Delete names the job in its confirmation", async ({ page }) => {
  const title = `${TAG} deletable`;
  const id = await addJob(title);
  await page.goto(`/own/${id}`);
  await openJobMenu(page);
  let message = "";
  page.once("dialog", (d) => { message = d.message(); d.dismiss(); });
  await page.getByTestId("booking-delete").click();
  await expect.poll(() => message).toContain(title);
  expect((await sql("select 1 from bookings where id=$1", [id])).length).toBe(1);
  await openJobMenu(page);
  page.once("dialog", (d) => d.accept());
  await page.getByTestId("booking-delete").click();
  await expect(page).toHaveURL(/\/own$/);
  expect((await sql("select 1 from bookings where id=$1", [id])).length).toBe(0);
});

test("a removed payment is not listed as a receipt; a live one is", async ({ page }) => {
  const cname = `${TAG} receipts`;
  const c = await addClient(cname);
  const id = await addJob(`${TAG} receipts job`, { client: c });
  const inv = await addInvoice(page, id, cname, 500);
  const pay = async (amount: number) =>
    (await sql<{ id: number }>("insert into payments (document_id, amount, paid_date, method) values ($1,$2,$3,'Cash') returning id", [inv.id, amount, kl(0)]))[0].id;
  const live = await pay(100), removed = await pay(150);
  await sql("update payments set deleted_at = now(), deleted_reason = 'entered twice' where id = $1", [removed]);
  await page.goto(`/own/${id}`);
  await expect(page.getByTestId(`booking-receipt-${live}`)).toHaveCount(1);
  await expect(page.getByTestId(`booking-receipt-${removed}`)).toHaveCount(0);
});

test("a job with nothing filled in says so in each section", async ({ page }) => {
  const id = await addJob(`${TAG} bare`, { date: null });
  await page.goto(`/own/${id}`);
  await expect(page.getByTestId("section-when")).toContainText("No shoot date yet.");
  await expect(page.getByTestId("section-money")).toContainText("No agreed amount yet.");
  await expect(page.getByTestId("booking-documents")).toContainText("Nothing linked yet.");
  await expect(page.getByTestId("section-delivery")).toContainText("No due date.");
  await expect(page.getByTestId("section-delivery")).toContainText("No gallery link yet.");
  await expect(page.getByTestId("section-notes")).toContainText("No notes.");
  // Rare things start closed.
  await expect(page.getByTestId("checklist")).toBeHidden();
  await expect(page.getByTestId("booking-costs")).toBeHidden();
  await openMore(page, "costs-more");
  await expect(page.getByTestId("booking-costs")).toBeVisible();
});

test("a job page that fails to load offers Try again", async ({ page }) => {
  const id = await addJob(`${TAG} broken`);
  await sql("alter table booking_costs rename to booking_costs_hold");
  try {
    await page.goto(`/own/${id}`);
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  } finally {
    await sql("alter table booking_costs_hold rename to booking_costs");
  }
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByTestId("booking-title")).toHaveText(`${TAG} broken`);
});

test("old /bookings/{id} links land on /own/{id} with the query", async ({ page }) => {
  const id = await addJob(`${TAG} oldlink`);
  await page.goto(`/bookings/${id}?cal=updated&x=1`);
  await expect(page).toHaveURL(new RegExp(`/own/${id}\\?cal=updated&x=1$`));
  await expect(page.getByTestId("calendar-notice")).toContainText("Calendar entry updated");
});

test("list to job: side by side at 1280, a full page with a back link at 375", async ({ page }) => {
  const t = `${TAG} split`;
  const id = await addJob(`${t} one`);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`/own?q=${encodeURIComponent(t)}`);
  await page.getByTestId(`booking-card-${id}`).click(); // one tap
  await expect(page).toHaveURL(new RegExp(`/own/${id}\\?q=`));
  await expect(page.getByTestId("split-list")).toBeVisible();
  await expect(page.getByTestId("split-detail")).toBeVisible();
  await expect(page.getByTestId("booking-title")).toHaveText(`${t} one`);
  await expect(page.getByTestId(`booking-card-${id}`)).toHaveAttribute("aria-current", "true");
  await expect(page.getByTestId("own-back")).toBeHidden();
  const l = (await page.getByTestId("split-list").boundingBox())!, d = (await page.getByTestId("split-detail").boundingBox())!;
  expect(d.x).toBeGreaterThanOrEqual(l.x + l.width);

  await page.setViewportSize({ width: 375, height: 812 });
  await expect(page.getByTestId("split-list")).toBeHidden();
  await expect(page.getByTestId("split-detail")).toBeVisible();
  await page.getByTestId("own-back").click();
  await expect(page).toHaveURL(new RegExp(`/own\\?q=`));
  await expect(page.getByTestId("split-list")).toBeVisible();
  await expect(page.getByTestId("split-detail")).toBeHidden();
});

/* --------------------------------- layout ------------------------------------ */

/** Sideways scroll, text under 12px and controls under 44px, among what is on screen. */
async function audit(page: Page, where: string) {
  const r = await page.evaluate(() => {
    const root = document.documentElement;
    const scope: Element = document.querySelector("dialog[open]") ?? document.body;
    const shown = (e: Element) => e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && !e.closest(".sr-only, [hidden]") && e.getBoundingClientRect().width > 1;
    const label = (e: Element) => `${e.tagName.toLowerCase()} ${e.getAttribute("data-testid") ?? ""} "${(e.textContent ?? "").trim().slice(0, 30)}"`;
    const small = [...scope.querySelectorAll("*")]
      .filter((e) => !["OPTION", "OPTGROUP", "SCRIPT", "STYLE"].includes(e.tagName) && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()) && shown(e))
      .filter((e) => parseFloat(getComputedStyle(e).fontSize) < 12).map((e) => `${label(e)} ${getComputedStyle(e).fontSize}`);
    const targets = [...scope.querySelectorAll("a[href], button, input:not([type=hidden]), select, textarea, summary")].filter(shown)
      .map((e) => (e.matches("input[type=checkbox], input[type=radio]") ? e.closest("label") ?? e : e))
      .flatMap((e) => { const b = e.getBoundingClientRect(); return b.height < 43.5 || b.width < 43.5 ? [`${label(e)} ${Math.round(b.width)}x${Math.round(b.height)}`] : []; });
    const sheet = scope === document.body ? null : [...scope.querySelectorAll("*")].find((e) => getComputedStyle(e).overflowY === "auto");
    return { over: Math.max(root.scrollWidth - root.clientWidth, sheet ? sheet.scrollWidth - sheet.clientWidth : 0), small, targets };
  });
  expect.soft(r.over, `${where}: sideways scroll`).toBeLessThanOrEqual(0);
  expect.soft(r.small, `${where}: text under 12px`).toEqual([]);
  expect.soft(r.targets, `${where}: targets under 44px`).toEqual([]);
}

for (const [width, height] of [[375, 812], [768, 1024], [1280, 800]]) {
  test(`layout ${width}px: /own, /own/{id}, /own/new`, async ({ page }) => {
    test.setTimeout(150_000);
    await page.setViewportSize({ width, height });
    const t = `${TAG} layout ${width}`;
    const cname = `${TAG} Layout Aisyah and Muhammad ${width}`;
    const c = await addClient(cname);
    const id = await addJob(`${t} Wedding reception with a fairly long title`, { date: kl(1), client: c, amount: 4500, venue: "The Majestic Hotel Kuala Lumpur, Grand Ballroom" });
    await sql("update bookings set gallery_url='https://gallery.example/a-very-long-gallery-address-that-should-wrap', deposit_percent=30, deposit_due=$2, has_album=true, notes='Second shooter needed. Bring the 85mm.' where id=$1", [id, kl(-1)]);
    await addInvoice(page, id, cname, 4500, 1000);
    const shot = async (name: string) => {
      if (process.env.SHOT_DIR && width !== 768) await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}-${width}.png` });
    };

    await page.goto(`/own?q=${encodeURIComponent(t)}`);
    await expect(page.getByTestId(`booking-card-${id}`)).toBeVisible();
    await audit(page, "/own filtered");
    await page.goto("/own");
    await expect(page.getByTestId("job-list")).toBeVisible();
    await page.waitForLoadState("networkidle");
    await shot("own");
    await page.getByTestId("jobs-more-filters").locator("summary").click();
    await audit(page, "/own with Filter open");

    await page.goto(`/own/${id}`);
    await expect(page.getByTestId("booking-title")).toBeVisible();
    await page.waitForLoadState("networkidle");
    await shot("job");
    if (process.env.SHOT_DIR && width === 375) await page.screenshot({ path: `${process.env.SHOT_DIR}/job-full-375.png`, fullPage: true });
    await audit(page, "/own/{id}");
    await openJobMenu(page);
    await audit(page, "/own/{id} menu");
    await page.keyboard.press("Escape");
    for (const s of ["when", "money", "delivery", "notes"] as const) {
      await editSection(page, s);
      await audit(page, `/own/{id} editing ${s}`);
      await page.getByTestId(`${s}-cancel`).click();
    }
    await openMore(page, "checklist-more");
    await openMore(page, "costs-more");
    await audit(page, "/own/{id} checklist and costs open");

    await openSheet(page);
    await page.waitForLoadState("networkidle");
    await shot("new");
    await audit(page, "/own/new");
    await page.getByTestId("booking-client").fill(`${TAG} Layout`);
    await audit(page, "/own/new client list");
    await page.getByTestId("client-new").click();
    await page.getByTestId("booking-plan-toggle").check();
    await page.getByTestId("booking-more").locator("summary").click();
    await audit(page, "/own/new everything open");
  });
}
