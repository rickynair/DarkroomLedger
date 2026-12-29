import { PdfSaveButton } from "@/components/PdfSaveButton";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { getDocument, quoteHasDeposit } from "@/lib/documents";
import { appOrigin } from "@/lib/google/config";
import { sharePath } from "@/lib/share";
import { SendDraft } from "../../invoices/SendDraft";
import { daysBetween, klDate, todayKL } from "@/lib/dates";
import { QUOTE_WAIT_DAYS, getMsgBiz } from "@/lib/reminders";
import { firstName, quoteFollowUpMessage, remindedAgo, sendQuoteMessage, waLink } from "@/lib/whatsapp";
import { WhatsAppButton } from "@/components/WhatsAppButton";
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
  // Follow-up nudge once a sent quote has waited a few days
  const sentDate = klDate(doc.sentAt ?? doc.createdAt);
  const waiting = s === "sent" && daysBetween(sentDate, todayKL()) >= QUOTE_WAIT_DAYS;
  const followHref = waiting
    ? waLink(doc.client?.phone, quoteFollowUpMessage({ clientName: doc.clientName, number: doc.number, biz: await getMsgBiz(), total: doc.totals.total, sentDate, link: `${await appOrigin()}${sharePath(doc.id)}` }))
    : null;
  const send = s === "draft" && doc.clientId && doc.items.length
    ? sendQuoteMessage({ clientName: doc.clientName, number: doc.number, biz: await getMsgBiz(), total: doc.totals.total, validUntil: doc.dueDate, link: `${await appOrigin()}${sharePath(doc.id)}` })
    : null;
  const accepted = s === "accepted";
  const convertLabel = !accepted ? "Convert to invoice" : (await quoteHasDeposit(doc.bookingId)) ? "Create deposit invoice" : "Create invoice";
  const convert = !converted && s !== "declined" && (
    <ActionButton action={convertQuoteAction.bind(null, doc.id)} label={convertLabel} testid="quote-convert" className={accepted ? "btn w-full sm:w-auto" : "btn btn-ghost"} />
  );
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
      {send && <SendDraft docId={doc.id} phone={doc.client?.phone ?? null} text={send} clientId={doc.clientId!} clientName={doc.clientName} />}
      {accepted && convert}
      <div className="flex flex-wrap gap-2 items-start">
        {!converted && <Link href={`/quotes/${doc.id}/edit`} data-testid="doc-edit" className="btn btn-ghost">Edit</Link>}
        {s === "draft" && <ActionButton action={markSentAction.bind(null, doc.id)} label="Mark as sent" testid="doc-mark-sent" className="btn btn-ghost" />}
        {s === "sent" && <ActionButton action={setQuoteStatusAction.bind(null, doc.id, "accepted")} label="Mark accepted" testid="quote-accept" className={followHref ? "btn btn-ghost" : "btn"} />}
        {s === "sent" && <ActionButton action={setQuoteStatusAction.bind(null, doc.id, "declined")} label="Mark declined" testid="quote-decline" className="btn btn-ghost" />}
        {s === "declined" && <ActionButton action={setQuoteStatusAction.bind(null, doc.id, "draft")} label="Reopen as draft" testid="quote-reopen" className="btn btn-ghost" />}
        {doc.bookingId ? (
          <Link href={`/bookings/${doc.bookingId}`} data-testid="doc-booking-link" className="btn btn-ghost">Booking: {doc.bookingTitle}</Link>
        ) : doc.client?.kind === "freelance" ? null : (
          <ActionButton action={createBookingFromDocumentAction.bind(null, doc.id)} label="Create booking from this quote" testid="doc-create-booking" className="btn btn-ghost" />
        )}
        <Link href={`/pdf?doc=${doc.id}`} data-testid="doc-pdf" className="btn btn-ghost">View PDF</Link>
        <PdfSaveButton src={`/api/documents/${doc.id}/pdf?download=1`} filename={`${doc.number}.pdf`} testid="doc-pdf-download" className="btn btn-ghost" />
        {!accepted && convert}
        {!converted && <ActionButton action={deleteDocumentAction.bind(null, doc.id)} label="Delete" testid="doc-delete" className="btn btn-danger" confirmText="Delete this quote?" />}
      </div>
      {waiting && (followHref ? (
        <div className="grid gap-1 justify-items-start">
          <WhatsAppButton href={followHref} label="Follow up on WhatsApp" documentId={doc.id} className="btn w-full sm:w-auto" testid="quote-follow-wa" />
          {remindedAgo(doc.lastRemindedAt, doc.reminderCount) && (
            <p className="text-xs text-muted" data-testid="doc-reminded">{remindedAgo(doc.lastRemindedAt, doc.reminderCount)}</p>
          )}
        </div>
      ) : doc.clientId ? (
        <p className="text-sm text-muted" data-testid="doc-remind-nophone">
          Add a mobile number for {firstName(doc.client?.name)} to follow up on WhatsApp.{" "}
          <Link href={`/clients/${doc.clientId}`} className="text-amber underline">Edit client</Link>
        </p>
      ) : null)}

      <DocBody doc={doc} />
      {canVoid && <VoidPanel docId={doc.id} kind="quote" />}
    </div>
  );
}
