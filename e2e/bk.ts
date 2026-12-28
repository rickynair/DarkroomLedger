import { expect, type Page, type Locator } from "@playwright/test";
import { hydrated } from "./docs";

export const selectedText = (l: Locator) => l.evaluate((s: HTMLSelectElement) => s.selectedOptions[0]?.text ?? "");

export type BookingEv = { label?: string; date?: string; start?: string; end?: string; venue?: string; crew?: string; notes?: string };

export async function fillBooking(
  page: Page,
  o: { title?: string; client?: string; category?: string; status?: string; album?: boolean; rounds?: string; dueDate?: string; dueTime?: string; notes?: string; events?: BookingEv[] },
) {
  if (o.title !== undefined) await page.getByTestId("booking-title").fill(o.title);
  if (o.client) await page.getByTestId("booking-client").selectOption({ label: o.client });
  if (o.category) await page.getByTestId("booking-category").selectOption({ label: o.category });
  if (o.status) await page.getByTestId("booking-status").selectOption(o.status);
  if (o.album !== undefined) await page.getByTestId("booking-has-album").setChecked(o.album);
  if (o.rounds !== undefined) await page.getByTestId("booking-amendment-rounds").fill(o.rounds);
  if (o.dueDate) await page.getByTestId("booking-due-date").fill(o.dueDate);
  if (o.dueTime) await page.getByTestId("booking-due-time").selectOption(o.dueTime);
  if (o.notes !== undefined) await page.getByTestId("booking-notes").fill(o.notes);
  for (const [i, e] of (o.events ?? []).entries()) {
    if ((await page.getByTestId(`booking-event-${i}`).count()) === 0) await page.getByTestId("booking-add-event").click();
    if (e.label !== undefined) await page.getByTestId(`booking-event-label-${i}`).fill(e.label);
    if (e.date) await page.getByTestId(`booking-event-date-${i}`).fill(e.date);
    if (e.start) await page.getByTestId(`booking-event-start-${i}`).fill(e.start);
    if (e.end) await page.getByTestId(`booking-event-end-${i}`).fill(e.end);
    if (e.venue !== undefined) await page.getByTestId(`booking-event-venue-${i}`).fill(e.venue);
    if (e.crew !== undefined) await page.getByTestId(`booking-event-crew-${i}`).fill(e.crew);
    if (e.notes !== undefined) await page.getByTestId(`booking-event-notes-${i}`).fill(e.notes);
  }
}

export async function createBooking(page: Page, o: Parameters<typeof fillBooking>[1] & { title: string }) {
  await page.goto("/bookings/new");
  await hydrated(page, "booking-form");
  await fillBooking(page, o);
  await page.getByTestId("booking-save").click();
  await page.waitForURL(/\/own\/\d+$/);
  return Number(page.url().match(/\/(\d+)$/)![1]);
}

/** Open a collapsed block on the job page (checklist, costs and profit). Safe to call when already open. */
export async function openMore(page: Page, testid: "checklist-more" | "costs-more") {
  const d = page.getByTestId(testid);
  await d.waitFor();
  if (!(await d.evaluate((e: HTMLDetailsElement) => e.open))) await d.locator("summary").first().click();
}

/** Open the job page's menu (duplicate, cancel, edit, delete). Retries until the page has hydrated. */
export async function openJobMenu(page: Page) {
  await expect(async () => {
    if (!(await page.getByRole("menu").count())) await page.getByTestId("booking-menu").click();
    await expect(page.getByRole("menu")).toBeVisible({ timeout: 1000 });
  }).toPass();
}

/** Put one section of the job page in edit mode. */
export async function editSection(page: Page, id: "when" | "money" | "delivery" | "notes") {
  await expect(async () => {
    if (!(await page.getByTestId(`form-${id}`).count())) await page.getByTestId(`section-edit-${id}`).click();
    await expect(page.getByTestId(`form-${id}`)).toBeVisible({ timeout: 1000 });
  }).toPass();
}

export async function deleteBooking(page: Page, id: number) {
  await page.goto(`/own/${id}`);
  if (!(await page.getByTestId("booking-menu").count())) return;
  await openJobMenu(page);
  page.once("dialog", (d) => d.accept());
  await page.getByTestId("booking-delete").click();
  await expect(page).toHaveURL(/\/own$/);
}
