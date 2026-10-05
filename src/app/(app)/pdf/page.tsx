import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { getDocument } from "@/lib/documents";
import { PdfSaveButton } from "@/components/PdfSaveButton";
import { PdfViewer } from "./PdfViewer";

type SP = Promise<{ doc?: string; stage?: string; payment?: string }>;

/** In-app PDF viewer: always has Back and Download, so a home-screen app never gets stuck on a bare PDF. */
export default async function PdfPage({ searchParams }: { searchParams: SP }) {
  await requireSession();
  const sp = await searchParams;
  const id = Number(sp.doc);
  const doc = Number.isInteger(id) ? await getDocument(id) : null;
  if (!doc) notFound();
  const base = doc.docType === "quote" ? "quotes" : "invoices";

  let src = `/api/documents/${doc.id}/pdf`;
  let name = doc.number;
  let back = `/${base}/${doc.id}`;
  let title = doc.number;
  if (sp.payment) {
    const idx = doc.payments.findIndex((p) => p.id === Number(sp.payment));
    if (idx < 0) notFound();
    src = `/api/documents/${doc.id}/receipt?payment=${doc.payments[idx].id}`;
    name = `RCT-${doc.number}-${idx + 1}`;
    title = `Receipt ${idx + 1} · ${doc.number}`;
  } else if (sp.stage) {
    const st = doc.stages.find((s) => s.id === Number(sp.stage));
    if (!st) notFound();
    src = `${src}?stage=${st.id}`;
    name = `${doc.number}-stage-${st.id}`;
    back = `/invoices/${doc.id}/stage/${st.id}`;
    title = `${doc.number} · ${st.label}`;
  }
  const dl = `${src}${src.includes("?") ? "&" : "?"}download=1`;

  return (
    <div className="grid gap-3 max-w-3xl mx-auto w-full min-w-0">
      <div className="flex items-center justify-between gap-2 sticky top-14 z-10 -mx-4 px-4 py-2 bg-bg/95 backdrop-blur border-b border-line">
        <Link href={back} className="btn btn-ghost" data-testid="pdf-back" aria-label={`Back to ${doc.number}`}>&larr; Back</Link>
        <h1 className="font-semibold text-sm truncate min-w-0" data-testid="pdf-title">{title}</h1>
        <PdfSaveButton src={dl} filename={`${name.replace(/[^A-Za-z0-9._-]/g, "_")}.pdf`} testid="pdf-save" />
      </div>
      <PdfViewer src={src} />
    </div>
  );
}
