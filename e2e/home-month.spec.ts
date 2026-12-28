import { test, expect, type Page } from "@playwright/test";
import { sql } from "./dbx";
import { kl } from "./docs";

// Home's month ring and calendar. Fixtures sit in far-off months (2044) that no other spec touches.
test.describe.configure({ mode: "default" });

const TAG = "HomeMonthFx";
const YM = "2044-03"; // 1 March 2044 is a Tuesday
const EMPTY = "2044-02";
const gig: Record<string, number> = {};
const own: Record<string, number> = {};

async function addGig(key: string, date: string, client: number | null = null, paid = false) {
  const [r] = await sql<{ id: number }>(
    "insert into freelance_gigs (name, owner_name, shoot_date, payment_amount, client_id, paid, paid_date) values ($1, 'Fx Agency', $2, 1234, $3, $4, $5) returning id",
    [`${TAG} ${key}`, date, client, paid, paid ? date : null]);
  gig[key] = r.id;
}
async function addOwn(key: string, status: string, dates: string[]) {
  const [r] = await sql<{ id: number }>("insert into bookings (title, status) values ($1, $2) returning id", [`${TAG} ${key}`, status]);
  own[key] = r.id;
  for (const [i, d] of dates.entries()) await sql("insert into booking_events (booking_id, position, event_date) values ($1, $2, $3)", [r.id, i, d]);
}
async function cleanup() {
  await sql("delete from freelance_gigs where name like $1", [`${TAG}%`]);
  await sql("delete from bookings where title like $1", [`${TAG}%`]);
  await sql("delete from clients where name like $1", [`${TAG}%`]);
}

test.beforeAll(async () => {
  await cleanup();
  for (const k of ["F1", "F2", "F4", "F5"]) await addGig(k, `${YM}-05`);
  await addGig("F3", `${YM}-10`);
  await addGig("April", "2044-04-01"); // next month: not counted
  await addOwn("TwoEventsOneDay", "confirmed", [`${YM}-05`, `${YM}-05`]); // counts once
  await addOwn("TwoDays", "confirmed", [`${YM}-12`, `${YM}-13`]); // counts twice
  await addOwn("Enquiry", "enquiry", [`${YM}-20`]);
  await addOwn("Cancelled", "cancelled", [`${YM}-21`]);
  await addOwn("Delivered", "delivered", [`${YM}-25`]);
});
test.afterAll(cleanup);

const title = (ym: string) => new Date(`${ym}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const open = async (page: Page, path = `/?m=${YM}`) => {
  await page.goto(path);
  await page.waitForLoadState("networkidle"); // hydrated: day buttons, dialog and Needs you work
};
const day = (page: Page, n: number) => page.getByTestId(`day-${YM}-${String(n).padStart(2, "0")}`);
const PHONE = { width: 375, height: 812 };

test("count = freelance jobs + distinct own job-days; enquiry and cancelled excluded; ring and legend agree", async ({ page }) => {
  await open(page);
  await expect(page.getByTestId("month-title")).toHaveText("March 2044");
  await expect(page.getByTestId("home-ring-total")).toHaveText("9");
  await expect(page.getByTestId("home-count-freelance")).toHaveText("Freelance5");
  await expect(page.getByTestId("home-count-own")).toHaveText("Own4");
  await expect(page.getByTestId("home-ring").getByRole("img", { name: "9 shoots" })).toBeVisible();
  await expect(page.getByTestId("home-ring").locator("svg circle")).toHaveCount(2);
  for (const [n, text] of [[5, "5 shoots"], [10, "1 shoot"], [12, "1 shoot"], [13, "1 shoot"], [20, "no shoots"], [21, "no shoots"], [25, "1 shoot"]] as const)
    await expect(day(page, n), `day ${n}`).toHaveAttribute("aria-label", new RegExp(`, ${text}$`));
});

test("arrows change month in one tap, This month returns, year rolls over, empty month shows zero", async ({ page }) => {
  await open(page);
  await page.getByTestId("month-prev").click();
  await expect(page).toHaveURL(new RegExp(`\\?m=${EMPTY}$`));
  await expect(page.getByTestId("month-title")).toHaveText("February 2044");
  await expect(page.getByTestId("home-ring-total")).toHaveText("0");
  await expect(page.getByTestId("home-ring").getByRole("img", { name: "0 shoots" })).toBeVisible();
  await expect(page.getByTestId("home-count-freelance")).toHaveText("Freelance0");
  await expect(page.getByTestId("home-count-own")).toHaveText("Own0");
  await page.getByTestId("month-next").click();
  await expect(page.getByTestId("month-title")).toHaveText("March 2044");
  await page.getByTestId("month-next").click();
  await expect(page.getByTestId("month-title")).toHaveText("April 2044");
  await expect(page.getByTestId("home-ring-total")).toHaveText("1");
  await page.getByTestId("month-this").click();
  await expect(page).toHaveURL(/:\d+\/$/);
  await expect(page.getByTestId("month-title")).toHaveText(title(kl(0).slice(0, 7)));
  await expect(page.getByTestId("month-this")).toHaveCount(0);
  await open(page, "/?m=2044-12");
  await page.getByTestId("month-next").click();
  await expect(page.getByTestId("month-title")).toHaveText("January 2045");
});

test("a bad ?m= falls back to this month", async ({ page }) => {
  for (const q of ["m=2044-13", "m=2044-00", "m=2044-3", "m=abc", "m=", "m=1800-01", "m=2044-03-01", `m=${YM}&m=${YM}`, "m=%3Cscript%3E"]) {
    const res = await page.goto(`/?${q}`);
    expect(res!.status(), q).toBe(200);
    await expect(page.getByTestId("month-title"), q).toHaveText(title(kl(0).slice(0, 7)));
    await expect(page.getByTestId("month-this"), q).toHaveCount(0);
  }
});

test("phone: tap a day to list its jobs; empty day says No shoots; +n past three; links open the job", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await open(page);
  await expect(day(page, 5)).toContainText("+2");
  await expect(day(page, 10)).not.toContainText("+");
  await day(page, 5).click(); // one tap
  const list = page.getByTestId("home-day-list");
  await expect(list.getByRole("link")).toHaveCount(5);
  await expect(day(page, 5)).toHaveAttribute("aria-pressed", "true");
  for (const k of ["F1", "F2", "F4", "F5"]) await expect(page.getByTestId(`day-job-freelance-${gig[k]}`)).toHaveAttribute("href", `/freelance/${gig[k]}`);
  await expect(page.getByTestId(`day-job-own-${own.TwoEventsOneDay}`)).toHaveAttribute("href", `/own/${own.TwoEventsOneDay}`);
  await day(page, 20).click(); // enquiry day: not a shoot
  await expect(list).toContainText("No shoots");
  await expect(list.getByRole("link")).toHaveCount(0);
  await day(page, 20).click(); // tap again closes
  await expect(list).toHaveCount(0);
  await day(page, 10).click();
  await page.getByTestId(`day-job-freelance-${gig.F3}`).click();
  await expect(page).toHaveURL(new RegExp(`/(freelance/${gig.F3}|gigs/${gig.F3}/edit)$`));
  await expect(page.getByTestId("gig-name")).toHaveValue(`${TAG} F3`);
  await open(page);
  await day(page, 12).click();
  await page.getByTestId(`day-job-own-${own.TwoDays}`).click();
  await expect(page).toHaveURL(new RegExp(`/(own|bookings)/${own.TwoDays}$`));
  await expect(page.getByRole("heading", { level: 1 })).toContainText(`${TAG} TwoDays`);
});

test("wide: calendar job titles are links, '+n more' opens the day; below 1280 titles are hidden", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page);
  const cal = page.getByTestId("home-calendar-month");
  await expect(cal.getByRole("link", { name: `${TAG} F3` })).toHaveAttribute("href", `/freelance/${gig.F3}`);
  await expect(cal.getByRole("link", { name: `${TAG} Delivered` })).toHaveAttribute("href", `/own/${own.Delivered}`);
  await expect(cal.getByRole("link", { name: new RegExp(`${TAG} (Enquiry|Cancelled)`) })).toHaveCount(0);
  await cal.getByRole("button", { name: "+2 more" }).click();
  await expect(page.getByTestId("home-day-list").getByRole("link")).toHaveCount(5);
  await cal.getByRole("link", { name: `${TAG} F3` }).click();
  await expect(page.getByTestId("gig-name")).toHaveValue(`${TAG} F3`);
  await page.setViewportSize({ width: 1279, height: 800 });
  await open(page);
  await expect(cal.getByRole("link")).toHaveCount(0);
});

test.describe("phone taps", () => {
  test.use({ viewport: PHONE, hasTouch: true });
  for (const [kind, field] of [["freelance", "gig-name"], ["own", "booking-title"]] as const) {
    test(`Add job to an open ${kind} form in two taps`, async ({ page }) => {
      await open(page, "/");
      await page.getByTestId("act-job").tap();
      await expect(page.getByTestId("newjob-dialog")).toBeVisible();
      await page.getByTestId(`newjob-kind-${kind}`).tap();
      await expect(page).toHaveURL(new RegExp(`/${kind}/new$`));
      await expect(page.getByTestId("form-sheet")).toBeVisible();
      await expect(page.getByTestId(field)).toBeVisible();
      await expect(page.getByTestId("newjob-dialog")).toHaveCount(0);
    });
  }
});

for (const [name, size, opener] of [["phone", PHONE, "act-job"], ["desktop", { width: 1280, height: 800 }, "nav-add-job"]] as const) {
  test(`${name}: Add job dialog closes with Esc, the close button and the backdrop; focus returns`, async ({ page }) => {
    await page.setViewportSize(size);
    await open(page, "/");
    const dialog = page.getByTestId("newjob-dialog");
    for (const close of [
      () => page.keyboard.press("Escape"),
      () => page.getByTestId("newjob-dialog-close").click(),
      () => page.mouse.click(5, 5),
    ]) {
      await page.getByTestId(opener).click();
      await expect(dialog).toBeVisible();
      await close();
      await expect(dialog).toHaveCount(0);
      await expect(page.getByTestId(opener)).toBeFocused();
      await expect(page).toHaveURL(/:\d+\/$/);
    }
  });
}

test("old /jobs/new links: no kind is the chooser page, a kind goes to that form with its params", async ({ page }) => {
  await page.goto("/jobs/new?client=5");
  await expect(page.getByTestId("newjob-kind-freelance")).toHaveAttribute("href", "/freelance/new?client=5");
  await expect(page.getByTestId("newjob-kind-own")).toHaveAttribute("href", "/own/new?client=5");
  for (const kind of ["freelance", "own"]) {
    await page.goto(`/jobs/new?kind=${kind}&client=5`);
    await expect(page).toHaveURL(new RegExp(`/${kind}/new\\?client=5$`));
    await expect(page.getByTestId("form-sheet")).toBeVisible();
  }
});

for (const [width, expanded] of [[375, false], [768, false], [1279, false], [1280, true]] as const) {
  test(`${width}px: Needs you is ${expanded ? "open as a column" : "one collapsed row with a count"}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await open(page, "/");
    const needs = page.getByTestId("home-needs");
    const rows = needs.locator('[data-testid^="need-"]');
    const details = needs.locator("details");
    await expect(needs.locator("summary")).toContainText(`Needs you (${await rows.count()})`); // the fixture enquiry guarantees one
    await expect(details).toHaveJSProperty("open", expanded);
    await expect(rows.first()).toBeVisible({ visible: expanded });
    await needs.locator("summary").click();
    await expect(details).toHaveJSProperty("open", true); // one tap opens it; at 1280 it stays open
  });
}

for (const [width, height] of [[375, 812], [768, 1024], [1280, 800]] as const) {
  test(`${width}px Home: no sideways scroll, text >= 12px, targets >= 44px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page);
    await day(page, 5).click();
    const needs = page.getByTestId("home-needs").locator("details");
    if (!(await needs.evaluate((d: HTMLDetailsElement) => d.open))) await needs.locator("summary").click();
    const r = await page.evaluate(() => {
      const main = document.querySelector("main")!;
      const shown = (e: Element) => e.checkVisibility() && !e.closest(".sr-only") && e.getBoundingClientRect().height > 1;
      const name = (e: Element) => e.getAttribute("data-testid") || e.getAttribute("aria-label") || e.textContent!.trim().slice(0, 30);
      const small = [...main.querySelectorAll("*")].filter((e) => shown(e) && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()))
        .filter((e) => parseFloat(getComputedStyle(e).fontSize) * (e instanceof SVGGraphicsElement ? e.getScreenCTM()!.a : 1) < 12).map(name);
      const targets = [...main.querySelectorAll("a, button, summary")].filter(shown).map((e) => ({ n: name(e), b: e.getBoundingClientRect() }))
        .filter(({ b }) => b.width < 43.5 || b.height < 43.5).map(({ n, b }) => `${n} ${Math.round(b.width * 10) / 10}x${Math.round(b.height * 10) / 10}`);
      return { over: document.documentElement.scrollWidth - document.documentElement.clientWidth, small, targets };
    });
    expect.soft(r.over, "sideways scroll").toBeLessThanOrEqual(0);
    expect.soft(r.small, "text under 12px").toEqual([]);
    expect.soft(r.targets, "targets under 44px").toEqual([]);
  });
}

/** Smallest on-screen size of the SVG text in a chart (font size times the SVG's scale). */
const chartText = (page: Page, testid: string) => page.getByTestId(testid).first().evaluate((el) => {
  const texts = [...el.querySelectorAll("text")];
  return { n: texts.length, min: Math.min(...texts.map((t) => parseFloat(getComputedStyle(t).fontSize) * t.getScreenCTM()!.a)) };
});

for (const width of [375, 768, 1280]) {
  test(`${width}px: money and shoot chart labels are at least 12px`, async ({ page }) => {
    const today = kl(0);
    const [c] = await sql<{ id: number }>("insert into clients (name) values ($1) returning id", [`${TAG} chart client ${width}`]);
    await addGig(`chart ${width}`, today, c.id, true);
    try {
      await page.setViewportSize({ width, height: 900 });
      for (const [path, testid] of [["/money", "earnings-chart"], ["/money?view=year", "earnings-chart"], ["/money?view=year", "trend-chart"], ["/bookings/board", "shoot-chart"], [`/clients/${c.id}`, "client-months"]] as const) {
        await page.goto(path);
        if (testid === "shoot-chart") await page.getByTestId("bookings-charts").locator("summary").click();
        if (testid === "client-months") await page.locator("details", { has: page.getByTestId(testid) }).locator("summary").first().click();
        await expect(page.getByTestId(testid).first(), `${path} ${testid}`).toBeVisible();
        const r = await chartText(page, testid);
        expect.soft(r.n, `${path} ${testid} labels`).toBeGreaterThan(0);
        expect.soft(r.min, `${path} ${testid}`).toBeGreaterThanOrEqual(11.95);
      }
    } finally {
      await sql("delete from freelance_gigs where id = $1", [gig[`chart ${width}`]]);
      await sql("delete from clients where id = $1", [c.id]);
    }
  });
}

/** Runs `fn` with the tables behind Home swapped for empty copies (or just hidden), then restores them. */
async function without(tables: string[], emptyCopy: boolean, fn: () => Promise<void>) {
  const done: string[] = [];
  try {
    for (const t of tables) {
      await sql(`alter table ${t} rename to ${t}_hold`);
      done.push(t);
      if (emptyCopy) await sql(`create table ${t} (like ${t}_hold including all)`);
    }
    await fn();
  } finally {
    for (const t of done) {
      await sql(`drop table if exists ${t}`);
      await sql(`alter table ${t}_hold rename to ${t}`);
    }
  }
}

test("empty state: no jobs at all gives a zero ring, no next shoot and All clear", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await without(["freelance_gigs", "bookings", "documents"], true, async () => {
    await open(page, "/");
    await expect(page.getByTestId("home-ring-total")).toHaveText("0");
    await expect(page.getByTestId("home-next-none")).toHaveText("No shoots coming up.");
    await expect(page.getByTestId("home-all-clear")).toContainText("All clear");
    await expect(page.getByTestId("act-job")).toBeVisible();
  });
});

test("error state: a load failure on Home offers Try again", async ({ page }) => {
  await without(["bookings"], false, async () => {
    await page.goto("/");
    await expect(page.getByRole("button", { name: /try again/i })).toBeVisible();
  });
});
