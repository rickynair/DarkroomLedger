import { renderToBuffer } from "@react-pdf/renderer";
import { createElement } from "react";
import { getDocument } from "@/lib/documents";
import { verifyShareToken } from "@/lib/share";
import { DocumentPdf } from "@/pdf/DocumentPdf";
import { getBusiness, toPdfDocument } from "@/pdf/load";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Public PDF for a link sent to a client on WhatsApp. The token is an HMAC of the document id; void and draft documents are not served. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string; token: string }> }) {
  const { id, token } = await ctx.params;
  const docId = Number(id);
  if (!Number.isInteger(docId) || !verifyShareToken(docId, token)) return new Response("Not found", { status: 404 });
  const doc = await getDocument(docId);
  if (!doc || doc.storedStatus === "void" || doc.storedStatus === "draft") return new Response("Not found", { status: 404 });
  const biz = await getBusiness();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const buf = await renderToBuffer(createElement(DocumentPdf, { doc: toPdfDocument(doc, null), biz }) as any);
  const safe = doc.number.replace(/[^A-Za-z0-9._-]/g, "_");
  return new Response(new Uint8Array(buf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${safe}.pdf"`, "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" },
  });
}
