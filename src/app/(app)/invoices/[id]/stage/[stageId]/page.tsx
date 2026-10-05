import { PdfSaveButton } from "@/components/PdfSaveButton";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { getDocument } from "@/lib/documents";
import { rm } from "@/lib/money";
import { fmtDate } from "../../../ui";

export default async function StageInvoicePage({ params }: { params: Promise<{ id: string; stageId: string }> }) {
  await requireSession();
  const { id, stageId } = await params;
  const doc = await getDocument(Number(id));
  const stage = doc?.stages.find((s) => s.id === Number(stageId));
  if (!doc || doc.docType !== "invoice" || !stage) notFound();
  if (doc.storedStatus === "void") notFound();
  return (
    <div className="grid gap-4 max-w-xl">
      <h1 className="page-title">{doc.number} · {stage.label}</h1>
      <section className="card grid gap-2 text-sm" data-testid="stage-invoice">
        <p>Client: <strong>{doc.clientName}</strong></p>
        <p>Amount due: <strong data-testid="stage-invoice-amount">{rm(stage.amount)}</strong>{stage.amountType === "percent" ? ` (${stage.amountValue}% of ${rm(doc.totals.total)})` : ""}</p>
        <p>Due date: {fmtDate(stage.dueDate)}</p>
        <p>Paid so far: {rm(stage.paid)} · Outstanding: {rm(stage.outstanding)}</p>
        <p className="text-muted">{stage.issued ? "Issued" : "Not issued yet"}</p>
      </section>
      <div className="flex flex-wrap gap-2">
        <Link href={`/pdf?doc=${doc.id}&stage=${stage.id}`} className="btn btn-ghost" data-testid="stage-pdf">View PDF</Link>
        <PdfSaveButton src={`/api/documents/${doc.id}/pdf?stage=${stage.id}&download=1`} filename={`${doc.number}-stage-${stage.id}.pdf`} testid="stage-pdf-download" />
        <Link href={`/invoices/${doc.id}`} className="btn btn-ghost">Back to invoice</Link>
      </div>
    </div>
  );
}
