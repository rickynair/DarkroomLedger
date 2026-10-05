import { Document, Page, Text, View, Image, StyleSheet } from "@react-pdf/renderer";
import { rm } from "@/lib/money";
import { PDF_FOOTER } from "@/lib/brand";
import { paymentReference } from "@/lib/duitnow";
import { REG, BOLD } from "./fonts";
import type { PdfBusiness, PdfDocument } from "./types";

const INK = "#1c1917";
const MUTED = "#6b6560";
const LINE = "#ddd8d2";
const ACCENT = "#b3382a";
const TINT = "#f6f3ef";
const OK = "#2e7d4f";
const PARTIAL = "#b7791f";

const s = StyleSheet.create({
  page: { paddingTop: 36, paddingBottom: 56, paddingHorizontal: 40, fontSize: 9.5, fontFamily: REG, color: INK, backgroundColor: "#ffffff" },
  row: { flexDirection: "row" },
  head: { flexDirection: "row", justifyContent: "space-between", marginBottom: 18 },
  bizName: { fontSize: 14, fontFamily: BOLD },
  small: { fontSize: 8.5, color: MUTED, lineHeight: 1.4 },
  title: { fontSize: 22, fontFamily: BOLD, color: ACCENT, textAlign: "right", letterSpacing: 1 },
  meta: { textAlign: "right", marginTop: 4, lineHeight: 1.5 },
  rule: { borderBottomWidth: 1.5, borderBottomColor: ACCENT, marginBottom: 14 },
  label: { fontSize: 8, color: MUTED, textTransform: "uppercase", letterSpacing: 0.8, marginBottom: 3, fontFamily: BOLD },
  block: { marginBottom: 14 },
  stageBanner: { backgroundColor: TINT, borderLeftWidth: 3, borderLeftColor: ACCENT, padding: 8, marginBottom: 14 },
  th: { flexDirection: "row", backgroundColor: TINT, borderBottomWidth: 1, borderBottomColor: LINE, paddingVertical: 5, paddingHorizontal: 6 },
  thText: { fontFamily: BOLD, fontSize: 8.5 },
  tr: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: LINE, paddingVertical: 5, paddingHorizontal: 6 },
  bullet: { fontSize: 8.5, color: MUTED, marginTop: 1.5, paddingLeft: 6 },
  right: { textAlign: "right" },
  totals: { marginLeft: "auto", width: 230, marginTop: 8 },
  totRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 2.5 },
  grand: { borderTopWidth: 1, borderTopColor: INK, marginTop: 3, paddingTop: 5, fontFamily: BOLD, fontSize: 11 },
  h2: { fontSize: 10.5, fontFamily: BOLD, marginBottom: 5, marginTop: 4 },
  footer: { position: "absolute", bottom: 24, left: 40, right: 40, flexDirection: "row", justifyContent: "space-between", fontSize: 8, color: MUTED, borderTopWidth: 0.5, borderTopColor: LINE, paddingTop: 6 },
});

const fmtDate = (d: string | null) => {
  if (!d) return "-";
  const [y, m, day] = d.slice(0, 10).split("-").map(Number);
  if (!y) return d;
  const mon = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m - 1];
  return `${day} ${mon} ${y}`;
};
const t12 = (t: string | null) => {
  if (!t) return "";
  const [h, m] = t.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
};
const timeRange = (a: string | null, b: string | null) =>
  a && b ? `${t12(a)} - ${t12(b)}` : a ? t12(a) : "";

export function DocumentPdf({ doc, biz }: { doc: PdfDocument; biz: PdfBusiness }) {
  const isInvoice = doc.doc_type === "invoice";
  const stage = isInvoice && doc.stageId ? doc.stages.find((x) => x.id === doc.stageId) : undefined;
  const logoOk = !!biz.logo_data && /^data:image\/(png|jpe?g);base64,/i.test(biz.logo_data);
  const hasBank = !!(biz.bank_name || biz.bank_account_name || biz.bank_account_no || biz.payment_notes);
  const dueDate = stage ? stage.due_date ?? doc.due_date : doc.due_date;
  const amountDue = stage ? stage.outstanding : doc.balance;
  // PAID / PARTIALLY PAID stamp (stage invoices are judged on their own stage)
  const paidSoFar = stage ? stage.paid : doc.paid;
  const stamp =
    isInvoice && doc.status_label !== "Void" && doc.totals.total > 0
      ? amountDue <= 0 ? "PAID" : paidSoFar > 0 ? "PARTIALLY PAID" : null
      : null;
  // DuitNow QR + payment reference: only while something is still owed
  const showPay = isInvoice && amountDue > 0;
  const qrOk = !!biz.duitnow_qr_data && /^data:image\/png;base64,/i.test(biz.duitnow_qr_data);
  const duitnowId = biz.duitnow_id?.trim() ?? "";
  const showPayBlock = isInvoice && (hasBank || (showPay && (qrOk || !!duitnowId)));
  const payRef = paymentReference(biz.payment_reference_prefix, doc.number);
  const credited = doc.credited ?? 0;

  return (
    <Document title={`${doc.number}`} author={biz.name || undefined} creator="Darkroom Ledger">
      <Page size="A4" style={s.page}>
        {doc.is_void && (
          <View fixed style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ fontFamily: BOLD, fontSize: 140, color: ACCENT, opacity: 0.16, letterSpacing: 8, transform: "rotate(-40deg)" }}>VOID</Text>
          </View>
        )}
        <View style={s.head}>
          <View style={{ flex: 1, paddingRight: 16 }}>
            {logoOk && (
              // eslint-disable-next-line jsx-a11y/alt-text
              <Image src={biz.logo_data!} style={{ width: biz.logo_w ?? 56, height: biz.logo_h ?? 56, marginBottom: 8 }} />
            )}
            <View>
              <Text style={s.bizName}>{biz.name || "Your Business"}</Text>
              {!!biz.registration_no?.trim() && <Text style={s.small}>SSM: {biz.registration_no.trim()}</Text>}
              {!!biz.address && <Text style={s.small}>{biz.address}</Text>}
              {!!biz.phone && <Text style={s.small}>{biz.phone}</Text>}
              {!!biz.email && <Text style={s.small}>{biz.email}</Text>}
            </View>
          </View>
          <View style={{ width: 190 }}>
            <Text style={s.title}>{isInvoice ? "INVOICE" : "QUOTATION"}</Text>
            <View style={s.meta}>
              <Text>No: <Text style={{ fontFamily: BOLD }}>{doc.number}</Text></Text>
              <Text>Issued: {fmtDate(doc.issue_date)}</Text>
              {dueDate && <Text>{isInvoice ? "Due" : "Valid until"}: {fmtDate(dueDate)}</Text>}
            </View>
            {stamp && (
              <View style={{ alignSelf: "flex-end", marginTop: 8, borderWidth: 1.5, borderColor: stamp === "PAID" ? OK : PARTIAL, borderRadius: 3, paddingVertical: 3, paddingHorizontal: 9 }}>
                <Text style={{ fontFamily: BOLD, fontSize: 12, letterSpacing: 0.8, color: stamp === "PAID" ? OK : PARTIAL }}>{stamp}</Text>
              </View>
            )}
          </View>
        </View>
        <View style={s.rule} />

        {isInvoice && doc.parent_number && (
          <Text style={{ fontFamily: BOLD, marginBottom: 10 }}>Additional charges for {doc.parent_number}</Text>
        )}
        {isInvoice && doc.revises_number && (
          <Text style={{ fontFamily: BOLD, marginBottom: 10 }}>Revised invoice (replaces {doc.revises_number})</Text>
        )}
        {doc.is_void && (
          <Text style={{ color: ACCENT, fontFamily: BOLD, marginBottom: 10 }}>VOID{doc.void_reason ? ` - ${doc.void_reason}` : ""}</Text>
        )}

        {stage && (
          <View style={s.stageBanner}>
            <Text style={{ fontFamily: BOLD }}>Invoice for: {stage.label}</Text>
            <Text style={{ marginTop: 2 }}>
              Amount due now: <Text style={{ fontFamily: BOLD, color: ACCENT }}>{rm(stage.outstanding)}</Text>
              {stage.amount !== stage.outstanding ? `  (stage amount ${rm(stage.amount)})` : ""}
            </Text>
          </View>
        )}

        <View style={[s.row, s.block]}>
          <View style={{ flex: 1, paddingRight: 12 }} wrap={false}>
            <Text style={s.label}>Bill to</Text>
            {doc.client ? (
              <>
                <Text style={{ fontFamily: BOLD }}>{doc.client.display_name}</Text>
                {!!doc.client.company && <Text>{doc.client.company}</Text>}
                {!!doc.client.address && <Text style={s.small}>{doc.client.address}</Text>}
                {!!doc.client.phone && <Text style={s.small}>{doc.client.phone}</Text>}
                {!!doc.client.email && <Text style={s.small}>{doc.client.email}</Text>}
              </>
            ) : (
              <Text style={s.small}>-</Text>
            )}
          </View>
          {doc.events.length > 0 && (
            <View style={{ flex: 1 }} wrap={false}>
              <Text style={s.label}>Event details{doc.category_name ? ` - ${doc.category_name}` : ""}</Text>
              {doc.events.map((e, i) => (
                <View key={i} style={{ marginBottom: 4 }}>
                  <Text style={{ fontFamily: BOLD }}>
                    {e.label ? `${e.label}: ` : ""}{fmtDate(e.event_date)}
                  </Text>
                  {!!timeRange(e.start_time, e.end_time) && <Text style={s.small}>{timeRange(e.start_time, e.end_time)}</Text>}
                  {!!e.venue && <Text style={s.small}>{e.venue}</Text>}
                </View>
              ))}
            </View>
          )}
        </View>

        {/* Line items */}
        <View style={s.th} fixed={false}>
          <Text style={[s.thText, { flex: 1 }]}>Description</Text>
          <Text style={[s.thText, s.right, { width: 40 }]}>Qty</Text>
          <Text style={[s.thText, s.right, { width: 75 }]}>Rate</Text>
          <Text style={[s.thText, s.right, { width: 80 }]}>Amount</Text>
        </View>
        {doc.items.map((it, i) => (
          <View key={i} style={s.tr} wrap={false}>
            <View style={{ flex: 1, paddingRight: 8 }}>
              <Text style={{ fontFamily: BOLD }}>{it.description}</Text>
              {it.inclusions.map((inc, k) => (
                <Text key={k} style={s.bullet}>{"•"} {inc}</Text>
              ))}
            </View>
            <Text style={[s.right, { width: 40 }]}>{Number(it.qty)}</Text>
            <Text style={[s.right, { width: 75 }]}>{rm(it.rate)}</Text>
            <Text style={[s.right, { width: 80 }]}>{rm(it.qty * it.rate)}</Text>
          </View>
        ))}

        <View style={s.totals} wrap={false}>
          <View style={s.totRow}><Text>Subtotal</Text><Text>{rm(doc.totals.subtotal)}</Text></View>
          {doc.totals.discount > 0 && (
            <View style={s.totRow}><Text>{doc.discount_label}</Text><Text>- {rm(doc.totals.discount)}</Text></View>
          )}
          {doc.totals.tax > 0 && (
            <View style={s.totRow}><Text>{doc.tax_label}</Text><Text>{rm(doc.totals.tax)}</Text></View>
          )}
          <View style={[s.totRow, s.grand]}><Text>Total</Text><Text>{rm(doc.totals.total)}</Text></View>
          {isInvoice && !doc.is_void && (
            <>
              {credited > 0 && <View style={s.totRow}><Text>Credit / adjustment</Text><Text>- {rm(credited)}</Text></View>}
              <View style={s.totRow}><Text>Amount paid</Text><Text>{doc.paid > 0 ? "- " : ""}{rm(doc.paid)}</Text></View>
              <View style={[s.totRow, { fontFamily: BOLD }]}><Text>Balance due</Text><Text style={{ color: doc.balance > 0 ? ACCENT : OK }}>{rm(doc.balance)}</Text></View>
            </>
          )}
          {stage && (
            <View style={[s.totRow, { backgroundColor: TINT, paddingHorizontal: 6, marginTop: 4, fontFamily: BOLD }]}>
              <Text>Amount due ({stage.label})</Text><Text style={{ color: ACCENT }}>{rm(amountDue)}</Text>
            </View>
          )}
        </View>

        {/* Payment schedule */}
        {isInvoice && doc.stages.length > 0 && (
          <View style={{ marginTop: 18 }} wrap={false}>
            <Text style={s.h2}>Payment schedule</Text>
            <View style={s.th}>
              <Text style={[s.thText, { flex: 1 }]}>Stage</Text>
              <Text style={[s.thText, s.right, { width: 80 }]}>Amount</Text>
              <Text style={[s.thText, { width: 80, paddingLeft: 10 }]}>Due date</Text>
              <Text style={[s.thText, { width: 60 }]}>Status</Text>
            </View>
            {doc.stages.map((st) => {
              const status = st.outstanding <= 0 ? "Paid" : st.paid > 0 ? "Partial" : "Unpaid";
              const cur = stage?.id === st.id;
              return (
                <View key={st.id} style={[s.tr, cur ? { backgroundColor: TINT } : {}]}>
                  <Text style={{ flex: 1, fontFamily: cur ? BOLD : REG }}>{st.label}</Text>
                  <Text style={[s.right, { width: 80 }]}>{rm(st.amount)}</Text>
                  <Text style={{ width: 80, paddingLeft: 10 }}>{fmtDate(st.due_date)}</Text>
                  <Text style={{ width: 60, color: status === "Paid" ? "#2e7d4f" : INK }}>{status}</Text>
                </View>
              );
            })}
          </View>
        )}

        {isInvoice && !doc.is_void && (doc.adjustments?.length ?? 0) > 0 && (
          <View style={{ marginTop: 14 }} wrap={false}>
            <Text style={s.h2}>Credit / adjustment</Text>
            {doc.adjustments!.map((a, i) => (
              <View key={i} style={s.tr}>
                <Text style={{ width: 80 }}>{fmtDate(a.date)}</Text>
                <Text style={{ flex: 1 }}>{a.reason}</Text>
                <Text style={[s.right, { width: 90 }]}>- {rm(a.amount)}</Text>
              </View>
            ))}
          </View>
        )}

        {isInvoice && doc.payments.length > 0 && (
          <View style={{ marginTop: 14 }} wrap={false}>
            <Text style={s.h2}>Payments received</Text>
            {doc.payments.map((p, i) => (
              <View key={i} style={s.tr}>
                <Text style={{ width: 80 }}>{fmtDate(p.paid_date)}</Text>
                <Text style={{ flex: 1 }}>{[p.method, p.note].filter(Boolean).join(" - ")}</Text>
                <Text style={[s.right, { width: 90 }]}>{rm(p.amount)}</Text>
              </View>
            ))}
          </View>
        )}

        {showPayBlock && !doc.is_void && (
          <View style={{ marginTop: 16, padding: 8, borderWidth: 0.5, borderColor: LINE, flexDirection: "row" }} wrap={false}>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={s.label}>Payment details</Text>
              {!!biz.bank_name && <Text>Bank: {biz.bank_name}</Text>}
              {!!biz.bank_account_name && <Text>Account name: {biz.bank_account_name}</Text>}
              {!!biz.bank_account_no && <Text>Account no: <Text style={{ fontFamily: BOLD }}>{biz.bank_account_no}</Text></Text>}
              {showPay && !!duitnowId && !qrOk && <Text>DuitNow ID: <Text style={{ fontFamily: BOLD }}>{duitnowId}</Text></Text>}
              {showPay && <Text style={{ marginTop: 4 }}>Payment reference: <Text style={{ fontFamily: BOLD }}>{payRef}</Text></Text>}
              {!!biz.payment_notes && <Text style={[s.small, { marginTop: 3 }]}>{biz.payment_notes}</Text>}
            </View>
            {showPay && qrOk && (
              <View style={{ width: 110, alignItems: "center" }}>
                {/* eslint-disable-next-line jsx-a11y/alt-text */}
                <Image src={biz.duitnow_qr_data!} style={{ width: 90, height: 90, objectFit: "contain" }} />
                <Text style={[s.small, { marginTop: 3, textAlign: "center", fontFamily: BOLD }]}>Scan to pay with DuitNow</Text>
                {!!duitnowId && <Text style={[s.small, { textAlign: "center" }]}>{duitnowId}</Text>}
                <Text style={[s.small, { textAlign: "center" }]}>{rm(amountDue)}</Text>
              </View>
            )}
          </View>
        )}

        {!!doc.notes?.trim() && (
          <View style={{ marginTop: 14 }}>
            <Text style={s.h2}>{isInvoice ? "Notes" : "Notes & validity"}</Text>
            <Text style={s.small}>{doc.notes}</Text>
          </View>
        )}

        {!!doc.terms_text?.trim() && (
          <View style={{ marginTop: 16 }}>
            <Text style={s.h2} minPresenceAhead={40}>Terms &amp; conditions</Text>
            {doc.terms_text.split("\n").map((l, i) => (
              <Text key={i} style={[s.small, { marginBottom: 2 }]}>{l || " "}</Text>
            ))}
          </View>
        )}

        <View style={s.footer} fixed>
          <Text>{PDF_FOOTER}</Text>
          <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}
