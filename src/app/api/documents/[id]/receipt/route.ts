import { renderToBuffer } from "@react-pdf/renderer";
import { createElement } from "react";
import { getSession } from "@/lib/auth";
import { clientDisplayName } from "@/lib/clients";
import { getDocument } from "@/lib/documents";
import { ReceiptPdf } from "@/pdf/ReceiptPdf";
import { getBusiness } from "@/pdf/load";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await getSession())) return new Response("Unauthorized", { status: 401 });
  const { id } = await ctx.params;
  const docId = Number(id);
  const doc = Number.isInteger(docId) ? await getDocument(docId) : null;
  if (!doc || doc.docType !== "invoice") return new Response("Not found", { status: 404 });

  const url = new URL(req.url);
  const payId = Number(url.searchParams.get("payment"));
  const idx = doc.payments.findIndex((p) => p.id === payId);
  if (!Number.isInteger(payId) || idx < 0) return new Response("Payment not found", { status: 404 });
  const p = doc.payments[idx];
  const seq = idx + 1;
  const receiptNo = `RCT-${doc.number}-${seq}`;
  const stage = p.stageId ? doc.stages.find((s) => s.id === p.stageId) : undefined;
  const paidToDate = doc.payments.slice(0, seq).reduce((a, x) => a + x.amount, 0);
  const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

  const biz = await getBusiness();
  const buf = await renderToBuffer(
    createElement(ReceiptPdf, {
      biz,
      r: {
        receipt_no: receiptNo,
        invoice_no: doc.number,
        paid_date: p.paidDate,
        amount: p.amount,
        method: p.method,
        note: p.note,
        stage_label: stage?.label ?? null,
        client_name: doc.client ? clientDisplayName(doc.client) : "",
        invoice_total: doc.totals.total,
        paid_to_date: round2(paidToDate),
        balance: round2(doc.totals.total - paidToDate),
      },
    }) as never,
  );
  const disp = url.searchParams.get("download") === "1" ? "attachment" : "inline";
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${disp}; filename="${receiptNo.replace(/[^A-Za-z0-9._-]/g, "_")}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
