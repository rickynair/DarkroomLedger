/* eslint-disable @typescript-eslint/no-explicit-any */
import { test, expect, request as pwRequest, type Page } from "@playwright/test";
import { uid } from "./helpers";
import { sql } from "./dbx";
import { kl } from "./docs";
import { expectSaved, fillGig, hydratedGig, openMore } from "./gigs-util";
import { fillBooking } from "./bk";
import { connectGoogle, fake, gev, REFRESH_SECRET, wipeGoogleRows } from "./google-util";

// Everything runs against e2e/fake-google.ts, never the real Google. Serial: the tests share one connection to the fake.
test.describe.configure({ mode: "serial" });

const made = { clients: [] as string[], gigs: [] as string[], bookings: [] as string[] };
const D = (n: number) => kl(n);

async function addClient(page: Page, kind: "freelance" | "own", name: string, o: { company?: string } = {}) {
  await page.goto(`/clients/new?kind=${kind}`);
  await page.getByTestId("client-name").fill(name);
  if (o.company) await page.getByTestId("client-company").fill(o.company);
  made.clients.push(name);
  await page.getByTestId("client-save").click();
  await expect(page).toHaveURL(/\/clients(\/\d+)?$/);
}

async function newGig(page: Page, g: Parameters<typeof fillGig>[1] & { start?: string; end?: string }) {
  await page.goto("/gigs/new");
  await hydratedGig(page);
  await fillGig(page, g);
  if (g.start || g.end) {
    await openMore(page);
    if (g.start) await page.getByTestId("gig-start-time").fill(g.start);
    if (g.end) await page.getByTestId("gig-end-time").fill(g.end);
  }
  made.gigs.push(g.name);
  await page.getByTestId("gig-save").click();
  await expect(page.getByTestId("toast")).toContainText("Saved");
  await expect(page).toHaveURL(/\/freelance(\?(?!.*saved=).*)?$/);
}
const gigRow = async (name: string) => (await sql<any>("select *, shoot_date::text as shoot_date, start_time::text as start_time from freelance_gigs where name = $1 order by id desc limit 1", [name]))[0];

test.beforeAll(async () => { await fake.reset(); await wipeGoogleRows(); });
test.afterAll(async () => {
  await wipeGoogleRows();
  for (const n of made.gigs) await sql("delete from freelance_gigs where name = $1", [n]);
  for (const n of made.bookings) await sql("delete from bookings where title = $1", [n]);
  for (const n of made.clients) await sql("delete from clients where name = $1", [n]);
});

test("not connected: card, inbox, Home and the fallback template link", async ({ page }) => {
  await page.goto("/settings?advanced=1");
  await expect(page.getByTestId("gcal-card")).toBeVisible();
  await expect(page.getByTestId("gcal-not-connected")).toBeVisible();
  await expect(page.getByTestId("gcal-connect")).toHaveAttribute("href", "/api/google/start");
  await page.goto("/calendar");
  await expect(page.getByTestId("inbox-not-connected")).toBeVisible();
  await page.goto("/");
  await expect(page.getByTestId("home-calendar")).toHaveCount(0);
  await expect(page.getByTestId("home-google-banner")).toHaveCount(0);
  // The job page offers a plain Google Calendar template link (no sign-in, no colour).
  const name = uid("Template Job");
  await newGig(page, { name, owner: "Acme", date: D(20), time: "PM", amount: "500", location: "KLCC" });
  await page.goto("/freelance");
  await page.locator('[data-testid^="gig-card-"]').filter({ hasText: name }).click();
  const href = await page.getByTestId("calendar-template-0").getAttribute("href");
  expect(href).toContain("https://calendar.google.com/calendar/render?action=TEMPLATE");
  expect(href).toContain("ctz=Asia%2FKuala_Lumpur");
  expect(href).toContain(`dates=${D(20).replace(/-/g, "")}T170000%2F${D(20).replace(/-/g, "")}T220000`);
  expect(decodeURIComponent(href!)).toContain("location=KLCC");
  await expect(page.getByTestId("calendar-sync")).toHaveCount(0);
});

test("connect flow: state check, denied consent, then connected with an encrypted token", async ({ page }) => {
  // A callback without the matching state cookie is refused (CSRF) and connects nothing.
  await page.goto("/api/google/callback?code=fake-auth-code&state=forged");
  await expect(page).toHaveURL(/\/settings\?gcal=state/);
  await expect(page.getByTestId("gcal-not-connected")).toBeVisible();
  // The owner says no on Google's screen.
  await fake.config({ consent: "deny" });
  await page.getByTestId("gcal-connect").click();
  await expect(page).toHaveURL(/\/settings\?gcal=denied/);
  await expect(page.getByTestId("gcal-flash")).toContainText("did not allow");
  await fake.config({ consent: "allow" });
  // The consent request itself: offline access, forced consent, minimal scopes, a state, the right redirect.
  const reqPromise = page.waitForRequest((r) => r.url().includes("/auth?"));
  await connectGoogle(page);
  const u = new URL((await reqPromise).url());
  expect(u.searchParams.get("access_type")).toBe("offline");
  expect(u.searchParams.get("prompt")).toBe("consent");
  expect(u.searchParams.get("redirect_uri")).toMatch(/\/api\/google\/callback$/);
  expect(u.searchParams.get("state")!.length).toBeGreaterThan(20);
  expect(u.searchParams.get("scope")).toContain("calendar.events");
  expect(u.searchParams.get("scope")).not.toContain("calendar.readonly");
  const [row] = await sql<any>("select * from google_connections");
  expect(row.google_email).toBe("photographer@example.com");
  expect(row.refresh_token_enc).toMatch(/^v1:/);
  expect(row.refresh_token_enc).not.toContain(REFRESH_SECRET);
  expect(row.colour_map).toEqual({ "5": "freelance", "11": "own" });
  expect(row.watched_calendars).toEqual(["primary"]);
  expect(row.needs_reconnect).toBe(false);
});

test("settings: calendar picker, colour mapping, switches persist", async ({ page }) => {
  await page.goto("/settings?advanced=1");
  await expect(page.getByTestId("gcal-watch-primary")).toBeChecked();
  await expect(page.getByTestId("gcal-colour-5")).toHaveValue("freelance");
  await expect(page.getByTestId("gcal-colour-11")).toHaveValue("own");
  await expect(page.getByTestId("gcal-colour-1")).toHaveValue("ignore");
  await expect(page.locator("label", { hasText: "Banana" })).toBeVisible();
  await expect(page.locator("label", { hasText: "Tomato" })).toBeVisible();
  await expect(page.getByTestId("gcal-write").locator("option")).toHaveCount(2); // the read-only Holidays calendar is not offered
  await page.getByTestId("gcal-watch-studio@group.calendar.google.com").check();
  await page.getByTestId("gcal-colour-6").selectOption("own");
  await page.getByTestId("gcal-lookback").fill("400");
  await page.getByTestId("gcal-save").click();
  expect(await page.getByTestId("gcal-lookback").evaluate((el: HTMLInputElement) => el.validity.rangeOverflow)).toBe(true); // the browser stops 400
  await expect(page.getByTestId("gcal-save-ok")).toHaveCount(0);
  await page.getByTestId("gcal-lookback").fill("30");
  await page.getByTestId("gcal-push").uncheck();
  await page.getByTestId("gcal-save").click();
  await expect(page.getByTestId("gcal-save-ok")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("gcal-watch-studio@group.calendar.google.com")).toBeChecked();
  await expect(page.getByTestId("gcal-colour-6")).toHaveValue("own");
  await expect(page.getByTestId("gcal-lookback")).toHaveValue("30");
  await expect(page.getByTestId("gcal-push")).not.toBeChecked();
  // put the defaults back for the next tests
  await page.getByTestId("gcal-watch-studio@group.calendar.google.com").uncheck();
  await page.getByTestId("gcal-colour-6").selectOption("ignore");
  await page.getByTestId("gcal-lookback").fill("0");
  await page.getByTestId("gcal-push").check();
  await page.getByTestId("gcal-save").click();
  await expect(page.getByTestId("gcal-save-ok")).toBeVisible();
  const [row] = await sql<any>("select * from google_connections");
  expect(row.colour_map).toEqual({ "5": "freelance", "11": "own" });
  expect(row.watched_calendars).toEqual(["primary"]);
  expect(row.lookback_days).toBe(0);
  expect(row.push_enabled).toBe(true);
});

const SAI = uid("Sai Foto");
const WED = uid("Arun Priya");
test("inbox: only mapped colours, suggested client, Home badge, Wrong type", async ({ page }) => {
  await addClient(page, "freelance", SAI);
  await addClient(page, "own", WED);
  // 260 plain entries push the interesting ones past the first page of 250, so pagination is exercised.
  const filler = Array.from({ length: 260 }, (_, i) => gev({ id: `fill${i}`, summary: `Filler ${i}`, date: D(1 + (i % 100)), start: "10:00", end: "11:00", colorId: "9" }));
  await fake.setEvents([
    ...filler,
    gev({ id: "ev-sai", summary: `${SAI} Wedding Shoot`, date: D(10), start: "09:30", end: "14:00", colorId: "5", location: "Putrajaya", description: "Bring the 35mm" }),
    gev({ id: "ev-own", summary: `${WED} wedding`, date: D(12), start: "16:00", end: "20:00", colorId: "11", location: "Shah Alam" }),
    gev({ id: "ev-unknown", summary: "Corporate portraits", date: D(14), start: "10:00", end: "12:00", colorId: "5" }),
    gev({ id: "ev-allday", summary: "All day event", date: D(16), colorId: "11" }),
    gev({ id: "ev-cancelled", summary: "Cancelled shoot", date: D(17), start: "10:00", end: "11:00", colorId: "5", status: "cancelled" }),
    gev({ id: "ev-plain", summary: "Dentist", date: D(11), start: "10:00", end: "11:00" }),
    gev({ id: "ev-late", summary: "Late page shoot", date: D(150), start: "10:00", end: "11:00", colorId: "5" }),
  ]);
  await page.goto("/calendar");
  const rows = page.locator('[data-testid^="inbox-row-"]');
  await expect(page.getByTestId("inbox-list")).toBeVisible();
  const ids = (await rows.evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")!.replace("inbox-row-", "")))).sort();
  expect(ids).toEqual(["ev-allday", "ev-late", "ev-own", "ev-sai", "ev-unknown"]);

  const sai = page.getByTestId("inbox-row-ev-sai");
  await expect(sai.getByTestId("inbox-chip")).toContainText("Freelance");
  await expect(sai.getByTestId("inbox-suggest-name")).toContainText(SAI);
  await expect(sai.getByTestId("inbox-when")).toContainText("09:30");
  await expect(sai.getByTestId("inbox-location")).toHaveText("Putrajaya");
  const own = page.getByTestId("inbox-row-ev-own");
  await expect(own.getByTestId("inbox-chip")).toContainText("Own project");
  await expect(own.getByTestId("inbox-suggest-name")).toContainText(WED);
  await expect(page.getByTestId("inbox-row-ev-unknown").getByTestId("inbox-suggest")).toContainText("No match");
  await expect(page.getByTestId("inbox-row-ev-allday").getByTestId("inbox-when")).toContainText("All day");

  // Wrong type flips the chip, the suggestion list (own events only match own clients) and the form the Add button opens.
  await own.getByTestId("inbox-wrong-type").click();
  await expect(own.getByTestId("inbox-chip")).toContainText("Freelance");
  await expect(own.getByTestId("inbox-suggest")).toContainText("No match");
  await expect(own.getByTestId("inbox-add")).toHaveAttribute("href", /^\/gigs\/new\?/);
  await own.getByTestId("inbox-wrong-type").click();
  await expect(own.getByTestId("inbox-add")).toHaveAttribute("href", /^\/bookings\/new\?/);

  // Home shows the badge once the count has been saved by the inbox.
  await page.goto("/");
  await expect(page.getByTestId("home-calendar-badge")).toHaveText("5");
  for (const section of ["/own", "/freelance"]) {
    await page.goto(section);
    await expect(page.getByTestId("bookings-calendar-link")).toContainText("5 to add");
  }
});

test("Add (freelance) is prefilled, links the entry and leaves the inbox without a second Google entry", async ({ page }) => {
  await fake.clearLog();
  await page.goto("/calendar");
  await page.getByTestId("inbox-row-ev-sai").getByTestId("inbox-add").click();
  await hydratedGig(page);
  await expect(page.getByTestId("gig-prefill-note")).toBeVisible();
  await expect(page.getByTestId("gig-name")).toHaveValue(`${SAI} Wedding Shoot`);
  await expect(page.getByTestId("gig-client")).toHaveValue(/\d+/);
  await expect(page.getByTestId("gig-client").locator("option:checked")).toContainText(SAI);
  await expect(page.getByTestId("gig-date")).toHaveValue(D(10));
  await expect(page.getByTestId("gig-time")).toHaveValue("AM");
  await expect(page.getByTestId("gig-location")).toHaveValue("Putrajaya");
  await expect(page.getByTestId("gig-notes")).toHaveValue("Bring the 35mm");
  await expect(page.getByTestId("gig-start-time")).toHaveValue("09:30");
  await expect(page.getByTestId("gig-end-time")).toHaveValue("14:00");
  await page.getByTestId("gig-amount").fill("900");
  made.gigs.push(`${SAI} Wedding Shoot`);
  await page.getByTestId("gig-save").click();
  await expectSaved(page);
  await expect(page.getByTestId("toast")).toHaveText("Saved and added to your calendar");
  const g = await gigRow(`${SAI} Wedding Shoot`);
  expect(g.start_time.slice(0, 5)).toBe("09:30");
  const [link] = await sql<any>("select * from calendar_links where google_event_id = 'ev-sai'");
  expect(link.kind).toBe("gig");
  expect(link.gig_id).toBe(g.id);
  expect((await fake.writes("POST")).length).toBe(0);
  expect((await fake.writes("PATCH")).length).toBe(0);
  await page.goto("/calendar");
  await expect(page.getByTestId("inbox-row-ev-sai")).toHaveCount(0);
  // The next entry for the same client starts from that last job's price and role.
  await page.goto(`/gigs/new?cal=${encodeURIComponent(link.google_calendar_id)}&ev=ev-sai`);
  await hydratedGig(page);
  await expect(page.getByTestId("gig-amount")).toHaveValue("900.00");
  await expect(page.getByTestId("gig-prefill-note")).toContainText("price and role come from your last job");
});

test("Add (own project) prefills the booking form and links it", async ({ page }) => {
  await page.goto("/calendar");
  await page.getByTestId("inbox-row-ev-own").getByTestId("inbox-add").click();
  await expect(page.getByTestId("booking-prefill-note")).toBeVisible();
  await expect(page.getByTestId("booking-title")).toHaveValue(`${WED} wedding`);
  await expect(page.getByTestId("booking-client").locator("option:checked")).toContainText(WED);
  await expect(page.getByTestId("booking-event-label-0")).toHaveValue(`${WED} wedding`);
  await expect(page.getByTestId("booking-event-date-0")).toHaveValue(D(12));
  await expect(page.getByTestId("booking-event-start-0")).toHaveValue("16:00");
  await expect(page.getByTestId("booking-event-end-0")).toHaveValue("20:00");
  await expect(page.getByTestId("booking-event-venue-0")).toHaveValue("Shah Alam");
  made.bookings.push(`${WED} wedding`);
  await fake.clearLog();
  await page.getByTestId("booking-save").click();
  await page.waitForURL(/\/bookings\/\d+\?cal=linked$/);
  await expect(page.getByTestId("calendar-notice")).toContainText("Linked");
  const [link] = await sql<any>("select * from calendar_links where google_event_id = 'ev-own'");
  expect(link.kind).toBe("booking");
  expect(link.booking_id).toBeGreaterThan(0);
  expect((await fake.writes("POST")).length).toBe(0);
  await page.goto("/calendar");
  await expect(page.getByTestId("inbox-row-ev-own")).toHaveCount(0);
});

test("Ignore removes an entry for good, Restore brings it back", async ({ page }) => {
  await page.goto("/calendar");
  await page.getByTestId("inbox-row-ev-unknown").getByTestId("inbox-ignore").click();
  await expect(page.getByTestId("inbox-row-ev-unknown")).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("inbox-row-ev-unknown")).toHaveCount(0);
  await page.getByTestId("inbox-ignored").locator("summary").click();
  await expect(page.getByTestId("inbox-ignored")).toContainText("Corporate portraits");
  await page.locator('[data-testid^="ignored-restore-"]').first().click();
  await expect(page.getByTestId("inbox-row-ev-unknown")).toBeVisible();
});

test("an entry that matches a job already in the app is flagged and can be linked instead of duplicated", async ({ page }) => {
  const existing = uid("Hartono Gala");
  await newGig(page, { name: existing, owner: "Hartono", date: D(30), time: "PM", amount: "300" });
  await sql("delete from calendar_links where gig_id = $1", [(await gigRow(existing)).id]); // as if it had been typed in before Google was connected
  await fake.setEvents([
    ...(await fake.events()).filter((e) => (e.id as string).startsWith("ev-")),
    gev({ id: "ev-dup", summary: existing, date: D(30), start: "19:00", end: "23:00", colorId: "5" }),
  ]);
  await page.goto("/calendar");
  const row = page.getByTestId("inbox-row-ev-dup");
  await expect(row.getByTestId("inbox-dup")).toContainText("Looks already added");
  await expect(row.getByTestId("inbox-dup")).toContainText(existing);
  await expect(row.getByTestId("inbox-add")).toHaveText("Add anyway");
  await row.getByTestId("inbox-link-existing").click();
  await expect(row).toHaveCount(0);
  const [link] = await sql<any>("select l.*, g.name from calendar_links l join freelance_gigs g on g.id = l.gig_id where l.google_event_id = 'ev-dup'");
  expect(link.name).toBe(existing);
  expect((await sql("select 1 from freelance_gigs where name = $1", [existing])).length).toBe(1);
});

test("creating and editing a job writes the right entry to Google Calendar", async ({ page }) => {
  await fake.setEvents([]);
  await fake.clearLog();
  // No exact time: the PM default window is used and the description says so.
  const a = uid("Launch Day");
  await newGig(page, { name: a, owner: "Acme Co", date: D(40), time: "PM", amount: "1200.50", location: "Mid Valley", contact: "Mei 012-3456789", role: "2nd Shooter" });
  await expect(page.getByTestId("calendar-notice")).toContainText("Added to Google Calendar");
  let evs = await fake.events();
  expect(evs.length).toBe(1);
  expect(evs[0]).toMatchObject({ summary: `Acme Co – ${a}`, colorId: "5", location: "Mid Valley" });
  expect(evs[0].start).toMatchObject({ dateTime: `${D(40)}T17:00:00`, timeZone: "Asia/Kuala_Lumpur" });
  expect(evs[0].end).toMatchObject({ dateTime: `${D(40)}T22:00:00`, timeZone: "Asia/Kuala_Lumpur" });
  expect(evs[0].description).toContain("default PM window");
  expect(evs[0].description).toContain("RM 1,200.50");
  expect(evs[0].description).toContain("2nd Shooter");
  expect(evs[0].description).toContain("Mei 012-3456789");
  expect(evs[0].description).toMatch(/\/gigs\/\d+\/edit/);

  // Exact times win over AM/PM, and the title already naming the client is not prefixed again.
  const b = uid("Beta");
  await newGig(page, { name: `${b} Beta Corp launch`, owner: `${b} Beta Corp`, date: D(41), amount: "100", start: "08:15", end: "10:45" });
  const row = await gigRow(`${b} Beta Corp launch`);
  expect(row.shoot_time).toBe("AM");
  evs = await fake.events();
  const beta = evs.find((e) => String(e.summary).includes("Beta Corp launch"))!;
  expect(beta.summary).toBe(`${b} Beta Corp launch`);
  expect(beta.start.dateTime).toBe(`${D(41)}T08:15:00`);
  expect(beta.end.dateTime).toBe(`${D(41)}T10:45:00`);
  expect(beta.description).not.toContain("default");

  // Editing patches the same entry (no second one) and does not repaint the colour.
  await fake.clearLog();
  const g = await gigRow(a);
  await page.goto(`/gigs/${g.id}/edit`);
  await hydratedGig(page);
  await page.getByTestId("gig-date").fill(D(42));
  await page.getByTestId("gig-time").selectOption("AM");
  await page.getByTestId("gig-save").click();
  await expect(page.getByTestId("calendar-notice")).toContainText("Calendar entry updated");
  expect((await fake.writes("POST")).length).toBe(0);
  const patches = await fake.writes("PATCH");
  expect(patches.length).toBe(1);
  expect(patches[0].body).not.toHaveProperty("colorId");
  evs = await fake.events();
  expect(evs.filter((e) => String(e.summary).includes(a)).length).toBe(1);
  const moved = evs.find((e) => String(e.summary).includes(a))!;
  expect(moved.start.dateTime).toBe(`${D(42)}T09:00:00`);
  expect(moved.colorId).toBe("5");
  // The job page's manual button agrees: it now says "Update calendar entry".
  await page.goto(`/gigs/${g.id}/edit`);
  await expect(page.getByTestId("calendar-sync")).toHaveText("Update calendar entry");
  // It is hidden from the inbox because it is linked.
  await page.goto("/calendar");
  await expect(page.locator('[data-testid^="inbox-row-"]').filter({ hasText: a })).toHaveCount(0);
});

test("creating a booking writes one entry per event in the Own project colour; cancelling leaves a note", async ({ page }) => {
  await fake.clearLog();
  const t = uid("Kavita Engagement");
  made.bookings.push(t);
  await page.goto("/bookings/new");
  await page.waitForFunction(() => !!document.querySelector("[data-testid=booking-form]"));
  await fillBooking(page, { title: t, events: [
    { label: "Ceremony", date: D(50), start: "10:00", end: "12:00", venue: "Temple Hall" },
    { label: "Dinner", date: D(50), start: "19:00", end: "22:30", venue: "Grand Ballroom" },
  ] });
  await page.getByTestId("booking-save").click();
  await page.waitForURL(/\/bookings\/(\d+)\?cal=created$/);
  const bid = Number(page.url().match(/bookings\/(\d+)/)![1]);
  const evs = (await fake.events()).filter((e) => String(e.summary).startsWith(t));
  expect(evs.map((e) => e.summary).sort()).toEqual([`${t} – Ceremony`, `${t} – Dinner`]);
  for (const e of evs) expect(e.colorId).toBe("11");
  expect(evs.find((e) => String(e.summary).endsWith("Dinner"))!.start.dateTime).toBe(`${D(50)}T19:00:00`);
  expect(evs.find((e) => String(e.summary).endsWith("Dinner"))!.location).toBe("Grand Ballroom");
  expect((await sql("select 1 from calendar_links where booking_id = $1", [bid])).length).toBe(2);

  // Editing the booking patches both entries; nothing new is created.
  await fake.clearLog();
  await page.goto(`/bookings/${bid}/edit`);
  await page.waitForFunction(() => !!document.querySelector("[data-testid=booking-form]"));
  await page.getByTestId("booking-event-venue-0").fill("Main Hall");
  await page.getByTestId("booking-save").click();
  await page.waitForURL(/\/bookings\/\d+\?cal=updated$/);
  expect((await fake.writes("POST")).length).toBe(0);
  expect((await fake.writes("PATCH")).length).toBe(2);

  // Cancelling keeps the entries and leaves a note in them.
  await page.goto(`/bookings/${bid}/edit`);
  await page.waitForFunction(() => !!document.querySelector("[data-testid=booking-form]"));
  await page.getByTestId("booking-status").selectOption("cancelled");
  await page.getByTestId("booking-save").click();
  await page.waitForURL(/\/bookings\/\d+\?cal=updated$/);
  const after = (await fake.events()).filter((e) => String(e.summary).startsWith(t));
  expect(after.length).toBe(2);
  for (const e of after) expect(e.description).toContain("Cancelled in Darkroom Ledger");

  // The explicit button removes the Google entries (the booking stays).
  page.once("dialog", (d) => d.accept());
  await page.getByTestId("calendar-remove").click();
  await expect(page.getByTestId("calendar-sync")).toHaveText("Add to Google Calendar");
  expect((await fake.events()).filter((e) => String(e.summary).startsWith(t)).length).toBe(0);
  expect((await sql("select 1 from calendar_links where booking_id = $1", [bid])).length).toBe(0);
  expect((await sql("select 1 from bookings where id = $1", [bid])).length).toBe(1);
});

test("deleting a job offers (never forces) deleting its calendar entry", async ({ page }) => {
  const keep = uid("Keep Entry"), drop = uid("Drop Entry");
  await newGig(page, { name: keep, owner: "Zed", date: D(60), time: "AM", amount: "10" });
  await newGig(page, { name: drop, owner: "Zed", date: D(61), time: "AM", amount: "10" });
  const before = (await fake.events()).length;
  const k = await gigRow(keep), d = await gigRow(drop);
  await page.goto(`/gigs/${k.id}/edit`);
  await page.getByTestId("gig-delete").click();
  await expect(page).toHaveURL(/deleted=1/);
  expect((await fake.events()).length).toBe(before); // the checkbox was left alone: Google keeps its entry
  await page.goto(`/gigs/${d.id}/edit`);
  await page.getByTestId("gig-delete-calendar").check();
  await page.getByTestId("gig-delete").click();
  await expect(page).toHaveURL(/deleted=1/);
  expect((await fake.events()).length).toBe(before - 1);
  // The kept entry has no job any more, so it is offered in the inbox again.
  await page.goto("/calendar");
  await expect(page.locator('[data-testid^="inbox-row-"]').filter({ hasText: keep })).toHaveCount(1);
});

test("a Google failure never blocks saving; Retry fixes it later", async ({ page }) => {
  await fake.config({ failWrites: true });
  const name = uid("Offline Job");
  await newGig(page, { name, owner: "Net Down", date: D(70), time: "PM", amount: "250" });
  expect((await gigRow(name)).id).toBeGreaterThan(0); // saved
  await expect(page.getByTestId("toast")).toContainText("Saved");
  await expect(page.getByTestId("calendar-fail")).toContainText("Saved, but the calendar entry failed");
  const [c] = await sql<any>("select last_error from google_connections");
  expect(c.last_error).toContain("Google Calendar error (500)");
  await fake.config({ failWrites: false });
  await page.getByTestId("calendar-retry").click();
  await expect.poll(async () => (await fake.events()).filter((e) => String(e.summary).includes(name)).length).toBe(1);
  const [c2] = await sql<any>("select last_error from google_connections");
  expect(c2.last_error).toBeNull();
});

test("changed in Google: explicit choices, never silent", async ({ page }) => {
  const name = uid("Move Me");
  await newGig(page, { name, owner: "Mover", date: D(80), time: "AM", amount: "50", location: "Old Place" });
  const g = await gigRow(name);
  const [link] = await sql<any>("select * from calendar_links where gig_id = $1", [g.id]);
  // The owner drags the entry to another day and edits the location in Google Calendar.
  await fake.edit(link.google_event_id, { start: { dateTime: `${D(82)}T15:00:00+08:00` }, end: { dateTime: `${D(82)}T17:00:00+08:00` }, location: "New Place" });
  await page.goto("/calendar");
  const panel = page.getByTestId(`cal-changed-${link.id}`);
  await expect(panel).toContainText("Calendar changed");
  await expect(page.getByTestId(`cal-changed-${link.id}-location`)).toHaveText("New Place");
  expect((await gigRow(name)).shoot_date).toBe(D(80)); // nothing happened by itself
  // The job page shows the same choices.
  await page.goto(`/gigs/${g.id}/edit`);
  await expect(page.getByTestId(`cal-changed-${link.id}`)).toBeVisible();
  await page.getByTestId(`cal-update-app-${link.id}`).click();
  await expect(page.getByTestId(`cal-changed-${link.id}`)).toHaveCount(0);
  const after = await gigRow(name);
  expect(after.shoot_date).toBe(D(82));
  expect(after.start_time.slice(0, 5)).toBe("15:00");
  expect(after.shoot_time).toBe("PM");
  expect(after.location).toBe("New Place");
  // Changed again: this time the app wins and Google is patched back.
  await fake.edit(link.google_event_id, { location: "Third Place" });
  await page.goto(`/gigs/${g.id}/edit`);
  await page.getByTestId(`cal-update-cal-${link.id}`).click();
  await expect(page.getByTestId(`cal-changed-${link.id}`)).toHaveCount(0);
  const ev = (await fake.events()).find((e) => e.id === link.google_event_id)!;
  expect(ev.location).toBe("New Place");
  // And "Keep as it is" accepts Google's version as the new baseline without touching the app.
  await fake.edit(link.google_event_id, { location: "Fourth Place" });
  await page.goto(`/gigs/${g.id}/edit`);
  await page.getByTestId(`cal-keep-${link.id}`).click();
  await expect(page.getByTestId(`cal-changed-${link.id}`)).toHaveCount(0);
  expect((await gigRow(name)).location).toBe("New Place");
});

test("no token ever reaches a page, a response, a backup or a CSV", async ({ page, request }) => {
  const secrets = [REFRESH_SECRET, "fake-access-token", "fake-client-secret"];
  const bodies: string[] = [];
  for (const url of ["/settings", "/calendar", "/", "/own", "/freelance", "/api/google/pending", "/settings/backup",
    "/settings/export/summary.csv?year=2026", "/settings/export/invoices.csv?year=2026", "/settings/export/payments.csv?year=2026", "/settings/export/expenses.csv?year=2026"]) {
    const r = await request.get(url);
    bodies.push(await r.text());
  }
  const [g] = await sql<any>("select id from freelance_gigs order by id desc limit 1");
  await page.goto(`/gigs/${g.id}/edit`);
  bodies.push(await page.content());
  for (const b of bodies) for (const s of secrets) expect(b).not.toContain(s);
  const backup = JSON.parse(bodies[6]);
  expect(Object.keys(backup.tables)).not.toContain("google_connections");
  expect(JSON.stringify(backup)).not.toContain("refresh_token");
  expect(Object.keys(backup.tables)).toContain("calendar_links"); // harmless bookkeeping is kept
  // The /api/google routes need the app login.
  const anon = await pwRequest.newContext({ baseURL: page.url().split("/gigs")[0], storageState: { cookies: [], origins: [] } });
  expect((await anon.get("/api/google/pending")).status()).toBe(401);
  expect((await anon.get("/api/google/start", { maxRedirects: 0 })).status()).toBe(401);
  await anon.dispose();
});

test("expired Google access shows a clear reconnect prompt and never blocks the app", async ({ page }) => {
  await fake.config({ invalidGrant: true });
  await fake.expire();
  await page.goto("/calendar");
  await expect(page.getByTestId("inbox-reconnect")).toBeVisible();
  const [c] = await sql<any>("select needs_reconnect, access_token_enc from google_connections");
  expect(c.needs_reconnect).toBe(true);
  expect(c.access_token_enc).toBeNull();
  await page.goto("/settings?advanced=1");
  await expect(page.getByTestId("gcal-reconnect")).toBeVisible();
  // Saving a job still works.
  const name = uid("While Expired");
  await newGig(page, { name, owner: "Expired Co", date: D(90), time: "AM", amount: "5" });
  expect((await gigRow(name)).id).toBeGreaterThan(0);
  await page.goto("/");
  await expect(page.getByTestId("home-calendar-line")).toContainText("Reconnect");
  // Home shows a banner with a Reconnect button that starts the Google sign-in
  await expect(page.getByTestId("home-google-banner")).toContainText("Google Calendar is disconnected");
  await expect(page.getByTestId("home-google-reconnect")).toHaveAttribute("href", "/api/google/start");
  // Reconnecting clears it.
  await fake.config({ invalidGrant: false });
  await page.goto("/settings?advanced=1");
  await page.getByTestId("gcal-reconnect-btn").click();
  await expect(page).toHaveURL(/gcal=connected/);
  await expect(page.getByTestId("gcal-reconnect")).toHaveCount(0);
  const [c2] = await sql<any>("select needs_reconnect from google_connections");
  expect(c2.needs_reconnect).toBe(false);
});

test("phone layout (390px): inbox and settings card fit, taps are 44px", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, storageState: "e2e/.auth/user.json", baseURL: `http://localhost:${process.env.E2E_PORT ?? 3100}` });
  const page = await ctx.newPage();
  await fake.setEvents([gev({ id: "ev-m", summary: "A very long wedding shoot title that has to wrap nicely on a phone screen", date: D(5), start: "09:00", end: "12:00", colorId: "5", location: "Some long venue name, Kuala Lumpur" })]);
  await page.goto("/calendar");
  const row = page.getByTestId("inbox-row-ev-m");
  await expect(row).toBeVisible();
  for (const id of ["inbox-add", "inbox-wrong-type", "inbox-ignore"]) {
    const box = (await row.getByTestId(id).boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.goto("/settings?advanced=1");
  await expect(page.getByTestId("gcal-card")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  for (const id of ["gcal-save", "gcal-disconnect", "gcal-colour-5"]) {
    const box = (await page.getByTestId(id).boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
  await ctx.close();
});

test("disconnect revokes the grant at Google and clears the connection", async ({ page }) => {
  await page.goto("/settings?advanced=1");
  page.once("dialog", (d) => d.accept());
  await page.getByTestId("gcal-disconnect").click();
  await expect(page.getByTestId("gcal-not-connected")).toBeVisible();
  expect((await fake.state()).revoked).toEqual([REFRESH_SECRET]);
  expect((await sql("select 1 from google_connections")).length).toBe(0);
  await page.goto("/");
  await expect(page.getByTestId("home-calendar")).toHaveCount(0);
});
