import { test, expect } from "@playwright/test";
import { setTermsDeposit, termsDepositMismatch } from "../src/lib/depositSchedule";
import { quoteFollowUpMessage, sendInvoiceMessage } from "../src/lib/whatsapp";

const biz = { name: "Studio", bank_name: "", bank_account_name: "", bank_account_no: "", duitnow_id: "", payment_reference_prefix: "" };

test("the send message names the next payment, not the full total, on the deposit's date", () => {
  const base = { clientName: "Aisha", number: "INV-9", biz, total: 3000, dueDate: "2026-12-29" };
  const split = sendInvoiceMessage({ ...base, stages: [{ label: "Booking deposit", outstanding: 900, dueDate: "2026-12-29" }, { label: "Balance", outstanding: 2100, dueDate: "2027-03-06" }] });
  expect(split).toContain("invoice INV-9 for RM 3,000.00.");
  expect(split).toMatch(/next payment is RM 900\.00 \(booking deposit\), due 29 Dec/);
  expect(sendInvoiceMessage({ ...base, stages: [{ label: "Full payment", outstanding: 3000, dueDate: "2026-12-29" }] })).toMatch(/for RM 3,000\.00, due 29 Dec/);
});

test("fixing the terms changes only the percentage that disagrees", () => {
  expect(setTermsDeposit("A 50% non-refundable deposit. The 50% deposit holds the date. Late fee 5%.", 30)).toBe("A 30% non-refundable deposit. The 30% deposit holds the date. Late fee 5%.");
  const two = "Weddings: 30% deposit. Corporate: 50% deposit.";
  expect(termsDepositMismatch(two, 30)).toBeNull();
  expect(setTermsDeposit(two, 30)).toBe(two);
  expect(setTermsDeposit("Weddings: 40% deposit. Corporate: 50% deposit.", 30)).toBe("Weddings: 30% deposit. Corporate: 50% deposit.");
});

test("a quote follow-up carries the accept link again", () => {
  const a = { clientName: "Arun", number: "QUO-9", biz, total: 3200, sentDate: "2026-12-20" };
  expect(quoteFollowUpMessage({ ...a, link: "https://x.test/view/9/t" })).toContain("accept it here: https://x.test/view/9/t");
  expect(quoteFollowUpMessage(a)).not.toContain("accept it here");
});
