import { renderToBuffer } from "@react-pdf/renderer";
import { createElement } from "react";
import { getSession } from "@/lib/auth";
import { getDocument } from "@/lib/documents";
import { DocumentPdf } from "@/pdf/DocumentPdf";
import { getBusiness, toPdfDocument } from "@/pdf/load";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await getSession())) return new Response("Unauthorized", { status: 401 });
  const { id } = await ctx.params;
  const docId = Number(id);
  const doc = Number.isInteger(docId) ? await getDocument(docId) : null;
  if (!doc) return new Response("Not found", { status: 404 });

  const url = new URL(req.url);
  const stageParam = url.searchParams.get("stage");
  let stageId: number | null = null;
  if (stageParam) {
    stageId = Number(stageParam);
    if (!doc.stages.some((s) => s.id === stageId)) return new Response("Stage not found", { status: 404 });
  }
  const biz = await getBusiness();
  const pdfDoc = toPdfDocument(doc, stageId);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const buf = await renderToBuffer(createElement(DocumentPdf, { doc: pdfDoc, biz }) as any);

  const safe = doc.number.replace(/[^A-Za-z0-9._-]/g, "_");
  const filename = stageId ? `${safe}-stage-${stageId}.pdf` : `${safe}.pdf`;
  const disp = url.searchParams.get("download") === "1" ? "attachment" : "inline";
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${disp}; filename="${filename}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
