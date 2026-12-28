import type { DocumentListRow } from "./documents";
import { invoiceNudge } from "./reminders";
import { sendInvoiceMessage, waLink, normalisePhone, type MsgBiz } from "./whatsapp";
import type { JobRow } from "./jobs";

export type StepKind = "create" | "send" | "chase" | "paid";
export type NextStep = {
  kind: StepKind; label: string;
  /** Link for "create" (new invoice form). */
  href?: string;
  docId?: number; number?: string;
  /** Ready-to-send WhatsApp link (send / chase) when the client has a usable phone number. */
  waHref?: string | null;
  clientId?: number | null; clientName?: string;
};

/**
 * The one thing to do next for a job: Create invoice -> Send -> Chase -> Mark paid.
 * `invoices` = this job's invoices. Pure (the origin and share-path builder are passed in) so it can be unit-tested.
 */
export function jobNextStep(
  job: JobRow, invoices: DocumentListRow[],
  ctx: { biz: MsgBiz; link: (docId: number) => string; today: string },
): NextStep | null {
  if (job.status === "Cancelled" || job.status === "Paid") return null;
  const live = invoices.filter((r) => r.storedStatus !== "void" && !r.parentId).sort((a, b) => b.id - a.id);
  const inv = live[0];
  if (!inv) {
    if (job.kind === "own" && job.status === "To invoice") return { kind: "create", label: "Create invoice", href: `/invoices/new?booking=${job.id}` };
    return null;
  }
  const who = { docId: inv.id, number: inv.number, clientId: inv.clientId, clientName: inv.clientName };
  if (inv.storedStatus === "draft") {
    const text = sendInvoiceMessage({ clientName: inv.clientName, number: inv.number, biz: ctx.biz, total: inv.total, dueDate: inv.nextDue ?? inv.dueDate, stages: inv.stages, link: ctx.link(inv.id) });
    return { kind: "send", label: "Send invoice", ...who, waHref: waLink(inv.clientPhone, text) };
  }
  if (inv.balance <= 0) return null;
  if (inv.status === "Overdue") {
    const n = invoiceNudge(inv, ctx.biz, ctx.today);
    return { kind: "chase", label: "Chase on WhatsApp", ...who, waHref: waLink(inv.clientPhone, `${n.text}\n\nInvoice: ${ctx.link(inv.id)}`) };
  }
  return { kind: "paid", label: "Mark paid", ...who };
}

export const hasPhone = (raw: string | null | undefined) => normalisePhone(raw) !== null;
