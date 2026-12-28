import { test, expect } from "@playwright/test";
import { uid } from "./helpers";
import { hydrated, kl } from "./docs";
import { deleteBooking } from "./bk";

test("own job: How much on the short form shows on the row and starts the invoice", async ({ page }) => {
  const title = uid("Howmuch");
  await page.goto("/own/new");
  await hydrated(page, "booking-form");
  await page.getByTestId("booking-more").locator("summary").click();
  await page.getByTestId("booking-title").fill(title);
  await page.getByTestId("booking-event-date-0").fill(kl(30));
  await page.getByTestId("booking-expected").fill("2500");
  await page.getByTestId("booking-save").click();
  await page.waitForURL(/\/own\/\d+$/);
  const id = Number(page.url().match(/\/(\d+)$/)![1]);
  await page.goto(`/own?q=${title}`);
  await expect(page.getByTestId(`booking-card-${id}`)).toContainText("RM 2,500.00");
  await page.goto(`/invoices/new?booking=${id}`);
  await hydrated(page);
  await expect(page.getByTestId("doc-item-rate-0")).toHaveValue("2500");
  await deleteBooking(page, id);
});

test("old /bookings?status=<stage> and ?category= still filter, as Own jobs stage and category", async ({ page }) => {
  await page.goto("/bookings?status=confirmed");
  await expect(page).toHaveURL(/\/own\?/);
  await expect(page).toHaveURL(/stage=confirmed/);
  await expect(page.getByTestId("jobs-stage-confirmed")).toHaveClass(/border-amber/);
  await page.goto("/bookings?category=999999");
  await expect(page).toHaveURL(/cat=999999/);
  await expect(page.getByTestId("jobs-empty")).toBeVisible();
  await page.goto("/bookings?status=bogus");
  await expect(page.getByRole("heading", { name: "Own jobs" })).toBeVisible();
});
