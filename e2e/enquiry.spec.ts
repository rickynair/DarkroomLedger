import { test, expect } from "@playwright/test";
import { uid } from "./helpers";
import { sql } from "./dbx";

test.describe.configure({ mode: "serial" });
test.beforeEach(async () => { await sql("delete from login_attempts where key like 'enquiry:%'"); });
test.afterAll(async () => { await sql("delete from login_attempts where key like 'enquiry:%'"); });

test.describe("public form (not logged in)", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("an enquiry creates a client, an enquiry booking and a to-do; the same email reuses the client", async ({ page }) => {
    const name = uid("Enq");
    const email = `${name.toLowerCase().replace(/\s/g, "")}@example.com`;
    await page.goto("/enquiry");
    await expect(page).toHaveURL(/\/enquiry$/);
    await page.getByTestId("enq-name").fill(name);
    await page.getByTestId("enq-phone").fill("012-3456789");
    await page.getByTestId("enq-email").fill(email);
    await page.getByTestId("enq-date").fill("2031-05-05");
    await page.getByTestId("enq-message").fill("Wedding in May");
    await page.getByTestId("enq-submit").click();
    await expect(page.getByTestId("enquiry-thanks")).toBeVisible();

    const [c] = await sql<{ id: number; kind: string; lead_source: string }>("select id, kind, lead_source from clients where email = $1", [email]);
    expect(c.kind).toBe("own");
    expect(c.lead_source).toBe("Enquiry form");
    const [b] = await sql<{ id: number; status: string; notes: string; d: string }>(
      "select b.id, b.status, b.notes, (select min(event_date)::text from booking_events e where e.booking_id = b.id) d from bookings b where b.client_id = $1", [c.id]);
    expect(b.status).toBe("enquiry");
    expect(b.notes).toContain("Wedding in May");
    expect(b.d).toBe("2031-05-05");
    expect((await sql("select 1 from tasks where client_id = $1 and booking_id = $2 and done_at is null", [c.id, b.id])).length).toBe(1);

    // A second enquiry with the same email adds a booking, not a client.
    await page.goto("/enquiry");
    await page.getByTestId("enq-name").fill(name);
    await page.getByTestId("enq-email").fill(email);
    await page.getByTestId("enq-submit").click();
    await expect(page.getByTestId("enquiry-thanks")).toBeVisible();
    expect((await sql("select 1 from clients where email = $1", [email])).length).toBe(1);
    expect((await sql("select 1 from bookings where client_id = $1", [c.id])).length).toBe(2);

    await sql("delete from tasks where client_id = $1", [c.id]);
    await sql("delete from bookings where client_id = $1", [c.id]);
    await sql("delete from clients where id = $1", [c.id]);
  });

  test("needs a name and a way to reply; a bot's hidden field stores nothing", async ({ page }) => {
    await page.goto("/enquiry");
    await page.getByTestId("enq-name").fill(uid("NoContact"));
    await page.getByTestId("enq-submit").click();
    await expect(page.getByTestId("enq-error")).toContainText("phone number or an email");

    const botName = uid("Bot");
    await page.goto("/enquiry");
    await page.getByTestId("enq-name").fill(botName);
    await page.getByTestId("enq-phone").fill("0123456789");
    await page.locator('input[name="website"]').evaluate((el: HTMLInputElement) => { el.value = "http://spam.example"; });
    await page.getByTestId("enq-submit").click();
    await expect(page.getByTestId("enquiry-thanks")).toBeVisible();
    expect((await sql("select 1 from clients where name = $1", [botName])).length).toBe(0);
  });

  test("the sixth enquiry in a row from one connection is refused", async ({ page }) => {
    for (let i = 0; i < 5; i++) {
      await page.goto("/enquiry");
      await page.getByTestId("enq-name").fill(`Flood${Date.now()}${i}`);
      await page.getByTestId("enq-email").fill(`flood${Date.now()}${i}@example.com`);
      await page.getByTestId("enq-submit").click();
      await expect(page.getByTestId("enquiry-thanks")).toBeVisible();
    }
    await page.goto("/enquiry");
    await page.getByTestId("enq-name").fill("One too many");
    await page.getByTestId("enq-email").fill("toomany@example.com");
    await page.getByTestId("enq-submit").click();
    await expect(page.getByTestId("enq-error")).toContainText("Too many");
    await sql("delete from tasks where title like 'Reply to Flood%'");
    await sql("delete from bookings where title like 'Flood%'");
    await sql("delete from clients where name like 'Flood%'");
  });
});

test("Settings shows the shareable enquiry link", async ({ page }) => {
  await page.goto("/settings?advanced=1");
  await expect(page.getByTestId("enquiry-link")).toHaveValue(/\/enquiry$/);
});
