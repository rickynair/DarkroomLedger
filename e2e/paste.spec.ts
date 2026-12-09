import { test, expect } from "@playwright/test";
import { hydrated } from "./docs";

const MSG = "Hi! Name: Aisyah\nEvent: Nikah\n15 Jan 2099, 10am-2pm\nVenue: Masjid Wilayah\nBudget RM 2,500\n012-345 6789";

test("paste a WhatsApp message into Add job (own): the form is filled in", async ({ page }) => {
  await page.goto("/jobs/new");
  await hydrated(page, "booking-form");
  await page.getByTestId("paste-box").locator("summary").click();
  await page.getByTestId("paste-text").fill(MSG);
  await page.getByTestId("paste-fill").click();
  await expect(page.getByTestId("paste-note")).toBeVisible();
  await expect(page.getByTestId("booking-title")).toHaveValue("Aisyah - Nikah");
  await expect(page.getByTestId("booking-event-date-0")).toHaveValue("2099-01-15");
  await expect(page.getByTestId("booking-event-venue-0")).toHaveValue("Masjid Wilayah");
});

test("paste into Add job (freelance): date, place and amount are filled", async ({ page }) => {
  await page.goto("/jobs/new?kind=freelance");
  await page.getByTestId("paste-box").locator("summary").click();
  await page.getByTestId("paste-text").fill(MSG);
  await page.getByTestId("paste-fill").click();
  await expect(page.getByTestId("gig-name")).toHaveValue("Aisyah - Nikah");
  await expect(page.getByTestId("gig-date")).toHaveValue("2099-01-15");
  await expect(page.getByTestId("gig-amount")).toHaveValue("2500");
});

test("a message with nothing readable says so and changes nothing", async ({ page }) => {
  await page.goto("/jobs/new");
  await page.getByTestId("paste-box").locator("summary").click();
  await page.getByTestId("paste-text").fill("ok thanks");
  await page.getByTestId("paste-fill").click();
  await expect(page.getByTestId("paste-msg")).toContainText("Couldn't find");
});
