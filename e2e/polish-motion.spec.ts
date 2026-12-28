import { test, expect, type Page } from "@playwright/test";

const running = (p: Page) => p.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length);
/** Lowest opacity among the cards that pass `where`. */
const dimmest = (p: Page, onScreenOnly: boolean) => p.evaluate((only) => Math.min(1, ...[...document.querySelectorAll("main .card")]
  .filter((c) => { const r = c.getBoundingClientRect(); return r.height > 0 && (!only || (r.top < innerHeight && r.bottom > 0)); })
  .map((c) => Number(getComputedStyle(c).opacity))), onScreenOnly);
const go = (p: Page, name: string) => p.getByTestId("nav-sidebar").getByRole("link", { name }).click();
/** Records the animations of the next page transition as they start. */
const watch = (p: Page) => p.evaluate(() => {
  const seen = new Set<string>();
  (window as unknown as { seen: Set<string> }).seen = seen;
  const tick = () => {
    for (const a of document.getAnimations()) if (a instanceof CSSAnimation) seen.add(a.animationName);
    requestAnimationFrame(tick);
  };
  tick();
});
const seen = (p: Page) => p.evaluate(() => [...(window as unknown as { seen: Set<string> }).seen]);

test("reduced motion shows everything and runs no animations", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const path of ["/", "/freelance", "/money", "/settings", "/enquiry"]) {
    await page.goto(path);
    expect(await running(page), path).toBe(0);
    expect(await dimmest(page, false), path).toBe(1);
  }
  await page.goto("/");
  await watch(page);
  await go(page, "Money");
  await expect(page.getByRole("heading", { level: 1, name: "Money" })).toBeVisible();
  expect(await seen(page)).toEqual([]);
});

test("cards on screen at load are fully visible; lower ones rise in when reached", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  for (const path of ["/money", "/settings", "/more", "/"]) {
    await page.goto(path, { waitUntil: "commit" });
    await page.locator("main").waitFor();
    expect(await dimmest(page, true), `${path} first frame`).toBe(1);
    await page.waitForLoadState("networkidle");
    expect(await dimmest(page, true), `${path} settled`).toBe(1);
  }
  await page.goto("/settings?advanced=1");
  const later = page.locator("main .card[data-reveal]");
  await expect(later.first()).toBeAttached();
  await later.last().evaluate((c) => c.scrollIntoView({ block: "center" }));
  await expect.poll(() => later.last().evaluate((c) => getComputedStyle(c).opacity)).toBe("1");
  await page.emulateMedia({ media: "print" });
  expect(await dimmest(page, false)).toBe(1);
});

test("page navigation animates the content, keeps the header still and never swallows the next click", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  const header = page.locator("header").first();
  const before = await header.boundingBox();
  await watch(page);
  await go(page, "Money");
  await expect(page.getByRole("heading", { level: 1, name: "Money" })).toBeVisible();
  await expect.poll(() => seen(page)).toContain("page-in");
  expect(await header.boundingBox()).toEqual(before);
  // While a transition runs, the header and the sidebar still take clicks.
  await page.evaluate(() => {
    const start = document.startViewTransition.bind(document);
    document.startViewTransition = ((update: ViewTransitionUpdateCallback) => {
      const t = start(update);
      void t.ready.then(() => {
        const hit = (sel: string) => {
          const el = document.querySelector(sel)!, r = el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        };
        (window as unknown as { hits: boolean[] }).hits = [hit("[data-testid=settings-gear]"), hit("[data-testid=nav-sidebar] a[href='/']")];
      });
      return t;
    }) as typeof document.startViewTransition;
  });
  await go(page, "Freelance");
  await expect.poll(() => page.evaluate(() => (window as unknown as { hits?: boolean[] }).hits)).toEqual([true, true]);

  // Straight on to the next page, while the first transition may still be running.
  await go(page, "More");
  await expect(page).toHaveURL(/\/more$/);

  // A tab inside a page is instant: same pathname, no page animation.
  await go(page, "Money");
  await expect(page.getByTestId("doc-tab-invoice")).toBeVisible();
  await page.waitForTimeout(500);
  await watch(page);
  await page.getByTestId("doc-tab-invoice").click();
  await expect(page.getByTestId("doc-tab-invoice")).toHaveAttribute("aria-selected", "true");
  await page.waitForTimeout(300);
  expect(await seen(page)).not.toContain("page-in");
});

test("navigation works without the View Transitions API", async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(Document.prototype, "startViewTransition", { value: undefined, configurable: true }); });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  for (const [name, url] of [["Money", /\/money$/], ["Freelance", /\/freelance/], ["More", /\/more$/]] as const) {
    await go(page, name);
    await expect(page).toHaveURL(url);
  }
  expect(errors).toEqual([]);
});

test("assistant code is not requested until it is opened", async ({ page }) => {
  const bodies: Promise<string>[] = [];
  page.on("response", (r) => { if (/\.js(\?|$)/.test(r.url())) bodies.push(r.text().catch(() => "")); });
  const loaded = async () => (await Promise.all(bodies)).some((b) => b.includes("assistant-panel"));
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  expect(await loaded()).toBe(false);
  await page.getByTestId("assistant-open").click();
  await expect(page.getByTestId("assistant-panel")).toBeVisible();
  await expect.poll(loaded).toBe(true);
  // Closing and opening again still works.
  await page.getByTestId("assistant-close").click();
  await expect(page.getByTestId("assistant-panel")).toHaveCount(0);
  await page.getByTestId("assistant-open").click();
  await expect(page.getByTestId("assistant-panel")).toBeVisible();
});

test("Home does not shift as it loads", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { cls: number };
    w.cls = 0;
    new PerformanceObserver((l) => {
      for (const e of l.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) w.cls += e.value;
    }).observe({ type: "layout-shift", buffered: true });
  });
  for (const size of [{ width: 375, height: 667 }, { width: 1280, height: 800 }]) {
    await page.setViewportSize(size);
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(800);
    expect(await page.evaluate(() => (window as unknown as { cls: number }).cls), `${size.width}px`).toBeLessThan(0.02);
  }
});

test("the page is really on screen while a page transition runs (no blank flash)", async ({ page }) => {
  for (const [width, height] of [[390, 844], [1280, 800]]) {
    await page.setViewportSize({ width, height });
    await page.goto("/more", { waitUntil: "networkidle" });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Animation.enable");
    await cdp.send("Animation.setPlaybackRate", { playbackRate: 0.02 }); // 0.2s takes 10s, so it can be photographed
    await page.locator('a[href="/"]:visible').last().click();
    await page.waitForFunction(() => document.getAnimations().some((a) => (a as CSSAnimation).animationName === "page-in" && Number(a.currentTime) > 100));
    const clip = { x: width < 768 ? 0 : 230, y: 60, width: width < 768 ? 390 : 1000, height: 500 };
    const during = (await page.screenshot({ clip })).length;
    await cdp.send("Animation.setPlaybackRate", { playbackRate: 1 });
    await page.waitForFunction(() => !document.getAnimations().some((a) => (a as CSSAnimation).animationName === "page-in"));
    const after = (await page.screenshot({ clip })).length;
    expect(during, `${width}px: a blank area compresses to almost nothing`).toBeGreaterThan(after * 0.5);
  }
});
