import { Document, Page, Text, View } from "@react-pdf/renderer";
import { rm } from "@/lib/money";
import { ringgitToWords } from "@/lib/words";
import { s, fmtDate, ACCENT, BODY, INK, LINE, MUTED } from "./styles";
import { BOLD } from "./fonts";
import { Header, Footer } from "./parts";
import type { PdfBusiness } from "./types";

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
  const forWhat = `Invoice ${r.invoice_no}${r.stage_label ? ` - ${r.stage_label}` : ""}`;
  const rows: [string, string][] = [
    ["Received from", r.client_name || "-"],
    ["Payment for", forWhat],
    ["Payment date", fmtDate(r.paid_date)],
    ["Payment method", r.method || "-"],
    ...(r.note?.trim() ? [["Note", r.note] as [string, string]] : []),
  ];
  return (
    <Document title={r.receipt_no} author={biz.name || undefined} creator="Darkroom Ledger">
      <Page size="A4" style={s.page}>
        <View style={s.accentBar} />
        <Header biz={biz} title="Receipt" number={r.receipt_no} />

        <View style={s.strip} wrap={false}>
          <View style={s.stripRow}>
            <View style={{ width: 130 }}>
              <Text style={s.label}>Date</Text>
              <Text style={s.stripValue}>{fmtDate(r.paid_date)}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[s.label, s.right]}>Amount received</Text>
              <Text style={s.stripAmount}>{rm(r.amount)}</Text>
            </View>
          </View>
          <Text style={[s.stripNote, { color: BODY }]}>{ringgitToWords(r.amount)}</Text>
        </View>

        <View style={s.section}>
          {rows.map(([k, v], i) => (
            <View key={k} style={s.tr} wrap={false}>
              <Text style={{ width: 130, color: MUTED }}>{k}</Text>
              <Text style={[{ flex: 1 }, i === 0 ? s.bold : {}]}>{v}</Text>
            </View>
          ))}
        </View>

        <View style={[s.section, { width: 260, marginLeft: "auto" }]} wrap={false}>
          <Text style={s.h2}>Invoice summary</Text>
          <View style={[s.between, { paddingVertical: 3 }]}><Text style={{ color: BODY }}>Invoice total</Text><Text>{rm(r.invoice_total)}</Text></View>
          <View style={[s.between, { paddingVertical: 3 }]}><Text style={{ color: BODY }}>Total paid to date</Text><Text>{rm(r.paid_to_date)}</Text></View>
          <View style={[s.between, { borderTopWidth: 0.75, borderTopColor: INK, marginTop: 4, paddingTop: 8, fontFamily: BOLD, fontSize: 11 }]}>
            <Text>Balance remaining</Text><Text style={{ color: r.balance > 0 ? ACCENT : INK }}>{rm(r.balance)}</Text>
          </View>
        </View>

        <Text style={[s.small, { marginTop: 32, paddingTop: 12, borderTopWidth: 0.5, borderTopColor: LINE }]}>This is a computer-generated receipt and does not require a signature.</Text>

        <Footer />
      </Page>
    </Document>
  );
}
