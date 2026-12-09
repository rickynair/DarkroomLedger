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
  await page.waitForURL(/\/bookings\/\d+$/);
  return Number(page.url().match(/\/(\d+)$/)![1]);
}

export async function deleteBooking(page: Page, id: number) {
  await page.goto(`/bookings/${id}`);
  const btn = page.getByTestId("booking-delete");
  if (!(await btn.count())) return;
  page.once("dialog", (d) => d.accept());
  await btn.click();
  await expect(page).toHaveURL(/\/jobs\?kind=own$/);
}
