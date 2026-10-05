import { PdfSaveButton } from "@/components/PdfSaveButton";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { getDocument } from "@/lib/documents";
import { BusinessHeader } from "../../invoices/BusinessHeader";
import { createBookingFromDocumentAction } from "../../bookings/actions";
import { ActionButton } from "../../invoices/ActionButton";
import { DocBody, StatusBadge, fmtDate } from "../../invoices/ui";
import { deleteDocumentAction, markSentAction } from "../../invoices/actions";
import { convertQuoteAction, setQuoteStatusAction } from "../actions";
import { VoidPanel } from "../../invoices/LifecycleForms";

export default async function QuotePage({ params }: { params: Promise<{ id: string }> }) {
  await requireSession();
  const { id } = await params;
  const doc = await getDocument(Number(id));
  if (!doc || doc.docType !== "quote") notFound();
  const s = doc.storedStatus;
  const isVoid = s === "void";
  const converted = s === "converted" || isVoid;
  const canVoid = s === "sent" || s === "accepted" || s === "declined";
  return (
    <div className="grid gap-4 max-w-3xl">
      <BusinessHeader />
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="page-title" data-testid="doc-number">{doc.number}</h1>
          <p className="text-sm text-muted">{doc.clientName || "No client"}{doc.client?.company ? ` · ${doc.client.company}` : ""}</p>
          {doc.categoryName && <p className="text-sm text-muted">{doc.categoryName}</p>}
          <p className="text-sm text-muted">Issued {fmtDate(doc.issueDate)} · Valid until {fmtDate(doc.dueDate)}</p>
          {doc.convertedToId && <p className="text-sm">Converted to <Link className="text-amber underline" href={`/invoices/${doc.convertedToId}`} data-testid="quote-converted-link">{doc.convertedToNumber}</Link></p>}
        </div>
        <StatusBadge status={doc.status} />
      </div>
      {isVoid && (
        <div role="status" className="card border-bad text-sm" data-testid="void-banner">
          <p className="font-semibold">This quote is void.</p>
          <p className="text-muted">Reason: <span data-testid="void-reason-text">{doc.voidReason}</span></p>
        </div>
      )}
      <div className="flex flex-wrap gap-2 items-start">
        {!converted && <Link href={`/quotes/${doc.id}/edit`} data-testid="doc-edit" className="btn btn-ghost">Edit</Link>}
        {s === "draft" && <ActionButton action={markSentAction.bind(null, doc.id)} label="Mark as sent" testid="doc-mark-sent" className="btn btn-ghost" />}
        {s === "sent" && <ActionButton action={setQuoteStatusAction.bind(null, doc.id, "accepted")} label="Mark accepted" testid="quote-accept" className="btn btn-ghost" />}
        {s === "sent" && <ActionButton action={setQuoteStatusAction.bind(null, doc.id, "declined")} label="Mark declined" testid="quote-decline" className="btn btn-ghost" />}
        {s === "declined" && <ActionButton action={setQuoteStatusAction.bind(null, doc.id, "draft")} label="Reopen as draft" testid="quote-reopen" className="btn btn-ghost" />}
        {doc.bookingId ? (
          <Link href={`/bookings/${doc.bookingId}`} data-testid="doc-booking-link" className="btn btn-ghost">Booking: {doc.bookingTitle}</Link>
        ) : (
          <ActionButton action={createBookingFromDocumentAction.bind(null, doc.id)} label="Create booking from this quote" testid="doc-create-booking" className="btn btn-ghost" />
        )}
        <Link href={`/pdf?doc=${doc.id}`} data-testid="doc-pdf" className="btn btn-ghost">View PDF</Link>
        <PdfSaveButton src={`/api/documents/${doc.id}/pdf?download=1`} filename={`${doc.number}.pdf`} testid="doc-pdf-download" className="btn btn-ghost" />
        {!converted && s !== "declined" && <ActionButton action={convertQuoteAction.bind(null, doc.id)} label="Convert to invoice" testid="quote-convert" />}
        {!converted && <ActionButton action={deleteDocumentAction.bind(null, doc.id)} label="Delete" testid="doc-delete" className="btn btn-danger" confirmText="Delete this quote?" />}
      </div>
      <DocBody doc={doc} />
      {canVoid && <VoidPanel docId={doc.id} kind="quote" />}
    </div>
  );
}
