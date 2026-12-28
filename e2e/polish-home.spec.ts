import { test, expect, type Page } from "@playwright/test";
import { uid } from "./helpers";
import { sql } from "./dbx";
import { kl, parseRm } from "./docs";

// Polish round, slice B (items 4 to 9): Home and Freelance.
const TAG = uid("PH").replace(" ", "");

async function cleanup() {
  const gigs = "select id from freelance_gigs where name like $1 or owner_name like $1";
  await sql(`delete from documents where gig_id in (${gigs}) or client_id in (select id from clients where name like $1)`, [`${TAG}%`]);
  await sql("delete from freelance_gigs where name like $1 or owner_name like $1", [`${TAG}%`]);
  await sql("delete from clients where name like $1", [`${TAG}%`]);
}
test.beforeAll(cleanup);
test.afterAll(cleanup);

type Seed = { date?: string | null; done?: boolean; paid?: boolean; amount?: number; clientId?: number | null; contact?: string; location?: string };
async function gig(name: string, o: Seed = {}) {
  const [r] = await sql<{ id: number }>(
    `insert into freelance_gigs (name, owner_name, shoot_date, done, paid, payment_amount, client_id, owner_contact, location)
     values ($1,$1,$2,$3,$4,$5,$6,$7,$8) returning id`,
    [name, o.date === undefined ? kl(-3) : o.date, !!o.done, !!o.paid, o.amount ?? 100, o.clientId ?? null, o.contact ?? "", o.location ?? ""]);
  return r.id;
}
async function client(name: string, phone: string | null = null, kind = "freelance") {
  const [r] = await sql<{ id: number }>("insert into clients (name, kind, phone) values ($1,$2,$3) returning id", [name, kind, phone]);
  return r.id;
}
async function doc(type: "invoice" | "quote", number: string, o: { clientId: number; status: string; rate: number; gigId?: number | null; due?: string; paid?: number }) {
  const [d] = await sql<{ id: number }>(
    `insert into documents (doc_type, number, status, client_id, gig_id, issue_date, due_date) values ($1,$2,$3,$4,$5,$6,$7) returning id`,
    [type, number, o.status, o.clientId, o.gigId ?? null, kl(-30), o.due ?? kl(10)]);
  await sql("insert into document_items (document_id, position, description, qty, rate) values ($1, 0, 'Coverage', 1, $2)", [d.id, o.rate]);
  if (o.paid) await sql("insert into payments (document_id, amount, paid_date) values ($1, $2, $3)", [d.id, o.paid, kl(-1)]);
  return d.id;
}
const phoneOf = async (id: number) => (await sql<{ phone: string | null }>("select phone from clients where id = $1", [id]))[0].phone;
const header = async (page: Page) => {
  await page.goto("/freelance");
  return {
    collect: parseRm(await page.getByTestId("gigs-unpaid-total").innerText()),
    upcoming: parseRm(await page.getByTestId("gigs-upcoming-total").innerText()),
  };
};
const moneyFreelance = async (page: Page) => {
  await page.goto("/earnings");
  const t = (await page.getByTestId("earnings-collect").innerText()).replace(/\s+/g, " ");
  return Number(t.match(/Freelance jobs RM ([\d,.]+)/)![1].replace(/,/g, ""));
};
const hydrated = (page: Page, testid: string) => page.waitForFunction((t) => {
  const el = document.querySelector(`[data-testid="${t}"]`);
  return !!el && Object.keys(el).some((k) => k.startsWith("__reactProps"));
}, testid);
/** Stops wa.me from really opening. */
const noWhatsApp = (page: Page) => page.context().route("https://wa.me/**", (r) => r.fulfill({ body: "ok" }));

test("To collect is finished or invoiced work, Upcoming is the rest, and Money agrees", async ({ page }) => {
  const base = await header(page);
  const money = await moneyFreelance(page);
  await gig(`${TAG} past`, { date: kl(-2), amount: 100.1 });
  await gig(`${TAG} done early`, { date: kl(9), done: true, amount: 200.2 });
  await gig(`${TAG} today`, { date: kl(0), amount: 30.3 });
  await gig(`${TAG} ahead`, { date: kl(9), amount: 40.4 });
  await gig(`${TAG} undated`, { date: null, amount: 5.05 });
  await gig(`${TAG} paid`, { paid: true, amount: 999 });
  const cid = await client(`${TAG} Deposit Co`);
  const invoiced = await gig(`${TAG} invoiced ahead`, { date: kl(20), clientId: cid, amount: 800 });
  await doc("invoice", `${TAG}-INV1`, { clientId: cid, status: "sent", rate: 800, gigId: invoiced, paid: 300 });
  const now = await header(page);
  expect(now.collect - base.collect).toBeCloseTo(100.1 + 200.2 + 500, 2); // the invoice counts its balance only
  expect(now.upcoming - base.upcoming).toBeCloseTo(30.3 + 40.4 + 5.05, 2);
  // together they are every unpaid ringgit
  expect(now.collect + now.upcoming - base.collect - base.upcoming).toBeCloseTo(100.1 + 200.2 + 30.3 + 40.4 + 5.05 + 500, 2);
  // Money lists gig invoices under Invoices; its freelance line is the finished jobs only
  expect((await moneyFreelance(page)) - money).toBeCloseTo(100.1 + 200.2, 2);
  await cleanup();
});

test("a mobile in the job's contact is used and kept, and never replaces a phone", async ({ page }) => {
  await noWhatsApp(page);
  // sending a message keeps it
  const empty = await client(`${TAG} Empty`);
  const a = await gig(`${TAG} msg`, { date: kl(8), clientId: empty, contact: "Aisha · 012-345 6789" });
  await page.goto(`/freelance?q=${encodeURIComponent(`${TAG} msg`)}`);
  await hydrated(page, `gig-message-${a}`);
  await expect(page.getByTestId(`gig-message-${a}`)).toHaveAttribute("href", "https://wa.me/60123456789");
  expect(await phoneOf(empty)).toBeNull();
  await page.getByTestId(`gig-message-${a}`).click();
  await expect.poll(() => phoneOf(empty)).toBe("012-345 6789");

  // saving the job keeps it; a client that has a number keeps its own
  const blank = await client(`${TAG} Blank`, "");
  const has = await client(`${TAG} Has`, "03-1234 5678");
  for (const [cid, expected] of [[blank, "013-222 3333"], [has, "03-1234 5678"]] as const) {
    const id = await gig(`${TAG} save ${cid}`, { clientId: cid, contact: "013-222 3333" });
    await page.goto(`/gigs/${id}/edit`);
    await hydrated(page, "gig-name");
    await page.getByTestId("gig-save").click();
    await expect(page.getByTestId("toast")).toContainText("Saved");
    expect(await phoneOf(cid)).toBe(expected);
  }
  await cleanup();
});

test("phone Home: Needs you comes first with two rows and Show all; wide shows every row", async ({ page }) => {
  const cid = await client(`${TAG} Order`, null, "own");
  for (const n of [1, 2, 3]) await doc("invoice", `${TAG}-O${n}`, { clientId: cid, status: "sent", rate: 10, due: `2001-01-0${n}` });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  const needs = page.getByTestId("home-needs");
  const rows = needs.locator("li:visible");
  await expect(rows).toHaveCount(2);
  expect((await needs.boundingBox())!.y).toBeLessThan((await page.getByTestId("home-month-card").boundingBox())!.y);
  const all = page.getByTestId("needs-show-all");
  await hydrated(page, "needs-show-all");
  const n = Number((await all.innerText()).match(/\((\d+)\)/)![1]);
  await all.click();
  await expect(rows).toHaveCount(await needs.locator("li").count());
  expect(n).toBeGreaterThanOrEqual(3);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(all).toBeHidden();
  await expect(rows).toHaveCount(await needs.locator("li").count());
  await cleanup();
});

test("Home chases an overdue invoice, asks for a missing number, and lists accepted quotes", async ({ page }) => {
  await noWhatsApp(page);
  const withPhone = await client(`${TAG} Chase`, "012-999 8888", "own");
  const noPhone = await client(`${TAG} Silent`, null, "own");
  const a = await doc("invoice", `${TAG}-C1`, { clientId: withPhone, status: "sent", rate: 10, due: "2000-01-01" });
  const b = await doc("invoice", `${TAG}-C2`, { clientId: noPhone, status: "sent", rate: 10, due: "2000-01-02" });
  const q = await doc("quote", `${TAG}-QUO1`, { clientId: withPhone, status: "accepted", rate: 1500 });
  await page.goto("/");
  await expect(page.getByTestId(`need-quo-${q}`)).toContainText(`${TAG}-QUO1 accepted: send the deposit invoice`);
  await expect(page.getByTestId(`need-quo-${q}`)).toHaveAttribute("href", `/quotes/${q}`);
  await expect(page.getByTestId(`need-addphone-${b}`)).toHaveAttribute("href", `/clients/${noPhone}`);
  const chase = page.getByTestId(`need-chase-${a}`);
  await expect(chase).toHaveAttribute("href", /^https:\/\/wa\.me\/60129998888\?text=/);
  await hydrated(page, `need-chase-${a}`);
  await chase.click();
  await expect.poll(async () => (await sql<{ reminder_count: number }>("select reminder_count from documents where id = $1", [a]))[0].reminder_count).toBe(1);
  await cleanup();
});

test("Add job on a tapped day opens either form with that date", async ({ page }) => {
  const busy = kl(0);
  await gig(`${TAG} busy`, { date: busy });
  for (const [kind, field] of [["freelance", "gig-date"], ["own", "booking-event-date-0"]] as const) {
    await page.goto("/");
    await hydrated(page, `day-${busy}`);
    await page.getByTestId(`day-${busy}`).click();
    const add = page.getByTestId("day-add");
    await expect(add).toHaveText(`Add job on ${new Date(`${busy}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}`);
    await add.click();
    await page.getByTestId(`newjob-kind-${kind}`).click();
    await expect(page).toHaveURL(new RegExp(`/${kind}/new\\?date=${busy}$`));
    await expect(page.getByTestId(field)).toHaveValue(busy);
  }
  await cleanup();
});

test("upcoming card: Directions and Message before the shoot day, the rest folded; job page shows all four", async ({ page }) => {
  const cid = await client(`${TAG} Card`, "012-111 2222");
  const ahead = await gig(`${TAG} card ahead`, { date: kl(5), clientId: cid, location: "Dewan Jubli, Ipoh" });
  const bare = await gig(`${TAG} card bare`, { date: kl(6) });
  const today = await gig(`${TAG} card today`, { date: kl(0), clientId: cid, location: "Ipoh" });
  await page.goto(`/freelance?q=${encodeURIComponent(`${TAG} card`)}`);
  await expect(page.getByTestId(`gig-directions-${ahead}`)).toHaveAttribute("href", "https://www.google.com/maps/search/?api=1&query=Dewan%20Jubli%2C%20Ipoh");
  await expect(page.getByTestId(`gig-message-${ahead}`)).toHaveAttribute("href", "https://wa.me/60121112222");
  for (const b of ["done", "photos", "paid"]) await expect(page.getByTestId(`gig-${b}-${ahead}`)).toBeHidden();
  await expect(page.getByTestId(`gig-directions-${bare}`)).toHaveCount(0);
  await expect(page.getByTestId(`gig-message-${bare}`)).toHaveCount(0);
  await page.getByTestId(`gig-update-${ahead}`).click();
  for (const b of ["done", "photos", "paid"]) await expect(page.getByTestId(`gig-${b}-${ahead}`)).toBeVisible();
  // from the shoot day on the card is as before
  await expect(page.getByTestId(`gig-done-${today}`)).toBeVisible();
  await expect(page.getByTestId(`gig-update-${today}`)).toHaveCount(0);
  await page.goto(`/freelance/${ahead}`);
  for (const b of ["done", "photos", "paid"]) await expect(page.getByTestId(`detail-gig-${b}-${ahead}`)).toBeVisible();
  await expect(page.getByTestId("gig-detail").getByTestId("detail-gig-create-invoice")).toBeVisible();
  await cleanup();
});

test("changing who hired me drops the contact filled in from the first client", async ({ page }) => {
  const tag = `Swap ${Date.now()}`;
  const [a] = await sql<{ id: number }>("insert into clients (name, kind, phone) values ($1, 'freelance', '012-345 6789') returning id", [`${tag} A`]);
  await sql("insert into clients (name, kind) values ($1, 'freelance')", [`${tag} B`]);
  await page.goto(`/freelance/new?client=${a.id}`, { waitUntil: "networkidle" });
  await expect(page.getByTestId("gig-contact")).toHaveValue(/012-345 6789/);
  await page.getByTestId("gig-owner").fill(`${tag} B`);
  await expect(page.getByTestId("gig-contact")).toHaveValue("");
});
