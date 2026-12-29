import { test, expect } from "@playwright/test";
import { acceptedEmail, enquiryEmail, sendEnquiryAlert } from "../src/lib/notify";
import { jobNextStep } from "../src/lib/nextstep";
import { verifyShareToken, shareToken } from "../src/lib/share";

test("enquiry email escapes HTML and links to the booking", () => {
  const m = enquiryEmail({ name: "<b>Ann</b>", phone: "012", email: "", type: "Wedding", date: "2027-01-02", message: "hi & bye", bookingId: 7 }, "https://x.test");
  expect(m.subject).toContain("New enquiry");
  expect(m.html).not.toContain("<b>Ann");
  expect(m.html).toContain("&lt;b&gt;Ann");
  expect(m.text).toContain("https://x.test/bookings/7");
});

test("no RESEND_API_KEY means no email and no error", async () => {
  delete process.env.RESEND_API_KEY;
  expect(await sendEnquiryAlert({ name: "A", phone: "1", email: "", type: "", date: "", message: "", bookingId: 1 }, "https://x.test", "o@x.test")).toBe(false);
});

test("share tokens verify only for their own document", () => {
  process.env.AUTH_SECRET ??= "unit-secret";
  const t = shareToken(5);
  expect(verifyShareToken(5, t)).toBe(true);
  expect(verifyShareToken(6, t)).toBe(false);
  expect(verifyShareToken(5, t + "x")).toBe(false);
});

test("next step: paid and cancelled jobs have none; own uninvoiced finished job creates", () => {
  const ctx = { biz: { name: "S", bank_name: "", bank_account_name: "", bank_account_no: "", duitnow_id: "", payment_reference_prefix: "" }, link: (id: number) => `L${id}`, today: "2026-12-09" };
  expect(jobNextStep({ kind: "own", id: 1, status: "Paid" }, [], ctx)).toBeNull();
  expect(jobNextStep({ kind: "own", id: 1, status: "Cancelled" }, [], ctx)).toBeNull();
  expect(jobNextStep({ kind: "own", id: 1, status: "Upcoming" }, [], ctx)).toBeNull();
  expect(jobNextStep({ kind: "own", id: 1, status: "To invoice" }, [], ctx)?.kind).toBe("create");
});

test("accepted-quote email names the quote, client and amount, escapes HTML and links to the quote", () => {
  const m = acceptedEmail({ quoteId: 9, number: "QUO-0009", clientName: "<i>Arun</i>", total: "RM 3,200.00" }, "https://x.test");
  expect(m.subject).toContain("QUO-0009 accepted");
  expect(m.html).not.toContain("<i>Arun");
  expect(m.text).toContain("RM 3,200.00");
  expect(m.text).toContain("https://x.test/quotes/9");
});
