import { Document, Page, Text, View, Image, StyleSheet } from "@react-pdf/renderer";
import { rm } from "@/lib/money";
import { PDF_FOOTER } from "@/lib/brand";
import { ringgitToWords } from "@/lib/words";
import type { PdfBusiness } from "./types";

const INK = "#1c1917";
const MUTED = "#6b6560";
const LINE = "#ddd8d2";
const ACCENT = "#b3382a";
const TINT = "#f6f3ef";

const s = StyleSheet.create({
  page: { paddingTop: 36, paddingBottom: 56, paddingHorizontal: 40, fontSize: 10, fontFamily: "Helvetica", color: INK, backgroundColor: "#ffffff" },
  row: { flexDirection: "row" },
  small: { fontSize: 8.5, color: MUTED, lineHeight: 1.4 },
  label: { fontSize: 8, color: MUTED, textTransform: "uppercase", letterSpacing: 0.8, marginBottom: 3, fontFamily: "Helvetica-Bold" },
  kv: { flexDirection: "row", paddingVertical: 6, borderBottomWidth: 0.5, borderBottomColor: LINE },
  k: { width: 130, color: MUTED },
  footer: { position: "absolute", bottom: 24, left: 40, right: 40, flexDirection: "row", justifyContent: "space-between", fontSize: 8, color: MUTED, borderTopWidth: 0.5, borderTopColor: LINE, paddingTop: 6 },
});

const fmtDate = (d: string) => {
  const [y, m, day] = d.slice(0, 10).split("-").map(Number);
  if (!y) return d;
  return `${day} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m - 1]} ${y}`;
};

export type PdfReceipt = {
  receipt_no: string;
  invoice_no: string;
  paid_date: string;
  amount: number;
  method: string;
  note: string;
  stage_label: string | null;
  client_name: string;
  invoice_total: number;
  paid_to_date: number;
  balance: number;
};

export function ReceiptPdf({ r, biz }: { r: PdfReceipt; biz: PdfBusiness }) {
  const logoOk = !!biz.logo_data && /^data:image\/(png|jpe?g);base64,/i.test(biz.logo_data);
  const forWhat = `Invoice ${r.invoice_no}${r.stage_label ? ` - ${r.stage_label}` : ""}`;
  return (
    <Document title={r.receipt_no} author={biz.name || undefined} creator="Darkroom Ledger">
      <Page size="A4" style={s.page}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 18 }}>
          <View style={[s.row, { flex: 1, paddingRight: 16 }]}>
            {logoOk && (
              // eslint-disable-next-line jsx-a11y/alt-text
              <Image src={biz.logo_data!} style={{ width: 56, height: 56, objectFit: "contain", marginRight: 12 }} />
            )}
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 14, fontFamily: "Helvetica-Bold" }}>{biz.name || "Your Business"}</Text>
              {!!biz.registration_no?.trim() && <Text style={s.small}>SSM: {biz.registration_no.trim()}</Text>}
              {!!biz.address && <Text style={s.small}>{biz.address}</Text>}
              {!!biz.phone && <Text style={s.small}>{biz.phone}</Text>}
              {!!biz.email && <Text style={s.small}>{biz.email}</Text>}
            </View>
          </View>
          <View style={{ width: 190 }}>
            <Text style={{ fontSize: 22, fontFamily: "Helvetica-Bold", color: ACCENT, textAlign: "right", letterSpacing: 1 }}>RECEIPT</Text>
            <Text style={{ textAlign: "right", marginTop: 6 }}>No: <Text style={{ fontFamily: "Helvetica-Bold" }}>{r.receipt_no}</Text></Text>
            <Text style={{ textAlign: "right", marginTop: 3 }}>Date: {fmtDate(r.paid_date)}</Text>
          </View>
        </View>
        <View style={{ borderBottomWidth: 1.5, borderBottomColor: ACCENT, marginBottom: 18 }} />

        <View style={{ backgroundColor: TINT, borderLeftWidth: 3, borderLeftColor: ACCENT, padding: 12, marginBottom: 18 }} wrap={false}>
          <Text style={s.label}>Amount received</Text>
          <Text style={{ fontSize: 22, fontFamily: "Helvetica-Bold" }}>{rm(r.amount)}</Text>
          <Text style={{ marginTop: 6, fontSize: 9.5 }}>{ringgitToWords(r.amount)}</Text>
        </View>

        <View wrap={false}>
          <View style={s.kv}><Text style={s.k}>Received from</Text><Text style={{ flex: 1, fontFamily: "Helvetica-Bold" }}>{r.client_name || "-"}</Text></View>
          <View style={s.kv}><Text style={s.k}>Payment for</Text><Text style={{ flex: 1 }}>{forWhat}</Text></View>
          <View style={s.kv}><Text style={s.k}>Payment date</Text><Text style={{ flex: 1 }}>{fmtDate(r.paid_date)}</Text></View>
          <View style={s.kv}><Text style={s.k}>Payment method</Text><Text style={{ flex: 1 }}>{r.method || "-"}</Text></View>
          {!!r.note?.trim() && <View style={s.kv}><Text style={s.k}>Note</Text><Text style={{ flex: 1 }}>{r.note}</Text></View>}
        </View>

        <View style={{ marginTop: 22, width: 260, marginLeft: "auto" }} wrap={false}>
          <Text style={s.label}>Invoice summary</Text>
          <View style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 3 }}><Text>Invoice total</Text><Text>{rm(r.invoice_total)}</Text></View>
          <View style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 3 }}><Text>Total paid to date</Text><Text>{rm(r.paid_to_date)}</Text></View>
          <View style={{ flexDirection: "row", justifyContent: "space-between", paddingTop: 5, marginTop: 3, borderTopWidth: 1, borderTopColor: INK, fontFamily: "Helvetica-Bold" }}>
            <Text>Balance remaining</Text><Text style={{ color: r.balance > 0 ? ACCENT : "#2e7d4f" }}>{rm(r.balance)}</Text>
          </View>
        </View>

        <Text style={[s.small, { marginTop: 30 }]}>This is a computer-generated receipt and does not require a signature.</Text>

        <View style={s.footer} fixed>
          <Text>{PDF_FOOTER}</Text>
          <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}
