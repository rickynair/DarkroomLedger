import { renderToBuffer } from "@react-pdf/renderer";
import { createElement } from "react";
import { invoicesCsv, paymentsCsv, expensesCsv, summaryCsv } from "./accountant";
import { clientDisplayName } from "./clients";
import { getDocument, listDocuments } from "./documents";
import { makeZip, type ZipFile } from "./zip";
import { DocumentPdf } from "@/pdf/DocumentPdf";
import { ReceiptPdf } from "@/pdf/ReceiptPdf";
import { getBusiness, toPdfDocument } from "@/pdf/load";

const safe = (s: string) => s.replace(/[^A-Za-z0-9._-]/g, "_");
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const txt = (s: string) => new TextEncoder().encode(s);

/** One zip for the accountant: the four yearly CSVs, a PDF of every invoice issued that year, and a receipt for every payment received that year. */
export async function yearEndZip(year: number): Promise<Uint8Array> {
  const from = `${year}-01-01`, to = `${year + 1}-01-01`;
  const [inv, pay, exp, sum, biz, docs] = await Promise.all([
    invoicesCsv(year), paymentsCsv(year), expensesCsv(year), summaryCsv(year), getBusiness(),
    listDocuments({ type: "invoice" }),
  ]);
  const files: ZipFile[] = [
    { name: `README.txt`, data: txt(`Year-end pack ${year}\n\nsummary.csv      month-by-month income and costs\ninvoices.csv     every invoice issued in ${year}\npayments.csv     every payment received in ${year}\nexpenses.csv     costs and expenses paid in ${year}\ninvoices/        a PDF of each invoice issued in ${year}\nreceipts/        a receipt for each payment received in ${year}\n`) },
    { name: `summary.csv`, data: txt(sum) }, { name: `invoices.csv`, data: txt(inv) },
    { name: `payments.csv`, data: txt(pay) }, { name: `expenses.csv`, data: txt(exp) },
  ];
  for (const d of docs.filter((d) => d.storedStatus !== "draft" && d.storedStatus !== "void" && d.issueDate >= from && d.issueDate < to)) {
    const full = await getDocument(d.id);
    if (!full) continue;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    files.push({ name: `invoices/${safe(full.number)}.pdf`, data: new Uint8Array(await renderToBuffer(createElement(DocumentPdf, { doc: toPdfDocument(full, null), biz }) as any)) });
    const seen = full.payments.map((p, i) => ({ p, seq: i + 1 }));
    for (const { p, seq } of seen) {
      if (p.paidDate < from || p.paidDate >= to) continue;
      const paidToDate = full.payments.slice(0, seq).reduce((a, x) => a + x.amount, 0);
      const stage = p.stageId ? full.stages.find((s) => s.id === p.stageId) : undefined;
      const receiptNo = `RCT-${full.number}-${seq}`;
      const buf = await renderToBuffer(createElement(ReceiptPdf, {
        biz,
        r: { receipt_no: receiptNo, invoice_no: full.number, paid_date: p.paidDate, amount: p.amount, method: p.method, note: p.note, stage_label: stage?.label ?? null,
          client_name: full.client ? clientDisplayName(full.client) : "", invoice_total: full.totals.total, paid_to_date: round2(paidToDate), balance: round2(full.totals.total - paidToDate) },
      }) as never);
      files.push({ name: `receipts/${safe(receiptNo)}.pdf`, data: new Uint8Array(buf) });
    }
  }
  return makeZip(files);
}
