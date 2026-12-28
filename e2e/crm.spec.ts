import { test, expect } from "@playwright/test";
import { uid } from "./helpers";
import { createClient, kl } from "./docs";
import { createBooking, deleteBooking } from "./bk";

test.describe.configure({ mode: "serial" });

test("To-do: add, complete, reopen, delete; reachable from More", async ({ page }) => {
  const title = uid("Todo");
  await page.goto("/tasks");
  await page.getByTestId("task-title").fill(title);
  await page.getByTestId("task-due").fill(kl(0));
  await page.getByTestId("task-add").click();
  const row = page.getByTestId("tasks-open").locator("li", { hasText: title });
  await expect(row).toBeVisible();
  await page.goto("/more");
  await page.getByTestId("more-todos").click();
  await expect(page).toHaveURL(/\/tasks$/);
  await expect(page.getByTestId("tasks-open")).toContainText(title);
  await row.getByRole("button", { name: /^Done:/ }).click();
  await expect(page.getByTestId("tasks-open")).not.toContainText(title);
  await page.getByText(/Recently done/).click();
  await page.getByRole("button", { name: `Reopen ${title}` }).click();
  await expect(page.getByTestId("tasks-open")).toContainText(title);
  await page.getByTestId("tasks-open").locator("li", { hasText: title }).getByRole("button", { name: `Delete ${title}` }).click();
  await expect(page.getByTestId("tasks-open")).not.toContainText(title);
});

test("Client page: tags, source, notes, dates, task and timeline; tag filter on the list", async ({ page }) => {
  const name = uid("Crm");
  const c = await createClient(page, { name, name2: "" });
  await page.goto("/clients");
  await page.getByTestId("client-search").fill(name);
  await page.getByTestId("client-search").press("Enter");
  await page.locator(`[data-testid^=client-card-]`, { hasText: name }).first().click();
  await expect(page.getByTestId("client-crm")).toBeHidden(); // tucked under "More about this client"
  await page.getByTestId("client-more").getByText(/More about this client/).click();
  await expect(page.getByTestId("client-crm")).toBeVisible();
  await expect(page.getByTestId("client-lifetime")).toContainText("RM");

  const tag = `t${Date.now() % 100000}`;
  await page.getByTestId("client-lead-source").fill("Referral");
  await page.getByTestId("client-tags").fill(`${tag}, VIP`);
  await page.getByTestId("client-profile-save").click();
  await expect(page.getByTestId("client-tags")).toHaveValue(`${tag}, vip`);

  await page.getByTestId("note-body").fill("Likes candid shots");
  await page.getByTestId("note-add").click();
  await expect(page.getByTestId("client-notes")).toContainText("Likes candid shots");
  await expect(page.getByTestId("client-timeline")).toContainText("Likes candid shots");

  await page.getByTestId("date-label").fill("Anniversary");
  await page.getByTestId("date-value").fill("2020-12-25");
  await page.getByTestId("date-add").click();
  await expect(page.getByTestId("client-dates")).toContainText("Anniversary");

  await page.getByTestId("client-task-title").fill("Send proofs");
  await page.getByTestId("client-task-add").click();
  await expect(page.getByTestId("client-tasks")).toContainText("Send proofs");

  await page.goto(`/clients?tag=${tag}`);
  await expect(page.getByText(c.display)).toBeVisible();
  await expect(page.getByTestId(`client-tag-${tag}`)).toBeVisible();
  await page.goto("/clients?tag=zzz-none");
  await expect(page.getByText(c.display)).toHaveCount(0);
});

test("Board: move a booking forward and back one stage", async ({ page }) => {
  const title = uid("Brd");
  const id = await createBooking(page, { title, status: "enquiry" });
  await page.goto("/bookings?view=board");
  await expect(page.getByTestId("board-enquiry")).toContainText(title);
  await page.getByTestId(`board-next-${id}`).click();
  await expect(page.getByTestId("board-confirmed")).toContainText(title);
  await page.getByTestId(`board-back-${id}`).click();
  await expect(page.getByTestId("board-enquiry")).toContainText(title);
  await deleteBooking(page, id);
});

test("Tidy-up screen changes a job's role and photo status", async ({ page }) => {
  const { createGig, deleteGig, gigId } = await import("./gigs-util");
  const name = uid("Fx");
  await createGig(page, { name, owner: "Fix Co", date: kl(-2), amount: "90" });
  const id = await gigId(page, name);
  await page.goto("/gigs/fix");
  await page.getByTestId(`fix-role-${id}`).selectOption("2nd Shooter");
  await page.getByTestId(`fix-handover-${id}`).selectOption("Complete");
  await page.getByTestId(`fix-save-${id}`).click();
  await page.waitForLoadState("networkidle");
  await page.reload();
  await expect(page.getByTestId(`fix-role-${id}`)).toHaveValue("2nd Shooter");
  await expect(page.getByTestId(`fix-handover-${id}`)).toHaveValue("Complete");
  await deleteGig(page, id);
});
