import { PdfSaveButton } from "@/components/PdfSaveButton";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { getDocument, getRelatedInvoices, listAddOnChips, stageSumProblem, todayStr } from "@/lib/documents";
import { appOrigin } from "@/lib/google/config";
import { sharePath } from "@/lib/share";
import { SendDraft } from "../SendDraft";
import { rm } from "@/lib/money";
import { getMsgBiz, invoiceNudge, stageNudgeText } from "@/lib/reminders";
import { firstName, remindedAgo, sendInvoiceMessage, thankYouMessage, waLink } from "@/lib/whatsapp";
import { WhatsAppButton } from "@/components/WhatsAppButton";
import { BusinessHeader } from "../BusinessHeader";
import { createBookingFromDocumentAction } from "../../bookings/actions";
import { ActionButton } from "../ActionButton";
import { PaymentForm } from "../PaymentForm";
import { DepositReceived } from "../DepositReceived";
import { queryOne } from "@/lib/db";
import { DocBody, StatusBadge, fmtDate } from "../ui";
import { createRevisionAction, deleteDocumentAction, issueStageAction, markSentAction, restorePaymentAction } from "../actions";
import { AddOnForm, CreditForm, DeletePaymentButton, RevisionSend, VoidPanel } from "../LifecycleForms";

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  await requireSession();
  const { id } = await params;
  const doc = await getDocument(Number(id));
  if (!doc || doc.docType !== "invoice") notFound();
  const draft = doc.storedStatus === "draft";
  const isVoid = doc.storedStatus === "void";
  const live = !draft && !isVoid;
  const first = doc.stages[0];
  const showDeposit = !draft && !!first && first.paid === 0 && first.outstanding > 0 && doc.status !== "Void";
  const [related, chips, original, last, biz] = await Promise.all([
    getRelatedInvoices(doc.id),
    live ? listAddOnChips(doc.categoryId) : [],
    draft && doc.revisesId ? getDocument(doc.revisesId) : null,
    showDeposit ? queryOne<{ method: string }>("select method from payments where method <> '' order by id desc limit 1") : null,
    getMsgBiz(),
  ]);
  const lastMethod = last?.method ?? "";
  const stageLabel = (sid: number | null) => doc.stages.find((s) => s.id === sid)?.label;

  // WhatsApp reminders (wa.me deep links; no API)
  const phone = doc.client?.phone ?? null;
  const canRemind = !draft && doc.storedStatus !== "void" && doc.balance > 0;
  const nudge = canRemind ? invoiceNudge(doc, biz) : null;
  const nudgeHref = nudge ? waLink(phone, nudge.text) : null;
  // A draft that would be refused when marked sent keeps the plain button, which says why. Revisions have their own send step.
  const send = draft && !doc.revisesId && doc.clientId && doc.items.length
    && !stageSumProblem(doc.totals.total, doc.stages.map((s) => ({ amount_type: s.amountType, amount_value: s.amountValue })))
    ? sendInvoiceMessage({ clientName: doc.clientName, number: doc.number, biz, total: doc.totals.total, dueDate: doc.shownDue, stages: doc.stages, link: `${await appOrigin()}${sharePath(doc.id)}` })
    : null;
  const lastPayment = doc.payments[doc.payments.length - 1];
  const thanksHref = lastPayment
    ? waLink(phone, thankYouMessage({ clientName: doc.clientName, number: doc.number, biz, amountPaid: lastPayment.amount, balance: doc.balance }))
    : null;
  return (
    <div className="grid gap-4 max-w-3xl">
      <BusinessHeader />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="page-title" data-testid="doc-number">{doc.number}</h1>
          <p className="text-sm text-muted">{doc.clientName || "No client"}{doc.client?.company ? ` · ${doc.client.company}` : ""}</p>
          {doc.categoryName && <p className="text-sm text-muted">{doc.categoryName}</p>}
          {doc.gigId && <p className="text-sm text-muted" data-testid="doc-gig">For freelance job: <Link className="text-amber underline" href={`/gigs/${doc.gigId}/edit`}>{doc.gigName}</Link></p>}
          {doc.revisesId && <p className="text-sm text-muted" data-testid="doc-revision-of">Revision of <Link className="text-amber underline" href={`/invoices/${doc.revisesId}`}>{doc.revisesNumber}</Link></p>}
          {doc.revisedBy.map((r) => <p key={r.id} className="text-sm text-muted" data-testid="doc-revised-by">Revised as <Link className="text-amber underline" href={`/invoices/${r.id}`}>{r.number}</Link></p>)}
          {doc.parentId && <p className="text-sm text-muted" data-testid="doc-addon-of">Add-on to <Link className="text-amber underline" href={`/invoices/${doc.parentId}`}>{doc.parentNumber}</Link></p>}
          {doc.convertedFromId && <p className="text-sm text-muted">From quote <Link className="text-amber underline" href={`/quotes/${doc.convertedFromId}`}>{doc.convertedFromNumber}</Link></p>}
        </div>
        <StatusBadge status={doc.status} />
      </div>

      {isVoid && (
        <div role="status" className="card border-bad text-sm" data-testid="void-banner">
          <p className="font-semibold">This invoice is void{doc.voidedAt ? ` (${fmtDate(doc.voidedAt.toISOString().slice(0, 10))})` : ""}.</p>
          <p className="text-muted">Reason: <span data-testid="void-reason-text">{doc.voidReason}</span></p>
          <p className="text-muted">It is kept for your records and is not counted in totals.</p>
        </div>
      )}

      <section className="card grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        <Stat k="Issued" v={fmtDate(doc.issueDate)} />
        <Stat k="Due" v={fmtDate(doc.shownDue)} testid="doc-due" />
        <Stat k="Paid" v={rm(doc.paid)} testid="doc-paid" />
        <Stat k="Balance" v={isVoid ? rm(0) : rm(doc.balance)} testid="doc-balance" />
        {doc.credited > 0 && <Stat k="Credited" v={rm(doc.credited)} testid="doc-credited" />}
      </section>

      {send && <SendDraft docId={doc.id} phone={phone} text={send} clientId={doc.clientId!} clientName={doc.clientName} />}

      <div className="flex flex-wrap gap-2 items-start">
        {showDeposit && <DepositReceived docId={doc.id} stageId={first.id} label={first.label} amount={first.outstanding} today={todayStr()} lastMethod={lastMethod} />}
        {!isVoid && <Link href={`/invoices/${doc.id}/edit`} data-testid="doc-edit" className="btn btn-ghost">Edit</Link>}
        {draft && !doc.revisesId && <ActionButton action={markSentAction.bind(null, doc.id)} label="Mark as sent" testid="doc-mark-sent" className={send ? "btn btn-ghost" : "btn"} />}
        {live && <ActionButton action={createRevisionAction.bind(null, doc.id)} label="Create revised invoice" testid="doc-revise" className="btn btn-ghost" />}
        {doc.bookingId ? (
          <Link href={`/bookings/${doc.bookingId}`} data-testid="doc-booking-link" className="btn btn-ghost">Booking: {doc.bookingTitle}</Link>
        ) : doc.gigId || doc.client?.kind === "freelance" ? null : (
          <ActionButton action={createBookingFromDocumentAction.bind(null, doc.id)} label="Create booking from this invoice" testid="doc-create-booking" className="btn btn-ghost" />
        )}
        <Link href={`/pdf?doc=${doc.id}`} data-testid="doc-pdf" className="btn btn-ghost">View PDF</Link>
        <PdfSaveButton src={`/api/documents/${doc.id}/pdf?download=1`} filename={`${doc.number}.pdf`} testid="doc-pdf-download" className="btn btn-ghost" />
        {draft && <ActionButton action={deleteDocumentAction.bind(null, doc.id)} label="Delete" testid="doc-delete" className="btn btn-danger" confirmText="Delete this draft invoice?" />}
      </div>

      {canRemind && (nudgeHref ? (
        <div className="grid gap-1 justify-items-start">
          <WhatsAppButton href={nudgeHref} label="Remind on WhatsApp" documentId={doc.id} stageId={nudge!.stageId} className="btn w-full sm:w-auto" testid="doc-remind-wa" />
          {remindedAgo(doc.lastRemindedAt, doc.reminderCount) && (
            <p className="text-xs text-muted" data-testid="doc-reminded">{remindedAgo(doc.lastRemindedAt, doc.reminderCount)}</p>
          )}
        </div>
      ) : doc.clientId ? (
        <p className="text-sm text-muted" data-testid="doc-remind-nophone">
          Add a mobile number for {firstName(doc.client?.name)} to remind them on WhatsApp.{" "}
          <Link href={`/clients/${doc.clientId}`} className="text-amber underline">Edit client</Link>
        </p>
      ) : null)}

      {draft && doc.revisesId && original && (
        <RevisionSend docId={doc.id} originalNumber={original.number} paymentsTotal={original.paid > 0 ? rm(original.paid) : null} />
      )}

      {live && <AddOnForm parentId={doc.id} chips={chips} />}

      {related && (
        <section className="card grid gap-3" data-testid="related-invoices">
          <h2 className="font-semibold">Related invoices</h2>
          <ul className="grid gap-2 text-sm">
            {related.members.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-3" data-testid={`related-row-${m.number}`}>
                <span className="min-w-0">
                  {m.id === doc.id ? <span className="font-medium">{m.number} (this invoice)</span> : <Link href={`/invoices/${m.id}`} className="text-amber underline font-medium">{m.number}</Link>}
                  <span className="block text-muted">{m.id === related.rootId ? "Main invoice" : "Add-on"} · {m.status}</span>
                </span>
                <span className="shrink-0 text-right">{rm(m.total)}{m.balance > 0 && m.storedStatus !== "draft" && m.storedStatus !== "void" && <span className="block text-muted">{rm(m.balance)} due</span>}</span>
              </li>
            ))}
          </ul>
          <dl className="border-t border-line pt-3 grid gap-1 text-sm">
            <div className="flex justify-between"><dt className="text-muted">Combined total</dt><dd data-testid="related-total">{rm(related.combined.total)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Combined paid</dt><dd data-testid="related-paid">{rm(related.combined.paid)}</dd></div>
            <div className="flex justify-between font-semibold"><dt>Combined balance</dt><dd data-testid="related-balance">{rm(related.combined.balance)}</dd></div>
          </dl>
          <p className="text-xs text-muted">Drafts and void invoices are not counted.</p>
        </section>
      )}

      <DocBody doc={doc} />

      {doc.adjustments.length > 0 && (
        <section className="card grid gap-2 text-sm" data-testid="adjustments">
          <h2 className="font-semibold">Credit / adjustment</h2>
          <ul className="grid gap-1">
            {doc.adjustments.map((a) => (
              <li key={a.id} className="flex justify-between gap-3"><span>{fmtDate(a.date)} · {a.reason}</span><span className="shrink-0">− {rm(a.amount)}</span></li>
            ))}
          </ul>
        </section>
      )}

      {doc.stages.length > 0 && (
        <section className="card grid gap-3" data-testid="stage-table">
          <h2 className="font-semibold">Payment schedule</h2>
          <ul className="grid gap-3">
            {doc.stages.map((s, n) => (
              <li key={s.id} className="border border-line rounded-lg p-3 grid gap-2 text-sm" data-testid={`stage-row-${n}`}>
                <div className="flex justify-between gap-3">
                  <span className="font-medium min-w-0">{s.label}{s.amountType === "percent" ? ` (${s.amountValue}%)` : ""}</span>
                  <span className="font-semibold shrink-0">{rm(s.amount)}</span>
                </div>
                <div className="flex flex-wrap justify-between gap-x-3 text-muted">
                  <span>Due {fmtDate(s.dueDate)}</span>
                  <span>
                    Paid {rm(s.paid)} · <span className={s.outstanding > 0 ? "text-amber" : "text-ok"} data-testid={`stage-outstanding-${n}`}>{s.outstanding > 0 ? `${rm(s.outstanding)} outstanding` : "Settled"}</span>
                  </span>
                </div>
                {live && (
                  <div className="flex flex-wrap gap-2 items-center">
                    {s.issued && <span className="badge badge-sent">Issued</span>}
                    {s.issued ? (
                      <Link href={`/invoices/${doc.id}/stage/${s.id}`} className="btn btn-ghost" data-testid={`stage-view-${n}`}>View stage invoice</Link>
                    ) : (
                      <ActionButton action={issueStageAction.bind(null, doc.id, s.id)} label="Issue stage invoice" className="btn btn-ghost" testid={`stage-issue-${n}`} />
                    )}
                    {!draft && s.outstanding > 0 && waLink(phone) && (
                      <WhatsAppButton href={waLink(phone, stageNudgeText(doc, s.id, biz)!)!} label="Remind" documentId={doc.id} stageId={s.id}
                        testid={`stage-remind-${n}`} />
                    )}
                  </div>
                )}
                {remindedAgo(s.lastRemindedAt, s.reminderCount) && (
                  <p className="text-xs text-muted" data-testid={`stage-reminded-${n}`}>{remindedAgo(s.lastRemindedAt, s.reminderCount)}</p>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card grid gap-3" data-testid="payments">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-semibold">Payments</h2>
          {thanksHref && <WhatsAppButton href={thanksHref} label="Thank on WhatsApp" track={false} testid="doc-thanks-wa" />}
        </div>
        {doc.payments.length === 0 ? <p className="text-sm text-muted">No payments recorded yet.</p> : (
          <ul className="grid gap-2">
            {doc.payments.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 text-sm" data-testid={`payment-row-${p.id}`}>
                <span>
                  <span className="font-medium">{rm(p.amount)}</span> · {fmtDate(p.paidDate)}
                  <span className="block text-muted">{[p.method, stageLabel(p.stageId), p.note].filter(Boolean).join(" · ")}</span>
                </span>
                <span className="flex flex-wrap gap-2 items-center justify-end shrink-0">
                <Link href={`/pdf?doc=${doc.id}&payment=${p.id}`} data-testid={`payment-receipt-${p.id}`} className="btn btn-ghost">Receipt</Link>
                {!isVoid && <DeletePaymentButton docId={doc.id} paymentId={p.id} />}
                </span>
              </li>
            ))}
          </ul>
        )}
        {doc.deletedPayments.length > 0 && (
          <details data-testid="deleted-payments">
            <summary className="cursor-pointer min-h-11 flex items-center text-sm text-muted">Deleted payments ({doc.deletedPayments.length})</summary>
            <ul className="grid gap-2 pt-1">
              {doc.deletedPayments.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 text-sm" data-testid={`deleted-payment-${p.id}`}>
                  <span className="text-muted">
                    <span className="line-through">{rm(p.amount)}</span> · {fmtDate(p.paidDate)}
                    <span className="block">{[p.method, p.deletedReason && `Reason: ${p.deletedReason}`].filter(Boolean).join(" · ")}</span>
                  </span>
                  {!isVoid && <ActionButton action={restorePaymentAction.bind(null, doc.id, p.id)} label="Restore" className="btn btn-ghost" testid={`payment-restore-${p.id}`} />}
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      {isVoid ? (
        <p className="text-sm text-muted" data-testid="void-no-payments">This invoice is void, so payments can&apos;t be recorded.</p>
      ) : draft ? (
        <p className="text-sm text-muted">Mark the invoice as sent to start recording payments.</p>
      ) : doc.balance > 0 ? (
        <PaymentForm docId={doc.id} today={todayStr()} balance={doc.balance} stages={doc.stages} />
      ) : (
        <p className="text-sm text-ok" data-testid="fully-paid">Fully paid. Thank you!</p>
      )}

      {live && doc.balance > 0 && <CreditForm docId={doc.id} today={todayStr()} balance={doc.balance} />}
      {live && <VoidPanel docId={doc.id} kind="invoice" />}
    </div>
  );
}
const Stat = ({ k, v, testid }: { k: string; v: string; testid?: string }) => (
  <div><div className="text-muted text-xs">{k}</div><div className="font-semibold" data-testid={testid}>{v}</div></div>
);
