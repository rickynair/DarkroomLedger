import { test, expect } from "@playwright/test";
import { uid } from "./helpers";
import { sql } from "./dbx";
import { createClient, kl, quickInvoice } from "./docs";
import { createBooking, deleteBooking } from "./bk";

// Stage 2: one next-step button per job (Create -> Send -> Chase -> Mark paid), WhatsApp with a signed PDF link, phone asked for only when needed.
test.describe.configure({ mode: "serial" });

const S = { client: uid("Nxt"), title: uid("NextJob"), bookingId: 0, invId: 0, number: "", shareHref: "" };
const row = (id: number) => `b${id}`;
const decode = (href: string) => decodeURIComponent(href.split("?text=")[1] ?? "");

test("a finished, uninvoiced own job offers Create invoice", async ({ page }) => {
  const c = await createClient(page, { name: S.client, name2: "" });
  S.bookingId = await createBooking(page, { title: S.title, client: c.label, status: "delivered", events: [{ label: "Shoot", date: kl(-10) }] });
  await page.goto(`/own?q=${S.title}`);
  const b = page.getByTestId(`next-${row(S.bookingId)}`);
  await expect(b).toHaveText("Create invoice");
  await expect(b).toHaveAttribute("href", `/invoices/new?booking=${S.bookingId}`);
});

test("a draft invoice with no phone asks for the number only then, and saves it", async ({ page }) => {
  const inv = await quickInvoice(page, { client: S.client, rate: 700 });
  S.invId = inv.id; S.number = inv.number;
  await sql("update documents set booking_id = $1 where id = $2", [S.bookingId, S.invId]);
  await page.goto(`/own?q=${S.title}`);
  await expect(page.getByTestId(`next-${row(S.bookingId)}-phone`)).toBeVisible();
  await page.getByTestId(`next-${row(S.bookingId)}-phone-input`).fill("12345");
  await page.getByTestId(`next-${row(S.bookingId)}-phone-save`).click();
  await expect(page.getByTestId(`next-${row(S.bookingId)}-phone-error`)).toBeVisible();
  await page.getByTestId(`next-${row(S.bookingId)}-phone-input`).fill("012-345 6789");
  await page.getByTestId(`next-${row(S.bookingId)}-phone-save`).click();
  await expect(page.getByTestId(`next-${row(S.bookingId)}`)).toHaveText("Send on WhatsApp");
});

test("Send opens WhatsApp with the invoice message and a working public link; sending marks it sent", async ({ page, request }) => {
  await page.goto(`/own?q=${S.title}`);
  const a = page.getByTestId(`next-${row(S.bookingId)}`);
  const href = (await a.getAttribute("href"))!;
  expect(href).toContain("https://wa.me/60123456789?text=");
  const text = decode(href);
  expect(text).toContain(S.number);
  expect(text).toContain("RM 700.00");
  S.shareHref = text.match(/https?:\/\/\S+\/view\/\d+\/\S+/)![0];
  // opening is a new tab; stop it so the test page stays put, but let the click handler run
  await page.route("https://wa.me/**", (r) => r.fulfill({ status: 200, body: "ok" }));
  await a.click({ modifiers: [] });
  await expect.poll(async () => (await sql<{ status: string }>("select status from documents where id = $1", [S.invId]))[0].status).toBe("sent");
  // the message links to the client page; the PDF sits behind the same token
  const page_ = new URL(S.shareHref).pathname;
  expect((await request.get(page_)).status()).toBe(200);
  const path = page_.replace("/view/", "/share/");
  const ok = await request.get(path);
  expect(ok.status()).toBe(200);
  expect(ok.headers()["content-type"]).toContain("application/pdf");
  expect((await request.get(path.replace(/.$/, (c) => (c === "a" ? "b" : "a")))).status()).toBe(404);
  expect((await request.get(`/share/${S.invId}/nope`)).status()).toBe(404);
});

test("an overdue sent invoice becomes Chase; a not-yet-due one becomes Mark paid", async ({ page }) => {
  await sql("update documents set due_date = $1 where id = $2", [kl(-9), S.invId]);
  await page.goto(`/own?q=${S.title}`);
  const chase = page.getByTestId(`next-${row(S.bookingId)}`);
  await expect(chase).toHaveText("Chase on WhatsApp");
  expect(decode((await chase.getAttribute("href"))!)).toMatch(/outstanding|due/i);
  await sql("update documents set due_date = $1 where id = $2", [kl(14), S.invId]);
  await page.goto(`/own?q=${S.title}`);
  const paid = page.getByTestId(`next-${row(S.bookingId)}`);
  await expect(paid).toHaveText("Mark paid");
  await paid.click();
  await expect(page.getByTestId(`job-status-${row(S.bookingId)}`)).toHaveText("Paid");
  await expect(page.getByTestId(`next-${row(S.bookingId)}`)).toHaveCount(0);
});

test("cleanup", async ({ page }) => {
  await sql("delete from documents where id = $1", [S.invId]).catch(() => {});
  await deleteBooking(page, S.bookingId);
});
