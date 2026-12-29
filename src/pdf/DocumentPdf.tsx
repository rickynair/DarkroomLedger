import { Document, Page, Text, View, Image } from "@react-pdf/renderer";
import { rm } from "@/lib/money";
import { paymentReference } from "@/lib/duitnow";
import { BOLD } from "./fonts";
import { s, fmtDate, ACCENT, BODY, INK, LINE, TINT } from "./styles";
import { Header, Footer, Pill } from "./parts";
import type { PdfBusiness, PdfDocument } from "./types";

const t12 = (t: string | null) => {
  if (!t) return "";
  const [h, m] = t.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
};
const timeRange = (a: string | null, b: string | null) =>
  a && b ? `${t12(a)} - ${t12(b)}` : a ? t12(a) : "";

// Fixed column widths: wide enough that "RM 1,234,567.00" never wraps.
const QTY = { width: 36, textAlign: "right" } as const;
const RATE = { width: 88, textAlign: "right" } as const;
const AMT = { width: 96, textAlign: "right" } as const;

function Inclusions({ list }: { list: string[] }) {
  if (!list.length) return null;
  const half = Math.ceil(list.length / 2);
  const cols = list.length > 5 ? [list.slice(0, half), list.slice(half)] : [list];
  return (
    <View style={{ flexDirection: "row", marginTop: 4 }}>
      {cols.map((col, c) => (
        <View key={c} style={{ flex: 1, paddingRight: 8 }}>
          {col.map((inc, k) => (
            <View key={k} style={{ flexDirection: "row" }}>
              <Text style={[s.small, { width: 8 }]}>{"•"}</Text>
              <Text style={[s.small, { flex: 1 }]}>{inc}</Text>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

/** A line of notes or terms; "1." / "2)" / "-" hang in their own column. */
function Line({ text, clauses = false }: { text: string; clauses?: boolean }) {
  // An agreement with "1. Heading" and "1.1 Clause" lines; plain numbered terms keep their simple look below.
  if (clauses) {
    if (!text.trim()) return null;
    if (/^\s*\d{1,2}\.\s/.test(text)) return <Text style={s.clauseHead} minPresenceAhead={30}>{text.trim()}</Text>;
    const c = text.match(/^\s*(\d{1,2}\.\d{1,2})\s+(.*)$/);
    if (c) return (
      <View style={s.clause} wrap={c[2].length > 600}>
        <Text style={{ width: 26 }}>{c[1]}</Text>
        <Text style={{ flex: 1 }}>{c[2]}</Text>
      </View>
    );
  }
  const m = text.match(/^\s*(\d{1,3}[.)]|[-•*])\s+(.*)$/);
  const short = text.length < 600;
  if (!m) return <Text style={[s.body, { marginBottom: 4 }]} wrap={!short}>{text || " "}</Text>;
  return (
    <View style={{ flexDirection: "row", marginBottom: 4 }} wrap={!short}>
      <Text style={[s.body, { width: 20 }]}>{m[1]}</Text>
      <Text style={[s.body, { flex: 1 }]}>{m[2]}</Text>
    </View>
  );
}

/** Heading plus its first line stay together, so a heading is never left alone at the foot of a page. */
function Prose({ heading, text }: { heading: string; text: string }) {
  const [first, ...rest] = text.replace(/\r/g, "").split("\n");
  const keep = first.length < 800;
  const clauses = /^\s*\d{1,2}\.\d{1,2}\s/m.test(text);
  const long = clauses && text.length > 2500; // a full agreement starts on its own page
  // The last two lines move together too, so a page never carries one stray closing line.
  const tail = rest.length >= 2 && rest.slice(-2).join("").length < 800 ? rest.splice(-2) : [];
  return (
    <View style={long ? {} : s.section} break={long}>
      <View wrap={!keep} minPresenceAhead={keep ? 0 : 60}>
        <Text style={s.h2}>{heading}</Text>
        <Line text={first} clauses={clauses} />
      </View>
      {rest.map((l, i) => <Line key={i} text={l} clauses={clauses} />)}
      {tail.length > 0 && (
        <View wrap={false}>
          {tail.map((l, i) => <Line key={i} text={l} clauses={clauses} />)}
        </View>
      )}
    </View>
  );
}

export function DocumentPdf({ doc, biz }: { doc: PdfDocument; biz: PdfBusiness }) {
  const isInvoice = doc.doc_type === "invoice";
  const stage = isInvoice && doc.stageId ? doc.stages.find((x) => x.id === doc.stageId) : undefined;
  const hasBank = !!(biz.bank_name || biz.bank_account_name || biz.bank_account_no || biz.payment_notes);
  const amountDue = stage ? stage.outstanding : doc.balance;
  // With more than one payment still to come, the headline is the next one, so the date and the amount belong together.
  const upNext = isInvoice && !stage ? doc.stages.find((x) => x.outstanding > 0) : undefined;
  const nextPay = upNext && upNext.outstanding < doc.balance ? upNext : undefined;
  const payNow = nextPay ? nextPay.outstanding : amountDue;
  const dueDate = nextPay ? nextPay.due_date : (stage ?? upNext)?.due_date ?? doc.due_date;
  // PAID / PARTIALLY PAID stamp (stage invoices are judged on their own stage)
  const paidSoFar = stage ? stage.paid : doc.paid;
  const stamp =
    isInvoice && doc.status_label !== "Void" && doc.totals.total > 0
      ? amountDue <= 0 ? "PAID" : paidSoFar > 0 ? "PARTIALLY PAID" : null
      : null;
  const pill = doc.is_void
    ? { tone: "bad" as const, text: "VOID" }
    : stamp ? { tone: stamp === "PAID" ? ("ok" as const) : ("warn" as const), text: stamp } : null;
  // DuitNow QR + payment reference: only while something is still owed
  const showPay = isInvoice && amountDue > 0;
  const qrOk = !!biz.duitnow_qr_data && /^data:image\/png;base64,/i.test(biz.duitnow_qr_data);
  const duitnowId = biz.duitnow_id?.trim() ?? "";
  const showPayBlock = isInvoice && (hasBank || (showPay && (qrOk || !!duitnowId)));
  const payRef = paymentReference(biz.payment_reference_prefix, doc.number);
  const credited = doc.credited ?? 0;
  const owes = isInvoice && !doc.is_void;

  return (
    <Document title={`${doc.number}`} author={biz.name || undefined} creator="Darkroom Ledger">
      <Page size="A4" style={s.page}>
        <View style={s.accentBar} />
        {doc.is_void && (
          <View fixed style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ fontFamily: BOLD, fontSize: 140, color: ACCENT, opacity: 0.12, letterSpacing: 8, transform: "rotate(-40deg)" }}>VOID</Text>
          </View>
        )}
        <Header biz={biz} title={isInvoice ? "Invoice" : "Quotation"} number={doc.number} pill={pill} />

        {isInvoice && doc.parent_number && (
          <Text style={[s.bold, { marginBottom: 12 }]}>Additional charges for {doc.parent_number}</Text>
        )}
        {isInvoice && doc.revises_number && (
          <Text style={[s.bold, { marginBottom: 12 }]}>Revised invoice (replaces {doc.revises_number})</Text>
        )}
        {doc.is_void && (
          <Text style={[s.bold, { color: ACCENT, marginBottom: 12 }]}>VOID{doc.void_reason ? ` - ${doc.void_reason}` : ""}</Text>
        )}

        <View style={s.strip} wrap={false}>
          <View style={s.stripRow}>
            <View style={{ width: 110 }}>
              <Text style={s.label}>Issued</Text>
              <Text style={s.stripValue}>{fmtDate(doc.issue_date)}</Text>
            </View>
            <View style={{ width: 110 }}>
              {dueDate && (
                <>
                  <Text style={s.label}>{isInvoice ? "Due" : "Valid until"}</Text>
                  <Text style={s.stripValue}>{fmtDate(dueDate)}</Text>
                </>
              )}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[s.label, s.right]}>{owes ? (nextPay ? `Next payment (${nextPay.label})` : "Amount due") : "Total"}</Text>
              <Text style={[s.stripAmount, { color: owes && amountDue > 0 ? ACCENT : INK }]}>{rm(owes ? payNow : doc.totals.total)}</Text>
            </View>
          </View>
          {stage && (
            <View style={s.stripNote}>
              <Text style={s.bold}>Invoice for: {stage.label}</Text>
              <Text style={{ color: BODY }}>
                Amount due now: {rm(stage.outstanding)}
                {stage.amount !== stage.outstanding ? `  (stage amount ${rm(stage.amount)})` : ""}
              </Text>
            </View>
          )}
        </View>

        <View style={[s.section, { flexDirection: "row" }]}>
          <View style={{ flex: 1, paddingRight: 24 }} wrap={false}>
            <Text style={s.label}>Billed to</Text>
            {doc.client ? (
              <>
                <Text style={[s.bold, { fontSize: 11, lineHeight: 1.3, marginBottom: 2 }]}>{doc.client.display_name}</Text>
                {!!doc.client.company && <Text style={s.body}>{doc.client.company}</Text>}
                {!!doc.client.address && <Text style={s.small}>{doc.client.address}</Text>}
                {!!doc.client.phone && <Text style={s.small}>{doc.client.phone}</Text>}
                {!!doc.client.email && <Text style={s.small}>{doc.client.email}</Text>}
              </>
            ) : (
              <Text style={s.small}>-</Text>
            )}
          </View>
          {doc.events.length > 0 && (
            <View style={{ flex: 1 }} wrap={doc.events.length > 8}>
              <Text style={s.label}>Event details{doc.category_name ? ` - ${doc.category_name}` : ""}</Text>
              {doc.events.map((e, i) => (
                <View key={i} style={{ marginBottom: i === doc.events.length - 1 ? 0 : 8 }} wrap={false}>
                  <Text style={[s.bold, { fontSize: 9.5, lineHeight: 1.3, marginBottom: 2 }]}>
                    {e.label ? `${e.label}: ` : ""}{fmtDate(e.event_date)}
                  </Text>
                  {!!timeRange(e.start_time, e.end_time) && <Text style={s.small}>{timeRange(e.start_time, e.end_time)}</Text>}
                  {!!e.venue && <Text style={s.small}>{e.venue}</Text>}
                </View>
              ))}
            </View>
          )}
        </View>

        {/* Line items: the header row repeats on each page the list runs onto */}
        <View style={s.section}>
          <View style={s.th} fixed minPresenceAhead={48}>
            <Text style={{ flex: 1 }}>Description</Text>
            <Text style={QTY}>Qty</Text>
            <Text style={RATE}>Rate</Text>
            <Text style={AMT}>Amount</Text>
          </View>
          {doc.items.map((it, i) => (
            <View key={i} style={s.tr} wrap={it.inclusions.length > 30}>
              <View style={{ flex: 1, paddingRight: 8 }}>
                <Text style={[s.bold, { fontSize: 9.5, lineHeight: 1.3 }]}>{it.description}</Text>
                <Inclusions list={it.inclusions} />
              </View>
              <Text style={QTY}>{Number(it.qty)}</Text>
              <Text style={RATE}>{rm(it.rate)}</Text>
              <Text style={AMT}>{rm(it.qty * it.rate)}</Text>
            </View>
          ))}
        </View>

        <View style={{ marginLeft: "auto", width: 260, marginTop: 8 }} wrap={false}>
          <Total label="Subtotal" value={rm(doc.totals.subtotal)} />
          {doc.totals.discount > 0 && <Total label={doc.discount_label} value={`- ${rm(doc.totals.discount)}`} />}
          {doc.totals.tax > 0 && <Total label={doc.tax_label} value={rm(doc.totals.tax)} />}
          <View style={[s.between, { borderTopWidth: 0.75, borderTopColor: INK, marginTop: 4, paddingTop: 8, paddingBottom: 4, fontFamily: BOLD, fontSize: 13 }]}>
            <Text>Total</Text><Text>{rm(doc.totals.total)}</Text>
          </View>
          {owes && (
            <>
              {credited > 0 && <Total label="Credit / adjustment" value={`- ${rm(credited)}`} />}
              <Total label="Amount paid" value={`${doc.paid > 0 ? "- " : ""}${rm(doc.paid)}`} />
              <View style={[s.between, { paddingVertical: 3, fontFamily: BOLD, fontSize: 11 }]}>
                <Text>Balance due</Text><Text style={{ color: doc.balance > 0 ? ACCENT : INK }}>{rm(doc.balance)}</Text>
              </View>
            </>
          )}
          {stage && (
            <View style={[s.between, { backgroundColor: TINT, borderRadius: 4, padding: 8, marginTop: 4, fontFamily: BOLD }]}>
              <Text style={{ flex: 1, paddingRight: 8 }}>Amount due ({stage.label})</Text><Text style={{ color: ACCENT }}>{rm(amountDue)}</Text>
            </View>
          )}
        </View>

        {isInvoice && doc.stages.length > 0 && (
          <View style={s.section} wrap={doc.stages.length > 12}>
            <Text style={s.h2} minPresenceAhead={48}>Payment schedule</Text>
            <View style={s.th}>
              <Text style={{ flex: 1, paddingLeft: 8 }}>Stage</Text>
              <Text style={AMT}>Amount</Text>
              <Text style={{ width: 84, paddingLeft: 16 }}>Due date</Text>
              <Text style={{ width: 56, textAlign: "right", paddingRight: 8 }}>Status</Text>
            </View>
            {doc.stages.map((st) => {
              const status = st.outstanding <= 0 ? "Paid" : st.paid > 0 ? "Partial" : "Unpaid";
              const cur = stage?.id === st.id;
              return (
                <View key={st.id} style={[s.tr, { alignItems: "center", paddingVertical: 6 }, cur ? { backgroundColor: TINT } : {}]} wrap={false}>
                  <Text style={[{ flex: 1, paddingLeft: 8, paddingRight: 8 }, cur ? s.bold : {}]}>{st.label}</Text>
                  <Text style={AMT}>{rm(st.amount)}</Text>
                  <Text style={{ width: 84, paddingLeft: 16 }}>{fmtDate(st.due_date)}</Text>
                  <View style={{ width: 56, alignItems: "flex-end", paddingRight: 8 }}>
                    <Pill tone={status === "Paid" ? "ok" : status === "Partial" ? "warn" : "plain"}>{status}</Pill>
                  </View>
                </View>
              );
            })}
          </View>
        )}

        {owes && (doc.adjustments?.length ?? 0) > 0 && (
          <Ledger heading="Credit / adjustment" rows={doc.adjustments!.map((a) => [fmtDate(a.date), a.reason, `- ${rm(a.amount)}`])} />
        )}

        {isInvoice && doc.payments.length > 0 && (
          <Ledger heading="Payments received" rows={doc.payments.map((p) => [fmtDate(p.paid_date), [p.method, p.note].filter(Boolean).join(" - "), rm(p.amount)])} />
        )}

        {showPayBlock && !doc.is_void && (
          <View style={[s.strip, s.section, { flexDirection: "row" }]} wrap={(biz.payment_notes?.length ?? 0) > 1500}>
            <View style={{ flex: 1, paddingRight: 16 }}>
              <Text style={s.h2}>Payment details</Text>
              {!!biz.bank_name && <Text style={s.pay}>Bank: {biz.bank_name}</Text>}
              {!!biz.bank_account_name && <Text style={s.pay}>Account name: {biz.bank_account_name}</Text>}
              {!!biz.bank_account_no && <Text style={s.pay}>Account no: <Text style={s.bold}>{biz.bank_account_no}</Text></Text>}
              {showPay && !!duitnowId && !qrOk && <Text style={s.pay}>DuitNow ID: <Text style={s.bold}>{duitnowId}</Text></Text>}
              {showPay && <Text style={[s.pay, { marginTop: 8 }]}>Payment reference: <Text style={s.bold}>{payRef}</Text></Text>}
              {!!biz.payment_notes && <Text style={[s.small, { marginTop: 8 }]}>{biz.payment_notes}</Text>}
            </View>
            {showPay && qrOk && (
              <View style={{ width: 120, alignItems: "center" }} wrap={false}>
                <View style={{ backgroundColor: "#ffffff", borderWidth: 0.5, borderColor: LINE, borderRadius: 8, padding: 8 }}>
                  {/* eslint-disable-next-line jsx-a11y/alt-text */}
                  <Image src={biz.duitnow_qr_data!} style={{ width: 92, height: 92, objectFit: "contain" }} />
                </View>
                <Text style={[s.small, { marginTop: 8, textAlign: "center", fontFamily: BOLD, color: INK }]}>Scan to pay with DuitNow</Text>
                {!!duitnowId && <Text style={[s.small, { textAlign: "center" }]}>{duitnowId}</Text>}
                <Text style={[s.small, { textAlign: "center" }]}>{rm(payNow)}</Text>
              </View>
            )}
          </View>
        )}

        {!!doc.notes?.trim() && <Prose heading={isInvoice ? "Notes" : "Notes & validity"} text={doc.notes.trim()} />}
        {!!doc.terms_text?.trim() && <Prose heading="Terms & conditions" text={doc.terms_text.trim()} />}

        <Footer />
      </Page>
    </Document>
  );
}

function Total({ label, value }: { label: string; value: string }) {
  return (
    <View style={[s.between, { paddingVertical: 3 }]}>
      <Text style={{ flex: 1, paddingRight: 8, color: BODY }}>{label}</Text><Text>{value}</Text>
    </View>
  );
}

/** Dated money rows (credits, payments). */
function Ledger({ heading, rows }: { heading: string; rows: [string, string, string][] }) {
  return (
    <View style={s.section} wrap={rows.length > 12}>
      <Text style={[s.h2, { marginBottom: 0, paddingBottom: 4, borderBottomWidth: 0.75, borderBottomColor: INK }]} minPresenceAhead={40}>{heading}</Text>
      {rows.map(([date, what, amount], i) => (
        <View key={i} style={s.tr} wrap={false}>
          <Text style={{ width: 80 }}>{date}</Text>
          <Text style={{ flex: 1, paddingRight: 8 }}>{what}</Text>
          <Text style={AMT}>{amount}</Text>
        </View>
      ))}
    </View>
  );
}
