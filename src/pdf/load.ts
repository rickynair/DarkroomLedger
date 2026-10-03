import { getDocument, type DocumentFull } from "@/lib/documents";
import { queryOne } from "@/lib/db";
import { rm } from "@/lib/money";
import type { PdfBusiness, PdfDocument } from "./types";
import { clientDisplayName } from "@/lib/clients";

export async function getBusiness(): Promise<PdfBusiness> {
  const b = await queryOne<PdfBusiness>(
    `select name, registration_no, address, phone, email, logo_data, bank_name, bank_account_name, bank_account_no, payment_notes
     from business_profile where id = 1`,
  );
  return (
    b ?? { name: "", registration_no: "", address: "", phone: "", email: "", logo_data: null, bank_name: "", bank_account_name: "", bank_account_no: "", payment_notes: "" }
  );
}

export function toPdfDocument(d: DocumentFull, stageId?: number | null): PdfDocument {
  const dl = d.discountType === "percent" ? `Discount (${d.discountValue}%)` : "Discount";
  return {
    doc_type: d.docType,
    number: d.number,
    status_label: d.status,
    issue_date: d.issueDate,
    due_date: d.dueDate,
    notes: d.notes,
    terms_text: d.termsText,
    client: d.client
      ? {
          display_name: clientDisplayName(d.client),
          company: d.client.company,
          email: d.client.email,
          phone: d.client.phone,
          address: d.client.address,
        }
      : null,
    category_name: d.categoryName,
    events: d.events.map((e) => ({
      label: e.label, event_date: e.eventDate, start_time: e.startTime, end_time: e.endTime, venue: e.venue,
    })),
    items: d.items.map((i) => ({ description: i.description, qty: i.qty, rate: i.rate, inclusions: i.inclusions })),
    totals: d.totals,
    discount_label: dl,
    tax_label: `Tax (${d.taxRate}%)`,
    stages: d.stages.map((s) => ({
      id: s.id, label: s.label, amount: s.amount, due_date: s.dueDate, paid: s.paid, outstanding: s.outstanding,
    })),
    payments: d.payments.map((p) => ({ paid_date: p.paidDate, amount: p.amount, method: p.method, note: p.note })),
    paid: d.paid,
    balance: d.balance,
    stageId: stageId ?? null,
  };
}

export { getDocument, rm };
