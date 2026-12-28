import { test, expect } from "@playwright/test";
import { uid } from "./helpers";
import { hydrated, kl } from "./docs";
import { deleteBooking } from "./bk";

test("payment plan is off by default, saved when ticked, and starts the invoice with deposit and balance", async ({ page }) => {
  await page.goto("/jobs/new");
  await hydrated(page, "booking-form");
  await page.getByTestId("booking-more").locator("summary").click();
  await expect(page.getByTestId("booking-plan-toggle")).not.toBeChecked();
  await expect(page.getByTestId("booking-dep-pct")).toHaveCount(0);
  const title = uid("Plan");
  await page.getByTestId("booking-title").fill(title);
  await page.getByTestId("booking-event-date-0").fill(kl(40));
  await page.getByTestId("booking-plan-toggle").check();
  await page.getByTestId("booking-dep-pct").fill("40");
  await page.getByTestId("booking-dep-due").fill(kl(5));
  await page.getByTestId("booking-bal-due").fill(kl(33));
  await page.getByTestId("booking-save").click();
  await page.waitForURL(/\/bookings\/\d+$/);
  const id = Number(page.url().match(/\/(\d+)$/)![1]);
  await expect(page.getByTestId("booking-plan-summary")).toContainText("40% deposit");
  await page.goto(`/invoices/new?booking=${id}`);
  await hydrated(page);
  await expect(page.getByTestId("stage-due-0")).toHaveValue(kl(5));
  await expect(page.getByTestId("stage-due-1")).toHaveValue(kl(33));
  // a job without a plan shows nothing
  await page.goto(`/bookings/${id}/edit`);
  await hydrated(page, "booking-form");
  await page.getByTestId("booking-plan-toggle").uncheck();
  await page.getByTestId("booking-save").click();
  await page.waitForURL(/\/bookings\/\d+$/);
  await expect(page.getByTestId("booking-plan-summary")).toHaveCount(0);
  await deleteBooking(page, id);
});
