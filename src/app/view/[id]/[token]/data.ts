import { getDocument } from "@/lib/documents";
import { queryOne } from "@/lib/db";
import { todayKL } from "@/lib/dates";
import { paymentReference } from "@/lib/duitnow";
import { quoteVersion } from "@/lib/quoteAccept";
import { verifyShareToken, sharePdfPath } from "@/lib/share";
import { getBusiness } from "@/pdf/load";

/** The document id when the link is genuine, else null. */
export function linkDocId(id: string, token: string): number | null {
  if (!/^[1-9]\d{0,8}$/.test(id) || typeof token !== "string") return null;
  return verifyShareToken(Number(id), token) ? Number(id) : null;
}

export const quoteExpired = (validUntil: string | null) => !!validUntil && validUntil < todayKL();

/** Gallery link of a delivered job, only when it is a real web address. */
async function galleryLink(bookingId: number | null): Promise<string | null> {
  if (bookingId == null) return null;
  const b = await queryOne<{ gallery_url: string }>(
    "select gallery_url from bookings where id = $1 and status <> 'cancelled' and (status in ('delivered','closed') or delivered_date is not null)",
    [bookingId],
  );
  const url = b?.gallery_url.trim() ?? "";
  return /^https?:\/\/\S+$/i.test(url) ? url : null;
}

/**
 * Everything the client page shows, and nothing else: it is public, so no database row is passed on.
 * Null (404) for a bad link, a draft or a voided document.
 */
export async function clientView(id: string, token: string) {
  const docId = linkDocId(id, token);
  if (docId == null) return null;
  const d = await getDocument(docId);
  if (!d || d.storedStatus === "draft" || d.storedStatus === "void") return null;
  const [biz, gallery, version] = await Promise.all([getBusiness(), galleryLink(d.bookingId), d.docType === "quote" ? quoteVersion(docId) : ""]);
  const isInvoice = d.docType === "invoice";
  const expired = !isInvoice && d.storedStatus === "sent" && quoteExpired(d.dueDate);
  const owes = isInvoice && d.balance > 0;
  const next = owes ? d.stages.find((s) => s.outstanding > 0) : undefined;
  return {
    business: { name: biz.name || "Your photographer", logo: biz.logo_data, width: biz.logo_w ?? 0, height: biz.logo_h ?? 0, phone: biz.phone, email: biz.email },
    isInvoice,
    number: d.number,
    clientName: d.clientName,
    issueDate: d.issueDate,
    dueDate: next && next.outstanding < d.balance ? next.dueDate : next?.dueDate ?? d.shownDue,
    events: d.events.map((e) => ({ label: e.label, date: e.eventDate, venue: e.venue })),
    items: d.items.map((i) => ({ description: i.description, qty: i.qty, amount: i.qty * i.rate, rate: i.rate, inclusions: i.inclusions })),
    subtotal: d.totals.subtotal,
    discount: d.totals.discount,
    discountLabel: d.discountType === "percent" ? `Discount (${d.discountValue}%)` : "Discount",
    tax: d.totals.tax,
    taxLabel: `Tax (${d.taxRate}%)`,
    total: d.totals.total,
    paid: d.paid,
    credited: d.credited,
    balance: d.balance,
    stages: isInvoice ? d.stages.map((s) => ({ label: s.label, amount: s.amount, dueDate: s.dueDate, paid: s.paid, outstanding: s.outstanding })) : [],
    terms: d.termsText.trim(),
    pay: owes
      ? {
          bank: biz.bank_name,
          accountName: biz.bank_account_name,
          accountNo: biz.bank_account_no,
          notes: biz.payment_notes,
          duitnowId: biz.duitnow_id?.trim() ?? "",
          qr: biz.duitnow_qr_data ?? null,
          reference: paymentReference(biz.payment_reference_prefix, d.number),
          next: next ? { label: next.label, amount: next.outstanding, dueDate: next.dueDate } : null,
        }
      : null,
    /** Goes back with "accept", so only the quote the client is looking at can be accepted. */
    version,
    canAccept: !isInvoice && d.storedStatus === "sent" && !expired,
    expired,
    accepted: !isInvoice && (d.storedStatus === "accepted" || d.storedStatus === "converted"),
    declined: !isInvoice && d.storedStatus === "declined",
    gallery,
    pdfPath: sharePdfPath(docId),
  };
}
