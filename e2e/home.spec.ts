import { test, expect, type Page } from "@playwright/test";
import { uid } from "./helpers";
import { hydrated, createClient, kl, parseRm, quickInvoice, recordPay } from "./docs";
import { sql } from "./dbx";
import { createBooking, deleteBooking } from "./bk";
import { createGig, deleteGig, gigId } from "./gigs-util";

// Home is a short "needs you" list. The database is shared with other specs, so these tests track data they create (deltas / their own rows).
test.describe.configure({ mode: "serial" });

const received = async (page: Page) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Home" })).toBeVisible();
  return parseRm(await page.getByTestId("stat-paid-month").innerText());
};

test("home: received this month follows payments; an overdue invoice needs you until it is paid", async ({ page }) => {
  const base = await received(page);
  const client = await createClient(page, { name: uid("Dash"), name2: "Board" });
  const a = await quickInvoice(page, { client: client.label, rate: 1000, category: "Wedding Photography", send: true });
  const c = await quickInvoice(page, { client: client.label, rate: 500, category: "Product Photography" });
  // make C the oldest overdue invoice so it is always in the short list
  await page.getByTestId("doc-edit").click();
  await hydrated(page);
  await page.getByTestId("doc-issue-date").fill("2000-12-01");
  await page.getByTestId("doc-due-date").fill("2001-01-01");
  await page.getByTestId("doc-save").click();
  await page.waitForURL(new RegExp(`/invoices/${c.id}$`));
  await page.getByTestId("doc-mark-sent").click();
  await expect(page.getByTestId("doc-status")).toHaveText("Overdue");

  expect(await received(page)).toBeCloseTo(base, 2); // nothing paid yet
  const need = page.getByTestId(`need-inv-${c.id}`);
  await expect(need).toContainText("is overdue");
  await expect(need).toContainText("RM 500.00");
  await expect(page.getByTestId(`need-inv-${a.id}`)).toHaveCount(0); // merely sent, not overdue
  await expect(page.getByTestId("home-all-clear")).toHaveCount(0);
  await need.click();
  await expect(page).toHaveURL(new RegExp(`/invoices/${c.id}$`));

  // a payment this month counts; one dated last month does not
  await page.goto(`/invoices/${a.id}`);
  await recordPay(page, 250);
  await expect(page.getByTestId("payment-ok")).toBeVisible();
  expect(await received(page)).toBeCloseTo(base + 250, 2);
  await page.goto(`/invoices/${a.id}`);
  await recordPay(page, 50, { date: kl(-45) });
  await expect(page.getByTestId("payment-ok")).toBeVisible();
  expect(await received(page)).toBeCloseTo(base + 250, 2);

  // paying the overdue invoice in full takes it off the list
  await page.goto(`/invoices/${c.id}`);
  await recordPay(page, 500);
  await expect(page.getByTestId("doc-status")).toHaveText("Paid");
  expect(await received(page)).toBeCloseTo(base + 750, 2);
  await expect(page.getByTestId(`need-inv-${c.id}`)).toHaveCount(0);
  for (const id of [a.id, c.id]) await sql("delete from documents where id = $1", [id]);
});

test("home: freelance paid jobs count in received, unpaid ones do not", async ({ page }) => {
  const base = await received(page);
  const paidName = uid("HomePaidGig"), unpaidName = uid("HomeUnpaidGig");
  await createGig(page, { name: paidName, amount: "321.50", paid: true, date: kl(0) });
  await createGig(page, { name: unpaidName, amount: "999", date: kl(0) });
  expect(await received(page)).toBeCloseTo(base + 321.5, 2);
  await deleteGig(page, await gigId(page, paidName));
  await deleteGig(page, await gigId(page, unpaidName));
  expect(await received(page)).toBeCloseTo(base, 2);
});

test("home: finished jobs with no invoice need an invoice (own and freelance); invoicing clears them", async ({ page }) => {
  const own = await createBooking(page, { title: uid("DoneOwn"), status: "delivered", events: [{ date: kl(-1) }] });
  const gName = uid("DoneGig");
  await createGig(page, { name: gName, amount: "150", date: kl(-1) });
  const gid = await gigId(page, gName);
  await page.goto("/");
  await expect(page.getByTestId(`need-todo-own-${own}`)).toContainText("shoot finished, no invoice yet");
  await expect(page.getByTestId(`need-todo-gig-${gid}`)).toContainText("Invoice");
  // a job whose shoot is still ahead is not finished
  const ahead = await createBooking(page, { title: uid("Ahead"), status: "confirmed", events: [{ date: kl(4) }] });
  await page.goto("/");
  await expect(page.getByTestId(`need-todo-own-${ahead}`)).toHaveCount(0);
  // marking the freelance job paid removes it
  await page.goto(`/gigs/${gid}/edit`);
  await page.getByTestId("gig-paid").check();
  await page.getByTestId("gig-save").click();
  await expect(page.getByTestId("toast")).toContainText("Saved");
  await page.goto("/");
  await expect(page.getByTestId(`need-todo-gig-${gid}`)).toHaveCount(0);
  for (const id of [own, ahead]) await deleteBooking(page, id);
  await deleteGig(page, gid);
});

test("home: new enquiries and overdue deliveries are listed", async ({ page }) => {
  const enq = await createBooking(page, { title: uid("Enq"), status: "enquiry" });
  const late = await createBooking(page, { title: uid("LateDel"), status: "editing", dueDate: kl(-3) });
  await page.goto("/");
  await expect(page.getByTestId("need-enquiries")).toContainText(/new enquir/);
  await expect(page.getByTestId("need-deliveries")).toContainText("overdue");
  await deleteBooking(page, late);
  await deleteBooking(page, enq);
});

test("home: next shoot shows an upcoming job; quick actions; the old dashboard parts are gone", async ({ page }) => {
  const name = uid("Today");
  await createGig(page, { name, owner: "Today Co", date: kl(0), amount: "100" });
  const id = await gigId(page, name);
  await page.goto("/");
  await expect(page.getByTestId("home-next")).toContainText("Today");
  await expect(page.getByTestId("home-next-link")).toBeVisible();
  // from md up the sidebar holds Add job; it asks Freelance or Own in a dialog
  await expect(page.getByTestId("act-job")).toBeHidden();
  await page.getByTestId("nav-add-job").click();
  await expect(page.getByTestId("newjob-dialog")).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/");
  await page.getByTestId("new-invoice").click();
  await expect(page).toHaveURL(/\/invoices\/new$/);
  await page.goto("/");
  for (const gone of ["home-activity", "home-todo", "home-week", "home-pipeline", "home-ageing", "home-goal", "stat-outstanding"]) await expect(page.getByTestId(gone), gone).toHaveCount(0);
  await expect(page.locator('[data-testid^="tile-"]')).toHaveCount(0);
  await page.getByTestId("home-month").click();
  await expect(page).toHaveURL(/\/money$|\/money\?/);
  const today = new Date(`${kl(0)}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  await page.goto("/");
  await expect(page.getByTestId("home-date")).toHaveText(today);
  await deleteGig(page, id);
});

test("home: unknown query params are ignored", async ({ page }) => {
  for (const q of ["?status=Bogus", "?status=Draft", "?range=year"]) {
    await page.goto(`/${q}`);
    await expect(page.getByRole("heading", { level: 1, name: "Home" })).toBeVisible();
  }
});

test("yearly goal now lives in Money > Earnings", async ({ page }) => {
  await sql("update business_profile set yearly_target = null where id = 1");
  await page.goto("/money");
  await page.getByTestId("home-goal").getByText("Yearly goal").click();
  await expect(page.getByTestId("year-progress")).toContainText("so far");
  await expect(page.getByTestId("year-target-line")).toHaveCount(0);
  await page.getByTestId("target-open").click();
  await page.getByTestId("target-input").fill("99999999");
  await page.getByTestId("target-save").click();
  await page.getByTestId("home-goal").getByText("Yearly goal").click().catch(() => {});
  await expect(page.getByTestId("year-progress")).toContainText("of RM 99,999,999");
  await sql("update business_profile set yearly_target = null where id = 1");
});

test("Quick-add: opens the Add job chooser on list screens; gone on Home, Freelance and Own jobs", async ({ page }) => {
  for (const path of ["/", "/freelance", "/own"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 }), path).toBeVisible();
    await expect(page.getByTestId("quick-add"), path).toHaveCount(0);
  }
  await page.setViewportSize({ width: 375, height: 812 });
  for (const path of ["/money", "/clients", "/tasks"]) {
    await page.goto(path);
    await page.getByTestId("quick-add-btn").click();
    await page.getByTestId("quick-jobs").click();
    await expect(page.getByTestId("newjob-dialog"), path).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
  }
});

test("Quick-add on Money at 375px: in the header, never over a button, menu fits, Esc and outside tap close it", async ({ page }) => {
  const client = await createClient(page, { name: uid("QuickAdd"), name2: "Cover" });
  const inv = await quickInvoice(page, { client: client.label, rate: 800, category: "Wedding Photography", send: true });
  // a few more unpaid rows so the list scrolls, whatever else is in the database
  const extra: number[] = [];
  for (let i = 0; i < 5; i++) {
    const [d] = await sql<{ id: number }>(
      "insert into documents (doc_type, number, status, client_id, issue_date) select 'invoice', number || $2, 'sent', client_id, issue_date from documents where id = $1 returning id",
      [inv.id, `-QA${i}`]);
    await sql("insert into document_items (document_id, position, description, qty, rate) values ($1, 0, 'Coverage', 1, 800)", [d.id]);
    extra.push(d.id);
  }

  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/money?tab=invoices");
  const add = page.getByTestId("quick-add-btn");
  const rowAction = page.getByTestId(`doc-quickpay-${inv.id}`);
  await expect(rowAction).toBeVisible();

  const box = (await add.boundingBox())!;
  expect(box.width).toBeGreaterThanOrEqual(44);
  expect(box.height).toBeGreaterThanOrEqual(44);

  const max = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
  expect(max, "page must scroll for this check to mean anything").toBeGreaterThan(200);
  const actionTop = await rowAction.evaluate((e) => e.getBoundingClientRect().top + window.scrollY);
  // top, quarters, the row action just under the header and level with where a floating button would sit, and the bottom
  for (const y of [0, max / 4, max / 2, (max * 3) / 4, actionTop - 60, actionTop - 680, max]) {
    await page.evaluate((v) => window.scrollTo(0, v), Math.max(0, Math.min(max, y)));
    const r = await page.evaluate(() => {
      const btn = document.querySelector("[data-testid=quick-add-btn]")!;
      const b = btn.getBoundingClientRect();
      const header = btn.closest("header")!.getBoundingClientRect();
      const covered: string[] = [];
      for (const el of document.querySelectorAll("main a, main button")) {
        const m = el.getBoundingClientRect();
        const w = Math.min(b.right, m.right) - Math.max(b.left, m.left);
        const h = Math.min(b.bottom, m.bottom) - Math.max(b.top, m.top, header.bottom); // the part not hidden under the header
        if (w > 0.5 && h > 0.5) covered.push(el.getAttribute("data-testid") ?? el.textContent ?? el.tagName);
      }
      return {
        covered,
        inHeader: b.top >= header.top && b.bottom <= header.bottom,
        onTop: btn.contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)),
      };
    });
    expect(r, `scrolled to ${Math.round(y)}`).toEqual({ covered: [], inHeader: true, onTop: true });
  }

  // the menu is fully on screen, also when opened from the bottom of the page
  const menu = page.getByRole("menu", { name: "Add something" });
  await add.click();
  const m = (await menu.boundingBox())!;
  expect(m.x).toBeGreaterThanOrEqual(0);
  expect(m.y).toBeGreaterThanOrEqual(0);
  expect(m.x + m.width).toBeLessThanOrEqual(375);
  expect(m.y + m.height).toBeLessThanOrEqual(812);
  for (const item of await menu.getByRole("menuitem").all()) expect((await item.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(add).toBeFocused();

  // an outside tap only closes the menu: the button under the finger is not pressed
  const dialogs: string[] = [];
  page.on("dialog", (d) => { dialogs.push(d.message()); void d.dismiss(); });
  await page.evaluate((v) => window.scrollTo(0, v), Math.max(0, actionTop - 500));
  const homeTab = page.getByTestId("nav-bottom").getByRole("link", { name: "Home" });
  for (const under of [rowAction, page.getByTestId(`doc-card-${inv.id}`), homeTab]) {
    await add.click();
    await expect(menu).toBeVisible();
    const u = (await under.boundingBox())!;
    await page.mouse.click(u.x + 30, u.y + u.height / 2); // left of the menu
    await expect(menu).toHaveCount(0);
    await expect(add).toBeFocused();
    await page.waitForTimeout(300); // give an unwanted click-through time to show
    await expect(page).toHaveURL(/\/money\?tab=invoices$/);
    expect(dialogs).toEqual([]);
  }

  // Add job still opens the chooser dialog
  await add.click();
  await page.getByTestId("quick-jobs").click();
  await expect(page.getByTestId("newjob-dialog")).toBeVisible();
  await page.getByTestId("newjob-dialog-close").click();
  await expect(add).toBeFocused();

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/money?tab=invoices");
  await add.click();
  await expect(menu).toBeVisible();
  await expect(page.getByTestId("quick-jobs")).toBeHidden(); // the sidebar holds Add job
  const w = (await menu.boundingBox())!;
  expect(w.x + w.width).toBeLessThanOrEqual(1280);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

  for (const id of [inv.id, ...extra]) await sql("delete from documents where id = $1", [id]);
});

test("Add job: chooser page, short forms in a sheet, clash warning, More details", async ({ page }) => {
  const d = kl(40);
  const t1 = uid("ClashA");
  await createGig(page, { name: t1, amount: "50", date: d });
  const gid = await gigId(page, t1);
  await page.goto("/jobs/new");
  for (const k of ["freelance", "own"]) await expect(page.getByTestId(`newjob-kind-${k}`)).toBeVisible();
  await page.getByTestId("newjob-kind-own").click();
  await expect(page).toHaveURL(/\/own\/new$/);
  await expect(page.getByTestId("form-sheet")).toBeVisible();
  for (const t of ["booking-client", "booking-event-date-0", "booking-event-start-0", "booking-event-venue-0", "booking-package"]) await expect(page.getByTestId(t), t).toBeVisible();
  for (const t of ["booking-title", "booking-status", "booking-notes"]) await expect(page.getByTestId(t), t).toBeHidden();
  await expect(page.getByTestId("clash-warning")).toHaveCount(0);
  await page.getByTestId("booking-event-date-0").fill(d);
  await expect(page.getByTestId("clash-warning")).toContainText(/already have (a job|\d+ jobs)/);
  await expect(page.getByTestId("clash-warning")).toContainText(t1);
  await page.getByTestId("booking-event-date-0").fill(kl(41));
  await expect(page.getByTestId("clash-warning")).toHaveCount(0);
  // save an own job from the short form (warning does not block)
  const title = uid("ShortOwn");
  await page.getByTestId("booking-client").fill(title);
  await page.getByTestId("client-new").click();
  await page.getByTestId("booking-event-date-0").fill(d);
  await page.getByTestId("booking-event-venue-0").fill("Hall Z");
  await page.getByTestId("booking-save").click();
  await page.waitForURL(/\/own\/\d+/);
  const bid = Number(page.url().match(/\/own\/(\d+)/)![1]);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(title);
  // freelance side: date, location, who hired me, payment visible; name, role and notes under More details
  await page.goto("/jobs/new?kind=freelance");
  await expect(page).toHaveURL(/\/freelance\/new$/);
  await expect(page.getByTestId("form-sheet")).toBeVisible();
  for (const t of ["gig-owner", "gig-date", "gig-time", "gig-location", "gig-amount"]) await expect(page.getByTestId(t), t).toBeVisible();
  for (const t of ["gig-name", "gig-role", "gig-notes"]) await expect(page.getByTestId(t), t).toBeHidden();
  await page.getByTestId("gig-more").click();
  for (const t of ["gig-name", "gig-role", "gig-notes"]) await expect(page.getByTestId(t), t).toBeVisible();
  await deleteBooking(page, bid);
  await deleteGig(page, gid);
});
