import { test, expect, type Page } from "@playwright/test";
import { sql } from "./dbx";
import { uid } from "./helpers";

// Polish round, slice C: a shorter More, Money leading with numbers, "Photos due", and one search.
const TAG = uid("Zed");
const PLACE = `${TAG} Hall`;
const ids = { client: 0, gig: 0, job: 0, inv: 0, quo: 0, extra: [] as number[] };
const INV = `INV-ZZ${Date.now()}`;
const QUO = `QUO-ZZ${Date.now()}`;

const one = async (text: string, params: unknown[]) => (await sql<{ id: number }>(text, params))[0].id;

test.beforeAll(async () => {
  ids.client = await one("insert into clients (name, phone) values ($1, '012-3456789') returning id", [`${TAG} 100%_Client`]);
  ids.gig = await one("insert into freelance_gigs (name, location, shoot_date) values ($1, $2, current_date) returning id", [`${TAG} shoot`, PLACE]);
  ids.job = await one("insert into bookings (title, client_id, status, due_date) values ($1, $2, 'cancelled', null) returning id", [`${TAG} own`, ids.client]);
  ids.inv = await one("insert into documents (doc_type, number, status, client_id) values ('invoice', $1, 'void', $2) returning id", [INV, ids.client]);
  ids.quo = await one("insert into documents (doc_type, number, status, client_id) values ('quote', $1, 'sent', $2) returning id", [QUO, ids.client]);
  for (let i = 0; i < 6; i++) ids.extra.push(await one("insert into clients (name) values ($1) returning id", [`${TAG} many ${i}`]));
});

test.afterAll(async () => {
  await sql("delete from documents where id = any($1::int[])", [[ids.inv, ids.quo]]);
  await sql("delete from bookings where id = $1", [ids.job]);
  await sql("delete from freelance_gigs where id = $1", [ids.gig]);
  await sql("delete from clients where id = any($1::int[])", [[ids.client, ...ids.extra]]);
});

const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const sheet = (page: Page) => page.getByTestId("search-sheet");
const find = async (page: Page, q: string) => { await page.getByTestId("search-input").fill(q); await expect(page.getByTestId("search-status")).toHaveText(/result|Nothing/); };

test("More holds eight links and every removed one still opens at its old URL", async ({ page }) => {
  await page.goto("/more");
  await expect(page.locator('a[data-testid^="more-"]')).toHaveCount(8);
  for (const [url, at] of [
    ["/settings/activity", /\/settings\/activity$/], ["/gigs/fix", /\/gigs\/fix$/], ["/reminders", /\/reminders$/], ["/calendar", /\/calendar$/],
    ["/freelance?filter=handover", /filter=handover/], ["/quotes/new", /\/quotes\/new$/],
  ] as const) {
    expect((await page.goto(url))?.status(), url).toBe(200);
    await expect(page, url).toHaveURL(at);
    await expect(page.getByRole("heading", { level: 1 }), url).toBeVisible();
  }
});

test("Activity log and role tidying are in Settings > Advanced; reminders sit at the top of Invoices", async ({ page }) => {
  await page.goto("/settings");
  await page.getByTestId("settings-advanced").getByText("Advanced").click();
  await expect(page.getByTestId("settings-activity")).toHaveAttribute("href", "/settings/activity");
  await page.getByTestId("settings-gigs-fix").click();
  await expect(page).toHaveURL(/\/gigs\/fix$/);
  await page.goto("/money?tab=invoices");
  const link = (await page.getByTestId("doc-reminders-link").boundingBox())!;
  const add = (await page.getByTestId("doc-new").boundingBox())!;
  expect(link.y + link.height).toBeLessThanOrEqual(add.y);
  expect(link.height).toBeGreaterThanOrEqual(44);
});

test("Money leads with three figures that match their lists; goal and ageing are below the chart, folded", async ({ page }) => {
  for (const width of [375, 1280]) {
    await page.setViewportSize({ width, height: 812 });
    await page.goto("/money");
    const received = await page.getByTestId("money-figure-received").innerText();
    expect(received).toContain((await page.getByTestId("earnings-received").innerText()).trim());
    expect(await page.getByTestId("money-figure-collect").innerText()).toContain((await page.getByTestId("earnings-collect-total").innerText()).trim());
    const y = async (id: string) => (await page.getByTestId(id).boundingBox())!.y;
    expect(await y("money-figures")).toBeLessThan(await y("earnings-chart"));
    expect(await y("earnings-chart")).toBeLessThan(await y("home-goal"));
    expect(await y("home-goal")).toBeLessThan(await y("money-ageing-activity"));
    await expect(page.getByTestId("home-goal")).not.toHaveAttribute("open", "");
    expect(Math.abs((await y("earnings-tab-month")) - (await y("earnings-mode-profit")))).toBeLessThanOrEqual(1);
    for (const id of ["earnings-tab-month", "earnings-mode-profit", "money-figure-overdue"]) expect((await page.getByTestId(id).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  }
  await page.getByTestId("money-figure-overdue").click();
  await expect(page).toHaveURL(/tab=invoices&status=Overdue/);
  await page.goto("/money?view=month&m=2016-01");
  await page.getByTestId("money-figure-collect").click(); // from a past month it goes back to now
  await expect(page.getByTestId("earnings-collect")).toBeInViewport();
});

test("own job cards label the delivery date", async ({ page }) => {
  const soon = await one("insert into bookings (title, client_id, status, due_date) values ($1, $2, 'editing', current_date + 3) returning id", [`${TAG} due`, ids.client]);
  try {
    await page.goto(`/own?q=${encodeURIComponent(`${TAG} due`)}&tab=progress`);
    await expect(page.getByTestId(`booking-card-delivery-${soon}`)).toHaveText(/^Photos due \d{1,2} \w{3,4} \d{4}$/);
  } finally {
    await sql("delete from bookings where id = $1", [soon]);
  }
});

test("search: groups, links, statuses, limit and literal wildcards", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("search-open").click();
  await expect(page.getByTestId("search-input")).toBeFocused();
  await page.getByTestId("search-input").fill("Z");
  await expect(page.getByTestId("search-status")).toHaveText("Type at least 2 characters.");
  await find(page, TAG);
  const hit = (g: string) => page.getByTestId(`search-group-${g}`).getByTestId("search-hit");
  await expect(hit("clients")).toHaveCount(5);
  await expect(page.getByTestId("search-group-clients")).toContainText("first 5");
  await expect(hit("freelance")).toHaveAttribute("href", `/freelance/${ids.gig}`);
  await expect(hit("own")).toHaveAttribute("href", `/own/${ids.job}`);
  await expect(hit("own")).toContainText("Cancelled");
  await find(page, "100%_");
  await expect(hit("clients")).toHaveCount(1);
  await expect(hit("clients")).toHaveAttribute("href", `/clients/${ids.client}`);
  await expect(hit("invoices")).toHaveAttribute("href", `/invoices/${ids.inv}`);
  await expect(hit("invoices")).toContainText("Void");
  await expect(hit("quotes")).toHaveAttribute("href", `/quotes/${ids.quo}`);
  await find(page, "%%");
  await expect(page.getByTestId("search-status")).toContainText("Nothing matches");
  await find(page, PLACE);
  await expect(hit("freelance")).toHaveCount(1);
  await find(page, QUO);
  await hit("quotes").click();
  await expect(page).toHaveURL(new RegExp(`/quotes/${ids.quo}$`));
  await expect(sheet(page)).toHaveCount(0);
});

test("search: / opens it, Esc closes it without asking, keys walk the results", async ({ page }) => {
  page.on("dialog", () => { throw new Error("search must not ask before closing"); });
  await page.goto("/money?tab=invoices");
  await page.getByTestId("doc-search").focus();
  await page.keyboard.press("/");
  await expect(page.getByTestId("doc-search")).toHaveValue("/");
  await expect(sheet(page)).toHaveCount(0);
  await page.getByTestId("doc-search").blur();
  await page.keyboard.press("Control+/");
  await expect(sheet(page)).toHaveCount(0);
  await page.keyboard.press("/");
  await expect(page.getByTestId("search-input")).toBeFocused();
  await find(page, TAG);
  await page.keyboard.press("ArrowDown");
  await expect(page.getByTestId("search-hit").first()).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(page.getByTestId("search-input")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(sheet(page)).toHaveCount(0);
  await page.getByTestId("search-open").click();
  await page.getByTestId("search-sheet-close").click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(page.getByTestId("search-open")).toBeFocused();
});

test("search fits a phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/money");
  const box = (await page.getByTestId("search-open").boundingBox())!;
  expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  await page.getByTestId("search-open").click();
  await find(page, TAG);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});
