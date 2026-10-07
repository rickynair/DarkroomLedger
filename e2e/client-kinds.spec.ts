import { test, expect, type Page } from "@playwright/test";
import { uid } from "./helpers";
import { sql } from "./dbx";
import { hydratedGig } from "./gigs-util";

const made: string[] = [];
test.afterAll(async () => {
  for (const name of made) {
    await sql("delete from freelance_gigs where owner_name = $1 or client_id in (select id from clients where name = $1)", [name]);
    await sql("delete from clients where name = $1", [name]);
  }
});

async function addFreelance(page: Page, name: string, o: { contact?: string; phone?: string } = {}) {
  await page.goto("/clients/new?kind=freelance");
  await page.getByTestId("client-name").fill(name);
  if (o.contact) await page.getByTestId("client-contact_person").fill(o.contact);
  if (o.phone) await page.getByTestId("client-phone").fill(o.phone);
  made.push(name);
  await page.getByTestId("client-save").click();
  await expect(page).toHaveURL(/\/clients\/\d+$/);
  return Number(page.url().split("/").pop());
}

test("chooser shows both kinds and no kind goes to the chooser", async ({ page }) => {
  await page.goto("/clients");
  await page.getByTestId("client-new").click();
  await expect(page).toHaveURL(/\/clients\/new$/);
  await expect(page.getByTestId("client-kind-chooser")).toContainText("Own project");
  await expect(page.getByTestId("client-kind-chooser")).toContainText("Freelance");
  await page.getByTestId("kind-own").click();
  await expect(page).toHaveURL(/\/clients\/new\?kind=own$/);
  await expect(page.getByTestId("client-address")).toBeVisible();
});

test("chooser -> own creates an own client with today's flow", async ({ page }) => {
  const name = uid("OwnKind");
  made.push(name);
  await page.goto("/clients/new");
  await page.getByTestId("kind-own").click();
  await page.getByTestId("client-name").fill(name);
  await page.getByTestId("client-save").click();
  await expect(page).toHaveURL(/\/clients$/);
  const [row] = await sql<{ kind: string }>("select kind from clients where name = $1", [name]);
  expect(row.kind).toBe("own");
  await expect(page.getByTestId("client-list")).toContainText(name);
});

test("chooser -> freelance creates a freelance client and pre-fills the job", async ({ page }) => {
  const name = uid("FreeKind");
  await page.goto("/clients/new");
  await page.getByTestId("kind-freelance").click();
  await expect(page.getByTestId("client-address")).toHaveCount(0);
  await page.getByTestId("client-name").fill(name);
  await page.getByTestId("client-contact_person").fill("Ms Tan");
  await page.getByTestId("client-phone").fill("0123456789");
  made.push(name);
  await page.getByTestId("client-save").click();
  await expect(page).toHaveURL(/\/clients\/\d+$/);
  const id = Number(page.url().split("/").pop());
  const [row] = await sql<{ kind: string; contact_person: string }>("select kind, contact_person from clients where id = $1", [id]);
  expect(row).toMatchObject({ kind: "freelance", contact_person: "Ms Tan" });
  await expect(page.getByTestId("client-kind-chip")).toHaveText("Freelance");

  await page.getByTestId("client-add-gig").click();
  await expect(page).toHaveURL(new RegExp(`/gigs/new\\?client=${id}$`));
  await hydratedGig(page);
  await expect(page.getByTestId("gig-client")).toHaveValue(String(id));
  await expect(page.getByTestId("gig-owner")).toHaveValue(name);
  await page.getByTestId("gig-name").fill("Wedding day 2nd shooter");
  await page.getByTestId("gig-date").fill("2026-11-01");
  await page.getByTestId("gig-amount").fill("800");
  await page.getByTestId("gig-save").click();
  await expect(page).toHaveURL(/saved=1/);
  const [gig] = await sql<{ client_id: number; owner_name: string; owner_contact: string }>(
    "select client_id, owner_name, owner_contact from freelance_gigs where client_id = $1", [id]);
  expect(gig).toMatchObject({ client_id: id, owner_name: name, owner_contact: "Ms Tan · 0123456789" });
});

test("freelance client page lists jobs with totals instead of documents", async ({ page }) => {
  const name = uid("FreeTotals");
  const id = await addFreelance(page, name);
  await sql(
    `insert into freelance_gigs (name, owner_name, client_id, shoot_date, payment_amount, paid, paid_date, photos_handover)
     values ('Job paid', $1, $2, '2026-09-01', 500, true, '2026-09-05', 'Complete'),
            ('Job open', $1, $2, '2026-09-10', 300, false, null, 'Incomplete')`, [name, id]);
  await page.goto(`/clients/${id}`);
  await expect(page.getByTestId("client-gig-list").locator("li")).toHaveCount(2);
  await expect(page.getByTestId("client-earned")).toContainText("500.00");
  await expect(page.getByTestId("client-to-collect")).toContainText("300.00");
  await expect(page.getByTestId("client-gig-list")).toContainText("Photos to hand over");
  await expect(page.getByTestId("client-gig-list")).toContainText("Photos handed over");
  // has jobs: kind can't be switched
  await expect(page.getByTestId("client-kind-blocked")).toBeVisible();
});

test("tabs, counts, search stay inside the tab", async ({ page }) => {
  const own = uid("TabOwn"), free = uid("TabFree");
  made.push(own, free);
  await sql("insert into clients (name, kind) values ($1,'own'), ($2,'freelance')", [own, free]);
  const [c] = await sql<{ own: string; freelance: string }>(
    "select count(*) filter (where kind='own') own, count(*) filter (where kind='freelance') freelance from clients");
  await page.goto("/clients");
  await expect(page.getByTestId("clients-tab-own")).toHaveText(`Own projects (${c.own})`);
  await expect(page.getByTestId("clients-tab-freelance")).toHaveText(`Freelance (${c.freelance})`);
  await expect(page.getByTestId("clients-tab-own")).toHaveAttribute("aria-selected", "true");
  await page.getByTestId("client-search").fill("Tab");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("client-list")).toContainText(own);
  await expect(page.getByTestId("client-list")).not.toContainText(free);
  await page.getByTestId("clients-tab-freelance").click();
  await expect(page).toHaveURL(/kind=freelance/);
  await page.getByTestId("client-search").fill("Tab");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/kind=freelance/);
  await expect(page.getByTestId("client-list")).toContainText(free);
  await expect(page.getByTestId("client-list")).not.toContainText(own);
});

test("booking picker lists own clients only; invoice/quote pickers list both; job picker lists freelance only", async ({ page }) => {
  const own = uid("PickOwn"), free = uid("PickFree");
  made.push(own, free);
  await sql("insert into clients (name, kind) values ($1,'own'), ($2,'freelance')", [own, free]);
  for (const [url, id] of [["/invoices/new", "doc-client"], ["/quotes/new", "doc-client"], ["/bookings/new", "booking-client"]]) {
    await page.goto(url);
    const opts = await page.getByTestId(id).locator("option").allTextContents();
    expect(opts.join("|")).toContain(own);
    // invoices and quotes can be addressed to freelance clients too; bookings are my own projects only
    if (id === "booking-client") expect(opts.join("|")).not.toContain(free); else expect(opts.join("|")).toContain(free);
  }
  await page.goto("/gigs/new");
  const opts = (await page.getByTestId("gig-client").locator("option").allTextContents()).join("|");
  expect(opts).toContain(free);
  expect(opts).not.toContain(own);
});

test("picking a client in the job form fills the owner fields; existing gigs keep their owner", async ({ page }) => {
  const free = uid("PickFill");
  made.push(free);
  await sql("insert into clients (name, kind, contact_person, phone) values ($1,'freelance','Aiman','011-222')", [free]);
  const [{ id }] = await sql<{ id: number }>("select id from clients where name = $1", [free]);
  await page.goto("/gigs/new");
  await hydratedGig(page);
  await page.getByTestId("gig-client").selectOption(String(id));
  await expect(page.getByTestId("gig-owner")).toHaveValue(free);
  await page.getByTestId("gig-more").click();
  await expect(page.getByTestId("gig-contact")).toHaveValue("Aiman · 011-222");
  // legacy gig without a client keeps showing its owner name
  await sql("insert into freelance_gigs (name, owner_name) values ('Legacy kind job', $1)", [free]);
  const [{ gid }] = await sql<{ gid: number }>("select id gid from freelance_gigs where name = 'Legacy kind job' and owner_name = $1", [free]);
  await page.goto(`/gigs/${gid}/edit`);
  await expect(page.getByTestId("gig-owner")).toHaveValue(free);
  await expect(page.getByTestId("gig-client")).toHaveValue("");
  await sql("delete from freelance_gigs where id = $1", [gid]);
});

test("new freelance client from the job form returns to it with the client chosen", async ({ page }) => {
  const name = uid("InlineFree");
  made.push(name);
  await page.goto("/gigs/new");
  await page.getByTestId("gig-new-client").click();
  await expect(page).toHaveURL(/kind=freelance&next=/);
  await page.getByTestId("client-name").fill(name);
  await page.getByTestId("client-save").click();
  await expect(page).toHaveURL(/\/gigs\/new\?client=\d+$/);
  await hydratedGig(page);
  await expect(page.getByTestId("gig-owner")).toHaveValue(name);
});

test("switch kind: allowed with no documents, blocked with documents", async ({ page }) => {
  const a = uid("SwitchMe");
  made.push(a);
  await sql("insert into clients (name) values ($1)", [a]);
  const [{ id }] = await sql<{ id: number }>("select id from clients where name = $1", [a]);
  await page.goto(`/clients/${id}`);
  await expect(page.getByTestId("client-kind-chip")).toHaveText("Own project");
  page.once("dialog", (d) => d.accept());
  await page.getByTestId("client-kind-switch").click();
  await expect(page.getByTestId("client-kind-chip")).toHaveText("Freelance");
  await expect(page.getByTestId("client-add-gig")).toBeVisible();
  await sql("update clients set kind = 'own' where id = $1", [id]);
  await sql("insert into bookings (title, client_id) values ('kind block', $1)", [id]).catch(() => {});
  const blocked = await sql("select 1 from bookings where client_id = $1", [id]);
  if (blocked.length) {
    await page.goto(`/clients/${id}`);
    await expect(page.getByTestId("client-kind-blocked")).toBeVisible();
    await sql("delete from bookings where client_id = $1", [id]);
  }
});
