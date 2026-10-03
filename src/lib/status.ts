import { round2 } from "./money";
import { todayKL } from "./dates";

export type InvoiceStatus = "Draft" | "Sent" | "Partially Paid" | "Paid" | "Overdue";

/** Derive the display status of an invoice from stored status, payments and dates. */
export function invoiceStatus(args: {
  stored: string;
  total: number;
  paid: number;
  nextDue: string | Date | null; // earliest due date of an unpaid stage, else invoice due date
}): InvoiceStatus {
  const { stored, total, paid, nextDue } = args;
  const balance = round2(total - paid);
  if (total > 0 && balance <= 0) return "Paid";
  if (stored === "draft") return "Draft";
  const today = todayKL();
  const due = nextDue ? (typeof nextDue === "string" ? nextDue.slice(0, 10) : nextDue.toISOString().slice(0, 10)) : null;
  if (due && due < today) return "Overdue";
  if (paid > 0) return "Partially Paid";
  return "Sent";
}
