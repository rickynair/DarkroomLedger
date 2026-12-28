import { test, expect } from "@playwright/test";
import { uid } from "./helpers";
import { createClient, deleteDoc, kl, quickInvoice } from "./docs";
import { createGig, deleteGig, gigId } from "./gigs-util";

test.describe.configure({ mode: "serial" });

test("Earnings year view shows trend, split, best clients", async ({ page }) => {
  const name = uid("Ch");
  const owner = uid("ChartCo");
  await createGig(page, { name, owner, date: kl(0), amount: "50000000", paid: true });
  const id = await gigId(page, name);
  await page.goto("/earnings?view=year");
  await expect(page.getByTestId("trend-chart")).toBeVisible();
  await expect(page.getByTestId("earnings-split")).toContainText("Freelance");
  await expect(page.getByTestId("earnings-clients-bars")).toContainText(owner);
  await expect(page.getByTestId("earnings-clients-bars")).toContainText("1 job");
  await page.goto("/earnings?view=year&mode=profit");
  await expect(page.getByTestId("trend-chart")).toBeVisible();
  await deleteGig(page, id);
});

test("Bookings shows shoots per month and the pipeline funnel", async ({ page }) => {
  await page.goto("/bookings/board");
  await page.getByTestId("bookings-charts").locator("summary").click();
  await expect(page.getByTestId("shoot-chart")).toBeVisible();
  await expect(page.getByTestId("pipeline-funnel")).toContainText("Confirmed");
});

test("One-tap Mark paid on a freelance job", async ({ page }) => {
  const name = uid("Qp");
  await createGig(page, { name, owner: "Quick Co", date: kl(-1), amount: "120" });
  const id = await gigId(page, name);
  await expect(page.getByTestId(`gig-paid-${id}`)).toHaveAttribute("aria-pressed", "false"); // gigId left us on the list
  await page.getByTestId(`gig-paid-${id}`).click(); // one tap
  await expect(page.getByTestId(`gig-paid-${id}`)).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(page.getByTestId(`gig-paid-${id}`)).toHaveAttribute("aria-pressed", "true");
  await deleteGig(page, id);
});

test("One-tap Mark paid in full on an invoice", async ({ page }) => {
  const c = uid("Qi");
  const cl = await createClient(page, { name: c, name2: "" });
  const r = await quickInvoice(page, { client: cl.label, rate: 300, send: true });
  await page.goto("/invoices");
  page.once("dialog", (d) => d.accept());
  await page.getByTestId(`doc-quickpay-${r.id}`).click();
  await expect(page.getByTestId(`doc-quickpay-${r.id}`)).toHaveCount(0);
  await expect(page.getByTestId(`doc-card-${r.id}`)).toContainText("Paid");
  await deleteDoc(page, "invoice", r.id).catch(() => {});
});
