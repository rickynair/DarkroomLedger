import { expect, type Page } from "@playwright/test";
import { kl, parseRm } from "./docs";

export type G = {
  name: string; owner?: string; contact?: string; date?: string; time?: string; location?: string; role?: string; amount?: string;
  paid?: boolean; paidDate?: string; handover?: string; next?: string; due?: string; dueTime?: string; notes?: string;
};

export const FREELANCE = "/freelance";

/** The secondary fields live in a collapsed <details>; open it before touching them. */
export async function openMore(page: Page) {
  const open = await page.getByTestId("gig-more").evaluate((s) => (s.parentElement as HTMLDetailsElement).open);
  if (!open) await page.getByTestId("gig-more").click();
}

export async function fillGig(page: Page, g: G) {
  await page.getByTestId("gig-name").fill(g.name);
  if (g.owner !== undefined) await page.getByTestId("gig-owner").fill(g.owner);
  if (g.date !== undefined) await page.getByTestId("gig-date").fill(g.date);
  if (g.time !== undefined) await page.getByTestId("gig-time").selectOption(g.time);
  if (g.role) await page.getByTestId("gig-role").selectOption(g.role);
  if (g.amount !== undefined) await page.getByTestId("gig-amount").fill(g.amount);
  if (g.paid !== undefined) await page.getByTestId("gig-paid").setChecked(g.paid);
  if (g.paidDate) await page.getByTestId("gig-paid-date").fill(g.paidDate);
  if (g.contact !== undefined || g.location !== undefined || g.handover || g.next !== undefined || g.due !== undefined || g.dueTime !== undefined || g.notes !== undefined)
    await openMore(page);
  if (g.contact !== undefined) await page.getByTestId("gig-contact").fill(g.contact);
  if (g.location !== undefined) await page.getByTestId("gig-location").fill(g.location);
  if (g.handover) await page.getByTestId("gig-handover").selectOption(g.handover);
  if (g.next !== undefined) await page.getByTestId("gig-next-action").fill(g.next);
  if (g.due !== undefined) await page.getByTestId("gig-due-date").fill(g.due);
  if (g.dueTime !== undefined) await page.getByTestId("gig-due-time").selectOption(g.dueTime);
  if (g.notes !== undefined) await page.getByTestId("gig-notes").fill(g.notes);
}

/** Before the shoot day a list card folds its buttons under "Update job": open that when it is there. */
export async function openUpdate(page: Page, id: number) {
  const s = page.getByTestId(`gig-update-${id}`);
  if ((await s.count()) && !(await s.evaluate((e) => (e.parentElement as HTMLDetailsElement).open))) await s.click();
}

/** React must be hydrated before typing into this controlled form. */
export async function hydratedGig(page: Page) {
  await page.waitForFunction(() => {
    const el = document.querySelector("[data-testid=gig-name]");
    return !!el && Object.keys(el).some((k) => k.startsWith("__reactProps"));
  });
}

export async function openNewGig(page: Page) {
  await page.goto("/gigs/new");
  await hydratedGig(page);
}

export async function saveGigForm(page: Page) {
  await expect(page.getByTestId("gig-save")).toBeEnabled();
  await page.getByTestId("gig-save").click();
}

export async function createGig(page: Page, g: G) {
  await openNewGig(page);
  await fillGig(page, g);
  await saveGigForm(page);
  await expectSaved(page);
}

/** After a save: back on the list, the toast says so, and ?saved=1 is dropped from the address. */
export async function expectSaved(page: Page) {
  await expect(page.getByTestId("toast")).toContainText(/^Saved( and added to your calendar)?$/);
  await expect(page).toHaveURL(/\/freelance(\?(?!.*saved=).*)?$/);
}

/** The list's address searching for one job: a search spans every stage (the default tab is Upcoming only). */
export const findUrl = (name: string, qs = "") => {
  const p = new URLSearchParams(qs);
  p.set("q", name);
  return `${FREELANCE}?${p}`;
};

export async function gigId(page: Page, name: string, qs = "") {
  await page.goto(findUrl(name, qs));
  const card = page.locator('[data-testid^="gig-card-"]').filter({ hasText: name });
  await expect(card).toHaveCount(1);
  return Number((await card.getAttribute("data-testid"))!.replace("gig-card-", ""));
}

export async function deleteGig(page: Page, id: number) {
  await page.goto(`/gigs/${id}/edit`);
  await page.getByTestId("gig-delete").click();
  await expect(page).toHaveURL(/\/freelance\?deleted=1/);
}

export async function gigStats(page: Page, qs = "") {
  await page.goto(`${FREELANCE}${qs}`);
  return {
    unpaid: parseRm(await page.getByTestId("gigs-unpaid-total").innerText()),
    upcoming: parseRm(await page.getByTestId("gigs-upcoming-total").innerText()),
    month: parseRm(await page.getByTestId("gigs-month-total").innerText()),
    count: Number((await page.getByTestId("gigs-count").innerText()).match(/(\d+) job/)![1]),
  };
}

export const gigNames = (page: Page) => page.locator('[data-testid^="gig-card-"] .font-semibold.break-words').allInnerTexts();
export { kl };
