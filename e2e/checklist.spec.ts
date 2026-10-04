import { test, expect, type Page } from "@playwright/test";
import { uid } from "./helpers";
import { createClient, fillItem, hydrated, markSent, openNewDoc, saveDoc, deleteDoc } from "./docs";
import { createBooking, deleteBooking } from "./bk";

const ALL = [
  ["invoice_sent", "Invoice sent"], ["payment_receipt", "Payment / receipt"], ["prep_shoot", "Prep for shoot"],
  ["shoot_event", "Shoot event"], ["backup_card", "Backup card"], ["convert_jpeg", "Convert to JPEG"],
  ["upload_link", "Upload / link"], ["client_selects", "Client selects"], ["edit_photos", "Edit photos"],
  ["album_layouts", "Album layouts"], ["album_approval", "Album approval"], ["album_amend_loop", "Amendment round(s)"],
  ["album_send_to_print", "Send to print"], ["album_wait_for_print", "Wait for print"], ["final_payment", "Final payment"],
  ["album_collect_shop", "Collect from shop"], ["deliver_final", "Deliver final"],
] as const;
const NO_ALBUM = ALL.filter(([k]) => !k.startsWith("album_"));
const steps = (p: Page) => p.locator('[data-testid^="checklist-step-"]');
const step = (p: Page, k: string) => p.getByTestId(`checklist-step-${k}`);
/** Tick/untick and wait for the server action to finish (otherwise a quick reload can cancel it). */
async function setStep(p: Page, k: string, on: boolean) {
  await Promise.all([p.waitForResponse((r) => r.request().method() === "POST"), step(p, k).setChecked(on)]);
}
const progress = (p: Page) => p.getByTestId("checklist-progress");

test.describe.configure({ mode: "serial" });

test("without album: 11 steps in order, progress n/m, tick/untick persists", async ({ page }) => {
  const id = await createBooking(page, { title: uid("ChkNoAlbum"), album: false });
  await expect(steps(page)).toHaveCount(11);
  await expect(page.getByTestId("checklist").locator("li label span")).toHaveText(NO_ALBUM.map(([, l]) => l));
  await expect(progress(page)).toHaveText("0/11");
  await setStep(page, "prep_shoot", true);
  await expect(progress(page)).toHaveText("1/11");
  await setStep(page, "shoot_event", true);
  await expect(progress(page)).toHaveText("2/11");
  await page.reload();
  await expect(step(page, "prep_shoot")).toBeChecked();
  await expect(step(page, "shoot_event")).toBeChecked();
  await expect(step(page, "backup_card")).not.toBeChecked();
  await expect(progress(page)).toHaveText("2/11");
  await setStep(page, "prep_shoot", false);
  await expect(progress(page)).toHaveText("1/11");
  await page.reload();
  await expect(step(page, "prep_shoot")).not.toBeChecked();
  await expect(progress(page)).toHaveText("1/11");
  // list card shows the same n/m
  await page.goto("/bookings");
  await expect(page.getByTestId(`booking-card-progress-${id}`)).toHaveText("1/11");
  // tick all -> Complete
  await page.goto(`/bookings/${id}`);
  for (const [k] of NO_ALBUM) if (!(await step(page, k).isChecked())) await setStep(page, k, true);
  await expect(progress(page)).toHaveText("Complete");
  await page.reload();
  await expect(progress(page)).toHaveText("Complete");
  await page.goto("/bookings");
  await expect(page.getByTestId(`booking-card-progress-${id}`)).toHaveText("Complete");
  // untick one -> back to 10/11
  await page.goto(`/bookings/${id}`);
  await setStep(page, "deliver_final", false);
  await expect(progress(page)).toHaveText("10/11");
  await deleteBooking(page, id);
});

test("with album: 17 steps; album steps appear/disappear with the album flag and progress follows", async ({ page }) => {
  const id = await createBooking(page, { title: uid("ChkAlbum"), album: true });
  await expect(steps(page)).toHaveCount(17);
  await expect(page.getByTestId("checklist").locator("li label span")).toHaveText(ALL.map(([, l]) => l));
  await expect(progress(page)).toHaveText("0/17");
  await setStep(page, "album_layouts", true);
  await setStep(page, "edit_photos", true);
  await expect(progress(page)).toHaveText("2/17");
  for (const [k] of ALL) if (!(await step(page, k).isChecked())) await setStep(page, k, true);
  await expect(progress(page)).toHaveText("Complete");
  // switch the album off: only applicable steps count (all 11 ticked -> still Complete)
  await page.goto(`/bookings/${id}/edit`);
  await hydrated(page, "booking-form");
  await page.getByTestId("booking-has-album").uncheck();
  await page.getByTestId("booking-save").click();
  await page.waitForURL(new RegExp(`/bookings/${id}$`));
  await expect(steps(page)).toHaveCount(11);
  await expect(progress(page)).toHaveText("Complete");
  // untick a non-album step, then switch the album on again: ticked album steps are remembered
  await setStep(page, "backup_card", false);
  await expect(progress(page)).toHaveText("10/11");
  await page.goto(`/bookings/${id}/edit`);
  await hydrated(page, "booking-form");
  await page.getByTestId("booking-has-album").check();
  await page.getByTestId("booking-save").click();
  await page.waitForURL(new RegExp(`/bookings/${id}$`));
  await expect(steps(page)).toHaveCount(17);
  await expect(progress(page)).toHaveText("16/17");
  await expect(step(page, "album_layouts")).toBeChecked();
  await deleteBooking(page, id);
});

test("suggestion to tick 'Invoice sent' only once a linked invoice is sent", async ({ page }) => {
  const c = await createClient(page, { name: uid("ChkSug"), name2: "" });
  const id = await createBooking(page, { title: uid("ChkSuggest"), client: c.label });
  await expect(page.getByTestId("checklist-suggest")).toHaveCount(0);
  // linked draft invoice: still no suggestion
  await page.getByTestId("booking-new-invoice").click();
  await hydrated(page);
  await fillItem(page, 0, "Job", 1, 250);
  const inv = await saveDoc(page);
  await page.goto(`/bookings/${id}`);
  await expect(page.getByTestId("checklist-suggest")).toHaveCount(0);
  // a quote never triggers it
  // send the invoice -> suggestion appears
  await page.goto(`/invoices/${inv.id}`);
  await markSent(page);
  await page.goto(`/bookings/${id}`);
  await expect(page.getByTestId("checklist-suggest")).toBeVisible();
  await expect(step(page, "invoice_sent")).not.toBeChecked();
  await page.getByTestId("checklist-suggest-accept").click();
  await expect(step(page, "invoice_sent")).toBeChecked();
  await expect(page.getByTestId("checklist-suggest")).toHaveCount(0);
  await expect(progress(page)).toHaveText("1/11");
  await page.reload();
  await expect(page.getByTestId("checklist-suggest")).toHaveCount(0);
  // unticking it manually brings the suggestion back (invoice is still sent)
  await setStep(page, "invoice_sent", false);
  await expect(page.getByTestId("checklist-suggest")).toBeVisible();
  // manual tick also hides it
  await setStep(page, "invoice_sent", true);
  await expect(page.getByTestId("checklist-suggest")).toHaveCount(0);
  void deleteDoc; void openNewDoc;
});

test("quote linked to a booking does not trigger the suggestion", async ({ page }) => {
  const c = await createClient(page, { name: uid("ChkQuote"), name2: "" });
  const id = await createBooking(page, { title: uid("ChkQ"), client: c.label });
  await page.getByTestId("booking-new-quote").click();
  await hydrated(page);
  await fillItem(page, 0, "Q", 1, 100);
  await saveDoc(page, "quote");
  await markSent(page);
  await page.goto(`/bookings/${id}`);
  await expect(page.getByTestId("checklist-suggest")).toHaveCount(0);
});
