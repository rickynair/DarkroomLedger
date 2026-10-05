import { test, expect } from "@playwright/test";
import {
  firstName, normalisePhone, overdueMessage, quoteFollowUpMessage, remindedAgo, stageMessage, thankYouMessage, upcomingMessage, waLink,
  type MsgBiz,
} from "../src/lib/whatsapp";
import { paymentReference } from "../src/lib/duitnow";

// Pure unit tests (no browser): phone normaliser, wa.me links and message templates.

const OK: [string, string][] = [
  ["0123456789", "60123456789"],
  ["012-345 6789", "60123456789"],
  ["012 345 6789", "60123456789"],
  ["(012) 345-6789", "60123456789"],
  ["+60 12-345 6789", "60123456789"],
  ["+60123456789", "60123456789"],
  ["60123456789", "60123456789"],
  ["6012-3456789", "60123456789"],
  ["0060123456789", "60123456789"],
  ["+60 012-345 6789", "60123456789"], // trunk 0 kept after the country code
  ["123456789", "60123456789"], // typed without the leading 0
  ["012.345.6789", "60123456789"],
  ["  012-345 6789  ", "60123456789"],
  // 011 numbers are one digit longer
  ["011-2345 6789", "601123456789"],
  ["01123456789", "601123456789"],
  ["+6011-2345 6789", "601123456789"],
  ["6011 23456789", "601123456789"],
  // other mobile prefixes
  ["010-234 5678", "60102345678"],
  ["016-2345678", "60162345678"],
  ["019 876 5432", "60198765432"],
  // several numbers in one field: first usable one wins
  ["012-345 6789 / 013-987 6543", "60123456789"],
  ["03-1234 5678, 012-345 6789", "60123456789"],
  ["tel: 012-345 6789", "60123456789"],
  // other countries are passed through when the owner gave a + / 00 prefix
  ["+65 9123 4567", "6591234567"],
  ["0065 9123 4567", "6591234567"],
];
const BAD = [
  "", "   ", "abc", "n/a", "-", "0", "012", "012-345", "01234567", // too short
  "0123456789012345", // too long
  "0212345678", // 02 is not a mobile prefix
  "03-1234 5678", // landline
  "+60 3-1234 5678", // landline with country code
  "011-234567", // 011 needs 8 digits after the prefix
  "0112345678", // 011 with only 7 digits
  "+60 1", "00000000000", "+", "++", "999999999",
];

test("normalisePhone: Malaysian formats", () => {
  for (const [raw, want] of OK) expect(normalisePhone(raw), raw).toBe(want);
});

test("normalisePhone: junk and landlines are rejected", () => {
  for (const raw of BAD) expect(normalisePhone(raw), JSON.stringify(raw)).toBeNull();
  expect(normalisePhone(null)).toBeNull();
  expect(normalisePhone(undefined)).toBeNull();
});

test("normalisePhone: always digits only, starting with the country code", () => {
  for (const [raw] of OK) expect(normalisePhone(raw)).toMatch(/^[1-9]\d{7,14}$/);
});

test("waLink: builds wa.me links and encodes the message", () => {
  expect(waLink("012-345 6789")).toBe("https://wa.me/60123456789");
  const text = "Hi Arun & Priya!\nRM 1,200.00 due - thanks (100%) ?x=1#y";
  const href = waLink("+60 12-345 6789", text)!;
  expect(href.startsWith("https://wa.me/60123456789?text=")).toBe(true);
  expect(decodeURIComponent(href.split("?text=")[1])).toBe(text);
  expect(href).not.toMatch(/[ \n&#]/); // fully encoded
  expect(waLink("junk", "hello")).toBeNull();
  expect(waLink(null, "hello")).toBeNull();
});

test("firstName: first-name basis", () => {
  expect(firstName("Arun Kumar")).toBe("Arun");
  expect(firstName("  Priya ")).toBe("Priya");
  expect(firstName("Dr Lim Wei")).toBe("Lim");
  expect(firstName("Encik Ahmad")).toBe("Ahmad");
  expect(firstName("Dr")).toBe("Dr"); // a lone word stays
  expect(firstName("AIDIL SYAFIQ")).toBe("Aidil");
  expect(firstName("")).toBe("there");
  expect(firstName(null)).toBe("there");
});

const BIZ: MsgBiz = {
  name: "Imagegnation Studio", bank_name: "Maybank", bank_account_name: "Imagegnation", bank_account_no: "1122334455",
  duitnow_id: "0123456789", payment_reference_prefix: "",
};
const NO_BIZ: MsgBiz = { name: "", bank_name: "", bank_account_name: "", bank_account_no: "", duitnow_id: "", payment_reference_prefix: "" };
const TODAY = "2026-10-05";

test("overdueMessage: client, invoice, amount, due date, bank + DuitNow, sign-off", () => {
  const m = overdueMessage({ clientName: "Arun & Priya", number: "INV-0122", biz: BIZ, outstanding: 1200, dueDate: "2026-09-21", today: TODAY });
  expect(m).toContain("Hi Arun,");
  expect(m).toContain("INV-0122");
  expect(m).toContain("RM 1,200.00");
  expect(m).toContain("21 Sep 2026");
  expect(m).toContain("14 days ago");
  expect(m).toContain("Maybank");
  expect(m).toContain("1122334455");
  expect(m).toContain("DuitNow ID: 0123456789");
  expect(m).toContain("Payment reference: INV-0122");
  expect(m.trim().endsWith("Thank you,\nImagegnation Studio")).toBe(true);
  expect(m.length).toBeLessThan(600);
});

test("payment reference uses the prefix when set", () => {
  expect(paymentReference("", "INV-0122")).toBe("INV-0122");
  expect(paymentReference(" DL-", "INV-0122")).toBe("DL-INV-0122");
  const m = overdueMessage({ clientName: "A", number: "INV-0122", biz: { ...BIZ, payment_reference_prefix: "DL-" }, outstanding: 5, dueDate: "2026-10-01", today: TODAY });
  expect(m).toContain("Payment reference: DL-INV-0122");
});

test("templates without bank details or business name stay tidy", () => {
  const m = overdueMessage({ clientName: "Arun", number: "INV-1", biz: NO_BIZ, outstanding: 10, dueDate: "2026-10-04", today: TODAY });
  expect(m).not.toContain("Bank transfer");
  expect(m).not.toContain("DuitNow");
  expect(m).not.toContain("Payment reference");
  expect(m).toContain("(yesterday)");
  expect(m.trim().endsWith("Thank you!")).toBe(true);
  expect(m).not.toMatch(/undefined|null|NaN/);
});

test("stageMessage: deposit/balance, overdue vs due soon vs due today vs no date", () => {
  const base = { clientName: "Siti Aminah", number: "INV-0007", biz: BIZ, today: TODAY };
  const late = stageMessage({ ...base, stageLabel: "Booking deposit", amount: 300, dueDate: "2026-10-02" });
  expect(late).toContain("Hi Siti,");
  expect(late).toContain("your booking deposit of RM 300.00 for invoice INV-0007");
  expect(late).toContain("was due on 2 Oct 2026 (3 days ago)");
  expect(late).toContain("please ignore this message");
  const soon = stageMessage({ ...base, stageLabel: "Balance", amount: 700, dueDate: "2026-10-09" });
  expect(soon).toContain("is due on 9 Oct 2026 (in 4 days)");
  expect(soon).not.toContain("please ignore");
  expect(stageMessage({ ...base, stageLabel: "2nd payment", amount: 1, dueDate: TODAY })).toContain("is due today");
  expect(stageMessage({ ...base, stageLabel: "2nd payment", amount: 1, dueDate: "2026-10-06" })).toContain("(tomorrow)");
  expect(stageMessage({ ...base, stageLabel: "Balance", amount: 1, dueDate: null })).toContain("is now due");
});

test("upcomingMessage, thankYouMessage, quoteFollowUpMessage", () => {
  const up = upcomingMessage({ clientName: "Arun", number: "INV-3", biz: BIZ, outstanding: 450, dueDate: "2026-10-08", today: TODAY });
  expect(up).toContain("RM 450.00");
  expect(up).toContain("8 Oct 2026 (in 3 days)");
  expect(up).toContain("DuitNow ID");

  const full = thankYouMessage({ clientName: "Arun", number: "INV-3", biz: BIZ, amountPaid: 450, balance: 0 });
  expect(full).toContain("payment of RM 450.00");
  expect(full).toContain("fully settled");
  expect(full).not.toContain("DuitNow"); // no payment details on a thank-you
  const part = thankYouMessage({ clientName: "Arun", number: "INV-3", biz: BIZ, amountPaid: 100, balance: 350 });
  expect(part).toContain("remaining balance is RM 350.00");

  const q = quoteFollowUpMessage({ clientName: "Arun", number: "QUO-0009", biz: BIZ, total: 3200, sentDate: "2026-09-30" });
  expect(q).toContain("QUO-0009");
  expect(q).toContain("RM 3,200.00");
  expect(q).toContain("30 Sep 2026");
  expect(q).not.toContain("Maybank"); // a quote is not a payment request
  expect(q.trim().endsWith("Imagegnation Studio")).toBe(true);
});

test("remindedAgo", () => {
  expect(remindedAgo(null, 0, TODAY)).toBeNull();
  expect(remindedAgo("2026-10-05T03:00:00Z", 1, TODAY)).toBe("Reminded today");
  expect(remindedAgo("2026-10-04T03:00:00Z", 1, TODAY)).toBe("Reminded yesterday");
  expect(remindedAgo("2026-10-03T03:00:00Z", 2, TODAY)).toBe("Reminded 2 days ago (2 times)");
  // late evening UTC is already tomorrow in Kuala Lumpur
  expect(remindedAgo("2026-10-04T17:30:00Z", 1, TODAY)).toBe("Reminded today");
});
