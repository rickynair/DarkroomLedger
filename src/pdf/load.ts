import { getDocument, type DocumentFull } from "@/lib/documents";
import { queryOne } from "@/lib/db";
import { rm } from "@/lib/money";
import type { PdfBusiness, PdfDocument } from "./types";
import { clientDisplayName } from "@/lib/clients";
import sharp from "sharp";

const LOGO_BOX = { w: 170, h: 48 };

/** Re-encode the logo as a plain RGBA PNG (the PDF renderer garbles palette PNGs) and fit it into the header box. */
async function prepareLogo(logo: string | null): Promise<Pick<PdfBusiness, "logo_data" | "logo_w" | "logo_h">> {
  const m = logo?.match(/^data:image\/(?:png|jpe?g|webp);base64,(.+)$/i);
  if (!m) return { logo_data: null };
  try {
    const { data, info } = await sharp(Buffer.from(m[1], "base64"))
      .rotate()
      .ensureAlpha()
      .resize({ width: 900, withoutEnlargement: true })
      .png({ palette: false })
      .toBuffer({ resolveWithObject: true });
    const k = Math.min(LOGO_BOX.w / info.width, LOGO_BOX.h / info.height);
    return { logo_data: `data:image/png;base64,${data.toString("base64")}`, logo_w: Math.round(info.width * k), logo_h: Math.round(info.height * k) };
  } catch {
    return { logo_data: null };
  }
}

/** The DuitNow QR as a plain RGBA PNG (the PDF renderer garbles palette PNGs), never enlarged beyond what it needs. */
async function prepareQr(qr: string | null): Promise<string | null> {
  const m = qr?.match(/^data:image\/(?:png|jpe?g|webp);base64,(.+)$/i);
  if (!m) return null;
  try {
    const data = await sharp(Buffer.from(m[1], "base64"))
      .rotate()
      .ensureAlpha()
      .resize({ width: 600, height: 600, fit: "inside", withoutEnlargement: true })
      .png({ palette: false })
      .toBuffer();
    return `data:image/png;base64,${data.toString("base64")}`;
  } catch {
    return null;
  }
}

export async function getBusiness(): Promise<PdfBusiness> {
  const b = await queryOne<PdfBusiness>(
    `select name, registration_no, address, phone, email, logo_data, bank_name, bank_account_name, bank_account_no, payment_notes,
            duitnow_id, duitnow_qr_data, payment_reference_prefix
     from business_profile where id = 1`,
  );
  if (!b) return { name: "", registration_no: "", address: "", phone: "", email: "", logo_data: null, bank_name: "", bank_account_name: "", bank_account_no: "", payment_notes: "", duitnow_id: "", duitnow_qr_data: null, payment_reference_prefix: "" };
  return { ...b, ...(await prepareLogo(b.logo_data)), duitnow_qr_data: await prepareQr(b.duitnow_qr_data ?? null) };
}

export function toPdfDocument(d: DocumentFull, stageId?: number | null): PdfDocument {
  const dl = d.discountType === "percent" ? `Discount (${d.discountValue}%)` : "Discount";
  return {
    doc_type: d.docType,
    number: d.number,
    status_label: d.status,
    issue_date: d.issueDate,
    due_date: d.shownDue,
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
    adjustments: d.adjustments.map((a) => ({ date: a.date, reason: a.reason, amount: a.amount })),
    credited: d.credited,
    is_void: d.storedStatus === "void",
    void_reason: d.voidReason,
    revises_number: d.revisesNumber,
    parent_number: d.parentNumber,
    stageId: stageId ?? null,
  };
}

export { getDocument, rm };
