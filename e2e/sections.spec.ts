import { test, expect, type Page, type APIRequestContext } from "@playwright/test";
import { uid } from "./helpers";
import { sql } from "./dbx";
import { kl } from "./docs";

// Redesign v2 step 2: the Freelance and Own jobs sections, old URL redirects, and the five-destination navigation.
test.describe.configure({ mode: "serial" });

const TAG = uid("Sec");
let gig = 0, booking = 0;

async function addGig(name: string, date: string) {
  const [r] = await sql<{ id: number }>("insert into freelance_gigs (name, shoot_date, payment_amount) values ($1,$2,100) returning id", [name, date]);
  return r.id;
}
async function addBooking(title: string, date: string, status = "delivered") {
  const [r] = await sql<{ id: number }>("insert into bookings (title, status) values ($1,$2) returning id", [title, status]);
  await sql("insert into booking_events (booking_id, event_date) values ($1,$2)", [r.id, date]);
  return r.id;
}
const cleanup = async () => {
  await sql("delete from freelance_gigs where name like $1", [`${TAG}%`]);
  await sql("delete from bookings where title like $1", [`${TAG}%`]);
};

test.beforeAll(async () => {
  gig = await addGig(`${TAG} gig`, kl(20));
  booking = await addBooking(`${TAG} own`, kl(20), "confirmed");
});
test.afterAll(cleanup);

/** One request, redirects not followed. */
async function hop(request: APIRequestContext, from: string) {
  const r = await request.get(from, { maxRedirects: 0 });
  const loc = r.headers()["location"];
  const u = loc ? new URL(loc, "http://x") : null;
  return { status: r.status(), to: u ? u.pathname + u.search : null };
}
async function expectRedirect(request: APIRequestContext, from: string, to: string) {
  const first = await hop(request, from);
  expect.soft([307, 308], `${from} status`).toContain(first.status);
  expect.soft(first.to, from).toBe(to);
  // no chain: the destination answers itself
  if (first.to) expect.soft((await hop(request, first.to)).status, `${from} -> ${first.to} must not redirect again`).toBe(200);
}

const sectionCookie = async (page: Page) => (await page.context().cookies()).find((c) => c.name === "dl_section")?.value;

test.describe("old URLs", () => {
  test("/jobs goes by ?kind, keeps the other params, in one hop", async ({ page }) => {
    await page.context().clearCookies({ name: "dl_section" });
    const r = page.request;
    await expectRedirect(r, "/jobs", "/freelance");
    await expectRedirect(r, "/jobs?kind=own", "/own");
    await expectRedirect(r, "/jobs?kind=freelance", "/freelance");
    await expectRedirect(r, "/jobs?kind=bogus", "/freelance");
    await expectRedirect(r, "/jobs?kind=own&q=a+b&status=Paid&stage=shot&cat=3&ym=2031-03", "/own?q=a+b&status=Paid&stage=shot&cat=3&ym=2031-03");
    await expectRedirect(r, "/jobs?kind=freelance&filter=unpaid&saved=1&cal=created&gig=4", "/freelance?filter=unpaid&saved=1&cal=created&gig=4");
    await expectRedirect(r, "/jobs?status=To+invoice", "/freelance?status=To+invoice");
  });

  test("/jobs without ?kind opens the last section from the cookie; ?kind wins over it", async ({ page, baseURL }) => {
    await page.context().addCookies([{ name: "dl_section", value: "own", url: baseURL! }]);
    await expectRedirect(page.request, "/jobs", "/own");
    await expectRedirect(page.request, "/jobs?q=x", "/own?q=x");
    await expectRedirect(page.request, "/jobs?kind=freelance", "/freelance");
    await page.context().addCookies([{ name: "dl_section", value: "nonsense", url: baseURL! }]);
    await expectRedirect(page.request, "/jobs", "/freelance");
  });

  test("/gigs and /bookings lists go straight to the new routes with mapped params", async ({ page }) => {
    const r = page.request;
    await expectRedirect(r, "/gigs", "/freelance");
    await expectRedirect(r, "/gigs?month=3&year=2031", "/freelance?ym=2031-03");
    await expectRedirect(r, "/gigs?month=13&year=2031", "/freelance");
    await expectRedirect(r, "/bookings", "/own");
    await expectRedirect(r, "/bookings?tab=freelance", "/freelance");
    await expectRedirect(r, "/bookings?view=board", "/bookings/board");
    await expectRedirect(r, "/bookings?status=confirmed&category=4&q=z", "/own?stage=confirmed&cat=4&q=z");
    await expectRedirect(r, "/bookings?status=Paid", "/own?status=Paid");
    await expectRedirect(r, "/bookings?q=a&ym=2031-03&filter=unpaid&saved=1&deleted=1&cal=updated&gig=2", "/own?q=a&ym=2031-03&filter=unpaid&saved=1&deleted=1&cal=updated&gig=2");
  });

  test("new and detail URLs under /freelance and /own redirect with params, in one hop", async ({ page }) => {
    const r = page.request;
    // job pages and new-job forms are real pages now
    for (const path of [`/freelance/${gig}`, `/freelance/${gig}?cal=updated`, "/freelance/new", `/own/${booking}`, "/own/new"]) expect.soft(await hop(r, path), path).toEqual({ status: 200, to: null });
    await expectRedirect(r, "/jobs/new?kind=freelance&cal=c&ev=e", "/freelance/new?cal=c&ev=e");
    await expectRedirect(r, `/bookings/${booking}`, `/own/${booking}`);
    await expectRedirect(r, `/bookings/${booking}?cal=linked`, `/own/${booking}?cal=linked`);
    await expectRedirect(r, "/jobs/new?kind=freelance", "/freelance/new");
    await expectRedirect(r, "/jobs/new?kind=own", "/own/new");
    await expectRedirect(r, "/jobs/new?kind=own&client=5", "/own/new?client=5");
  });

  test("a non-numeric or unknown id is a 404", async ({ page }) => {
    for (const path of ["/freelance/abc", "/own/abc", "/freelance/12abc", "/own/1.5", "/own/-1", "/freelance/99999999", "/own/99999999"])
      expect.soft((await page.goto(path))?.status(), path).toBe(404);
  });
});

test.describe("last section cookie", () => {
  test("visiting a section records it; prefetching or hovering the other tab does not", async ({ page }) => {
    await page.context().clearCookies({ name: "dl_section" });
    const prefetched = page.waitForRequest((r) => new URL(r.url()).pathname === "/own");
    await page.goto("/freelance");
    await expect.poll(() => sectionCookie(page)).toBe("freelance");
    await page.getByTestId("nav-sidebar").getByRole("link", { name: "Own jobs" }).hover();
    await prefetched;
    await page.waitForLoadState("networkidle");
    expect(await sectionCookie(page)).toBe("freelance");

    await page.getByTestId("nav-sidebar").getByRole("link", { name: "Own jobs" }).click();
    await expect(page).toHaveURL(/\/own$/);
    await expect.poll(() => sectionCookie(page)).toBe("own");
    await page.goto("/jobs");
    await expect(page).toHaveURL(/\/own$/);
  });

  test("job pages count as their section; other pages and the add form leave it alone", async ({ page }) => {
    await page.goto(`/gigs/${gig}/edit`);
    await expect.poll(() => sectionCookie(page)).toBe("freelance");
    for (const path of ["/", "/money", "/clients", "/more", "/jobs/new?kind=own"]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      expect(await sectionCookie(page), path).toBe("freelance");
    }
    for (const path of [`/bookings/${booking}`, "/bookings/board"]) {
      await page.context().clearCookies({ name: "dl_section" });
      await page.goto(path);
      await expect.poll(() => sectionCookie(page), path).toBe("own");
    }
  });
});

test("exactly one tab is lit on every route, in both the bottom bar and the sidebar", async ({ page }) => {
  test.setTimeout(180_000);
  const routes: [string, string][] = [
    ["/", "Home"], ["/jobs/new", "Home"],
    ["/freelance", "Freelance"], ["/gigs/new", "Freelance"], [`/gigs/${gig}/edit`, "Freelance"], ["/gigs/fix", "Freelance"], ["/jobs/new?kind=freelance", "Freelance"], ["/freelance/new", "Freelance"], [`/freelance/${gig}`, "Freelance"],
    ["/own", "Own jobs"], ["/bookings/new", "Own jobs"], [`/bookings/${booking}`, "Own jobs"], [`/bookings/${booking}/edit`, "Own jobs"], ["/bookings/board", "Own jobs"], ["/bookings/vendors", "Own jobs"], ["/jobs/new?kind=own", "Own jobs"],
    ["/money", "Money"], ["/money?tab=invoices", "Money"], ["/money?tab=quotes", "Money"], ["/invoices/new", "Money"], ["/quotes/new", "Money"], ["/earnings/expenses", "Money"],
    ["/more", "More"], ["/clients", "More"], ["/clients/new", "More"], ["/catalog", "More"], ["/catalog/terms", "More"], ["/settings", "More"], ["/settings/activity", "More"], ["/tasks", "More"], ["/reminders", "More"], ["/calendar", "More"],
  ];
  for (const [path, tab] of routes) {
    for (const [width, nav] of [[375, "nav-bottom"], [1280, "nav-sidebar"]] as const) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(path);
      const lit = page.getByTestId(nav).locator("a[aria-current=page]");
      await expect.soft(lit, `${path} @${width}`).toHaveCount(1);
      await expect.soft(lit, `${path} @${width}`).toHaveText(tab);
    }
  }
});

test("Clients is reached from More", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  await page.getByTestId("nav-bottom").getByRole("link", { name: "More" }).click();
  await page.getByTestId("more-clients").click(); // Home -> Clients in two taps
  await expect(page).toHaveURL(/\/clients$/);
});

test("sidebar: Add job follows the section and the business name is shown", async ({ page }) => {
  const [before] = await sql<{ name: string }>("select name from business_profile where id = 1");
  await sql("update business_profile set name = 'ImageGNation Test' where id = 1");
  try {
    for (const [path, href] of [["/freelance", "/freelance/new"], ["/own", "/own/new"], ["/", "/jobs/new"], ["/money", "/jobs/new"]]) {
      await page.goto(path);
      await expect(page.getByTestId("nav-add-job"), path).toHaveAttribute("href", href);
    }
    await expect(page.getByTestId("nav-business")).toHaveText("ImageGNation Test");
    await page.goto("/freelance");
    await page.getByTestId("nav-add-job").click(); // one tap to the form
    await expect(page.getByTestId("gig-owner")).toBeVisible();
  } finally {
    await sql("update business_profile set name = $1 where id = 1", [before?.name ?? ""]);
  }
});

test("each section lists only its own kind; New job opens that section's form", async ({ page }) => {
  await page.goto(`/freelance?q=${encodeURIComponent(TAG)}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Freelance");
  await expect(page.getByTestId(`gig-card-${gig}`)).toBeVisible();
  await expect(page.locator('[data-testid^="booking-card-"]')).toHaveCount(0);
  await expect(page.getByTestId("job-list").locator(":scope > li")).toHaveCount(1);
  await page.getByTestId("job-new").click();
  await expect(page).toHaveURL(/\/freelance\/new$/);
  await expect(page.getByTestId("gig-owner")).toBeVisible();

  await page.goto(`/own?q=${encodeURIComponent(TAG)}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Own jobs");
  await expect(page.getByTestId(`booking-card-${booking}`)).toBeVisible();
  await expect(page.locator('[data-testid^="gig-card-"]')).toHaveCount(0);
  await expect(page.getByTestId("job-list").locator(":scope > li")).toHaveCount(1);
  await expect(page.getByTestId("gigs-unpaid-total")).toHaveCount(0);
  await page.getByTestId("job-new").click();
  await expect(page).toHaveURL(/\/own\/new$/);
  await expect(page.getByTestId("booking-client")).toBeVisible();
});

test.describe("N opens New job", () => {
  const stays = async (page: Page, key: string, why: string) => {
    const url = page.url();
    await page.keyboard.press(key);
    await page.waitForTimeout(600);
    expect(page.url(), why).toBe(url);
  };
  const ready = async (page: Page, path: string) => {
    await page.goto(path);
    await page.waitForLoadState("networkidle"); // hydrated, so the key handler exists
  };

  test("in the current section", async ({ page }) => {
    for (const [path, kind] of [["/freelance", "freelance"], ["/own", "own"], [`/bookings/${booking}`, "own"], ["/bookings/board", "own"]]) {
      await ready(page, path);
      await page.keyboard.press("n");
      await expect(page, path).toHaveURL(new RegExp(`/${kind}/new$`));
    }
  });

  test("not while typing in search, with a modifier, or outside a section", async ({ page }) => {
    await ready(page, "/freelance");
    await page.getByTestId("job-search").focus();
    await stays(page, "n", "search field");
    await expect(page.getByTestId("job-search")).toHaveValue("n");
    await page.getByTestId("job-search").blur();
    for (const k of ["Control+n", "Meta+n", "Alt+n", "Shift+N"]) await stays(page, k, k);
    for (const path of ["/", "/money", "/clients", "/more"]) {
      await ready(page, path);
      await stays(page, "n", path);
    }
  });

  test("not on forms", async ({ page }) => {
    for (const path of ["/freelance/new", "/own/new", "/jobs/new?kind=freelance", "/jobs/new?kind=own", "/bookings/new", "/gigs/new", "/gigs/fix", `/gigs/${gig}/edit`, `/bookings/${booking}/edit`]) {
      await ready(page, path);
      await stays(page, "n", path);
    }
  });

  test("not with the assistant dialog open", async ({ page }) => {
    await ready(page, "/freelance");
    await page.getByTestId("assistant-open").click();
    await expect(page.getByTestId("assistant-panel")).toBeVisible();
    await page.getByTestId("assistant-close").focus(); // focus on a button, not a text field
    await stays(page, "n", "dialog open");
    await page.getByTestId("assistant-close").click();
    await page.keyboard.press("n");
    await expect(page).toHaveURL(/\/freelance\/new$/);
  });
});

test("Home: one 'more to invoice' row per section, each opening that section filtered", async ({ page }) => {
  const count = async () => {
    await page.goto("/");
    const out = { freelance: 0, own: 0, rows: 0 };
    for (const [kind, prefix] of [["freelance", "need-todo-gig-"], ["own", "need-todo-own-"]] as const) {
      const listed = await page.locator(`[data-testid^="${prefix}"]`).count();
      const more = page.getByTestId(`need-todo-more-${kind}`);
      out.rows += listed;
      out[kind] = listed + ((await more.count()) ? Number((await more.innerText()).match(/(\d+) more/)![1]) : 0);
    }
    return out;
  };
  const before = await count();
  const gigs: number[] = [], own: number[] = [];
  for (let i = 0; i < 6; i++) gigs.push(await addGig(`${TAG} done gig ${i}`, kl(-1)));
  for (let i = 0; i < 7; i++) own.push(await addBooking(`${TAG} done own ${i}`, kl(-1)));
  const after = await count();
  expect(after.rows).toBe(4); // the short list stays short
  expect(after.freelance - before.freelance).toBe(6);
  expect(after.own - before.own).toBe(7);
  await expect(page.getByTestId("need-todo-more-freelance")).toContainText(/more finished freelance jobs? to invoice/);
  await expect(page.getByTestId("need-todo-more-own")).toContainText(/more finished own jobs? to invoice/);
  for (const [kind, card, ids] of [["freelance", "gig-card", gigs], ["own", "booking-card", own]] as const) {
    await page.goto("/");
    await page.getByTestId(`need-todo-more-${kind}`).click(); // one tap
    await expect(page).toHaveURL(new RegExp(`/${kind}\\?tab=${kind === "own" ? "progress" : "waiting"}$`));
    for (const id of ids) await expect(page.getByTestId(`${card}-${id}`)).toBeVisible();
  }
  await cleanup();
  gig = await addGig(`${TAG} gig`, kl(20));
  booking = await addBooking(`${TAG} own`, kl(20), "confirmed");
});

/** Runs `fn` with a section's table swapped out (renamed, optionally replaced by an empty copy), then restores it. */
async function without(table: "freelance_gigs" | "bookings", emptyCopy: boolean, fn: () => Promise<void>) {
  await sql(`alter table ${table} rename to ${table}_hold`);
  try {
    if (emptyCopy) await sql(`create table ${table} (like ${table}_hold including all)`);
    await fn();
  } finally {
    const [t] = await sql<{ held: string | null }>(`select to_regclass('${table}_hold')::text held`);
    if (t.held) {
      await sql(`drop table if exists ${table}`);
      await sql(`alter table ${table}_hold rename to ${table}`);
    }
  }
}
const SECTIONS = [["freelance", "freelance_gigs", "Freelance"], ["own", "bookings", "Own jobs"]] as const;

for (const [kind, table, title] of SECTIONS) {
  test(`${title}: empty state offers the first job`, async ({ page }) => {
    await without(table, true, async () => {
      await page.goto(`/${kind}`);
      await expect(page.getByTestId("jobs-empty")).toContainText("No jobs yet.");
      await expect(page.getByTestId("jobs-clear")).toHaveCount(0);
      await page.getByTestId("jobs-empty").getByRole("link", { name: kind === "own" ? "Add a job" : "Add your first job" }).click();
      await expect(page).toHaveURL(new RegExp(`/${kind}/new$`));
    });
  });

  test(`${title}: no-match state has one Clear filters inside the card`, async ({ page }) => {
    await page.goto(`/${kind}?q=zz-nothing-matches-zz`);
    await expect(page.getByTestId("jobs-empty")).toContainText(kind === "own" ? "No jobs match your search or filters." : "No jobs match your filters.");
    await expect(page.getByTestId("jobs-clear")).toHaveCount(1);
    await page.getByTestId("jobs-empty").getByTestId("jobs-clear").click();
    await expect(page).toHaveURL(new RegExp(`/${kind}$`));
    await expect(page.getByTestId("jobs-empty")).toHaveCount(0);
  });

  test(`${title}: a load failure shows an error with Try again`, async ({ page }) => {
    await without(table, false, async () => {
      await page.goto(`/${kind}`);
      await expect(page.getByTestId("list-error")).toContainText("Couldn't load your jobs");
    });
    await page.getByTestId("list-error").getByRole("button", { name: "Try again" }).click();
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(page.getByTestId("list-error")).toHaveCount(0);
  });
}

for (const width of [375, 1280]) {
  test(`skip link is the first stop and jumps to the content (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/freelance");
    await expect(page.getByTestId("job-new")).toBeVisible(); // past the loading skeleton, which has nothing to focus
    await page.waitForLoadState("networkidle");
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "Skip to content" });
    await expect(skip).toBeFocused();
    await expect(skip).toBeInViewport({ ratio: 1 });
    expect((await skip.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await page.keyboard.press("Enter");
    await expect(page.locator("#content")).toBeFocused();
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => !!document.activeElement?.closest("#content"))).toBe(true);
  });
}

test.describe("layout", () => {
  const PAGES = ["/", "/freelance", "/own", "/jobs/new", "/clients", "/more", "/money", "/settings"];
  const extra = { g: [] as number[] };
  test.beforeAll(async () => {
    // enough rows that the section lists scroll, so the bottom of the page is really tested
    for (let i = 0; i < 8; i++) {
      extra.g.push(await addGig(`${TAG} long list gig ${i}`, kl(30 + i)));
      await addBooking(`${TAG} long list own ${i}`, kl(30 + i), "confirmed");
    }
  });

  for (const [width, height] of [[375, 812], [768, 1024], [1280, 800]]) {
    test(`${width}x${height}: no sideways scroll, nav text >= 12px, nav targets >= 44px, end of page reachable`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      const phone = width < 768;
      for (const path of PAGES) {
        await page.goto(path);
        await expect(page.getByRole("heading", { level: 1 }), path).toBeVisible(); // past the loading skeleton
        const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
        expect.soft(o.sw, `${path} scrollWidth`).toBeLessThanOrEqual(o.cw);
        await expect(page.getByTestId("nav-bottom"), path).toBeVisible({ visible: phone });
        await expect(page.getByTestId("nav-sidebar"), path).toBeVisible({ visible: !phone });
        const nav = page.getByTestId(phone ? "nav-bottom" : "nav-sidebar");
        await expect(nav.getByRole("link")).toHaveText(["Home", "Freelance", "Own jobs", "Money", "More"]);
        const targets = [...(await nav.getByRole("link").all()), ...(phone ? [] : [page.getByTestId("nav-add-job"), page.getByTestId("nav-business").locator("..")])];
        for (const t of targets) {
          const b = (await t.boundingBox())!;
          expect.soft(b.height, `${path} nav target height`).toBeGreaterThanOrEqual(44);
          expect.soft(b.width, `${path} nav target width`).toBeGreaterThanOrEqual(44);
          expect.soft(b.x + b.width, `${path} nav target inside screen`).toBeLessThanOrEqual(width + 0.5);
          const text = await t.evaluate((el) => ({
            size: Math.min(...[el, ...el.querySelectorAll("span")].filter((e) => e.textContent?.trim()).map((e) => parseFloat(getComputedStyle(e).fontSize))),
            clipped: [el, ...el.querySelectorAll<HTMLElement>("span")].some((e) => (e as HTMLElement).scrollWidth > (e as HTMLElement).clientWidth + 1 && (e as HTMLElement).clientWidth > 0),
          }));
          expect.soft(text.size, `${path} nav text`).toBeGreaterThanOrEqual(12);
          expect.soft(text.clipped, `${path} nav label clipped`).toBe(false);
        }
        if (phone) {
          await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
          const bottom = await page.evaluate(() => Math.max(...[...document.querySelectorAll("main a, main button, main input, main select, main textarea, main p, main h2, main li, main summary")]
            .filter((e) => e.checkVisibility()).map((e) => e.getBoundingClientRect()).filter((r) => r.height > 0).map((r) => r.bottom)));
          expect.soft(bottom, `${path} last content above the bottom bar`).toBeLessThanOrEqual((await nav.boundingBox())!.y + 1);
        }
      }
    });
  }
});
