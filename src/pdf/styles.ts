import { Font, StyleSheet } from "@react-pdf/renderer";
import { REG, BOLD } from "./fonts";

/** Shared look of the invoice, quotation and receipt PDFs. One accent, a 4pt spacing scale. */
export const INK = "#1c1917";
export const BODY = "#4a4541";
export const MUTED = "#6b6560";
export const LINE = "#e6e1da";
export const ACCENT = "#b3382a";
export const TINT = "#f7f4f0";
export const MARGIN = 44;

/** Pill colours (text on a soft background). The word inside always carries the meaning. */
export const TONES = {
  ok: { backgroundColor: "#e6f2ea", color: "#1f6a3f" },
  warn: { backgroundColor: "#fbefd9", color: "#7a4d0c" },
  bad: { backgroundColor: "#f9e7e4", color: ACCENT },
  plain: { backgroundColor: "#efebe5", color: BODY },
} as const;

// No hyphenation of ordinary words; only very long unbroken strings are cut so they cannot overflow a column.
Font.registerHyphenationCallback((w) => (w.length > 24 ? w.match(/.{1,12}/g)! : [w]));

export const s = StyleSheet.create({
  page: { paddingTop: MARGIN, paddingBottom: 56, paddingHorizontal: MARGIN, fontSize: 9.5, fontFamily: REG, color: INK, backgroundColor: "#ffffff" },
  accentBar: { position: "absolute", top: 0, left: 0, right: 0, height: 4, backgroundColor: ACCENT },
  bold: { fontFamily: BOLD },
  right: { textAlign: "right" },
  between: { flexDirection: "row", justifyContent: "space-between" },
  small: { fontSize: 8.5, color: MUTED, lineHeight: 1.5 },
  body: { fontSize: 9, color: BODY, lineHeight: 1.5 },
  clauseHead: { fontSize: 9, fontFamily: BOLD, color: INK, marginTop: 7, marginBottom: 2 },
  clause: { flexDirection: "row", marginBottom: 1.5, fontSize: 8, color: BODY, lineHeight: 1.4 },
  label: { fontSize: 8.5, color: MUTED, marginBottom: 4 },
  pay: { fontSize: 9.5, lineHeight: 1.5 },
  h2: { fontSize: 11, fontFamily: BOLD, marginBottom: 8 },
  section: { marginTop: 16 },
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 16 },
  bizName: { fontSize: 16, fontFamily: BOLD, lineHeight: 1.25, marginBottom: 4 },
  bizNameUnderLogo: { fontSize: 10, fontFamily: BOLD, lineHeight: 1.3, marginBottom: 2 },
  title: { fontSize: 28, color: INK, textAlign: "right", lineHeight: 1.1 },
  number: { fontSize: 11, color: MUTED, textAlign: "right", marginTop: 4 },
  pill: { borderRadius: 8, paddingVertical: 3, paddingHorizontal: 8, fontSize: 8, fontFamily: BOLD },
  strip: { backgroundColor: TINT, borderRadius: 8, paddingVertical: 12, paddingHorizontal: 16 },
  stripRow: { flexDirection: "row", alignItems: "flex-start" },
  stripValue: { fontSize: 11, fontFamily: BOLD, lineHeight: 1.2 },
  stripAmount: { fontSize: 22, fontFamily: BOLD, lineHeight: 1.1, textAlign: "right" },
  stripNote: { borderTopWidth: 0.75, borderTopColor: LINE, marginTop: 12, paddingTop: 8 },
  th: { flexDirection: "row", borderBottomWidth: 0.75, borderBottomColor: INK, paddingBottom: 4, fontSize: 8.5, color: MUTED },
  tr: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: LINE, paddingVertical: 8 },
  footer: { position: "absolute", bottom: 24, left: MARGIN, right: MARGIN, flexDirection: "row", justifyContent: "space-between", fontSize: 8, color: MUTED, borderTopWidth: 0.5, borderTopColor: LINE, paddingTop: 8 },
});

export const fmtDate = (d: string | null) => {
  if (!d) return "-";
  const [y, m, day] = d.slice(0, 10).split("-").map(Number);
  if (!y) return d;
  const mon = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m - 1];
  return `${day} ${mon} ${y}`;
};
