import Link from "next/link";
import { notFound } from "next/navigation";
import { FlashToast } from "@/components/ui/Toast";
import { ALBUM_LABELS } from "@/lib/album";
import { bookingFinancials, deliveryFlags } from "@/lib/bookings";
import { progress } from "@/lib/checklist";
import { todayKL } from "@/lib/dates";
import { query } from "@/lib/db";
import { getDepositDefaults } from "@/lib/deposit";
import { listDocuments } from "@/lib/documents";
import { appOrigin } from "@/lib/google/config";
import { linksFor } from "@/lib/google/sync";
import { rm, round2 } from "@/lib/money";
import { nextDate, ownNextStep } from "@/lib/own";
import { getMsgBiz } from "@/lib/reminders";
import { sharePath } from "@/lib/share";
import BookingProfit from "../../bookings/[id]/BookingProfit";
import { Checklist } from "../../bookings/[id]/Checklist";
import CostsSection from "../../bookings/[id]/CostsSection";
import { CalendarCard, calNotice } from "../../calendar/CalendarCard";
import { StatusBadge, fmtDate } from "../../invoices/ui";
import { NextStepButton } from "../../jobs/NextStepButton";
import { AlbumStepper, CopyLink, FollowUpDate } from "./controls";
import { getJob } from "./data";
import { DeliveredToggle } from "./DeliveredToggle";
import { DeliveryForm, MoneyForm, NotesForm, WhenForm } from "./forms";
import { JobMenu } from "./JobMenu";
import { EditableSection, Sections } from "./Sections";

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const Stat = ({ k, v, testid }: { k: string; v: string; testid?: string }) => (
  <div className="min-w-0"><dt className="text-muted text-xs">{k}</dt><dd className="font-semibold tabular-nums m-0" data-testid={testid}>{v}</dd></div>
);

/** The job page. `preview` = shown beside the list at /own, where the list title is the page's h1. */
export async function JobDetail({ id, preview = false, cal, saved }: { id: number; preview?: boolean; cal?: string; saved?: string }) {
  const b = await getJob(String(id));
  if (!b) notFound();
  const [docs, links, defaults, biz, origin] = await Promise.all([
    listDocuments({ bookingIds: [b.id] }), linksFor("booking", b.id), getDepositDefaults(), getMsgBiz(), appOrigin(),
  ]);
  const payments = docs.length
    ? await query<{ id: number; document_id: number; amount: string; paid_date: string }>(
      "select id, document_id, amount, paid_date::text from payments where document_id = any($1::int[]) and deleted_at is null order by paid_date, id",
      [docs.filter((d) => d.docType === "invoice").map((d) => d.id)])
    : [];
  const today = todayKL();
  const fin = bookingFinancials(docs);
  const flags = deliveryFlags(b, today);
  const step = ownNextStep(
    { id: b.id, status: b.status, invoiced: fin.invoiced, paid: fin.paid, balance: fin.balance, nextEventDate: nextDate(b.events.map((e) => e.eventDate), today) },
    docs.filter((d) => d.docType === "invoice"), { biz, today, link: (d) => `${origin}${sharePath(d)}` });
  const delivered = b.status === "delivered" || b.status === "closed";
  const enquiry = b.status === "enquiry";
  const sentInvoice = docs.some((d) => d.docType === "invoice" && d.storedStatus !== "draft" && d.storedStatus !== "void");
  const q = `booking=${b.id}`;

  const total = fin.invoiced > 0 ? fin.invoiced : (b.expectedAmount ?? 0);
  const deposit = b.depositPercent ? round2((total * b.depositPercent) / 100) : 0;
  const depositPaid = deposit > 0 && fin.paid >= deposit;
  const invoiceDue = docs.filter((d) => d.docType === "invoice" && d.storedStatus !== "void" && d.balance > 0 && d.dueDate).map((d) => d.dueDate!).sort()[0];

  const H = preview ? "h2" : "h1";
  const SH = preview ? "h3" : "h2";
  const lineBadge = (late: boolean) => late && <span className="badge badge-overdue ml-2">Overdue</span>;

  const when = (
    <EditableSection id="when" title="When & where" heading={SH}
      form={<WhenForm bookingId={b.id} days={b.events.map((e) => ({ id: e.id, label: e.label, eventDate: e.eventDate ?? "", startTime: e.startTime ?? "", endTime: e.endTime ?? "", venue: e.venue, crew: e.crew }))} />}
      view={
        <div data-testid="booking-events">
          {b.events.length === 0 ? <p className="text-sm text-muted">No shoot date yet.</p> : (
            <ul className="grid gap-3 list-none p-0 m-0">
              {b.events.map((e, n) => (
                <li key={e.id} data-testid={`booking-event-row-${n}`}>
                  <span className="font-semibold">{e.eventDate ? fmtDate(e.eventDate) : "Date to be set"}</span>
                  {e.startTime && ` · ${e.startTime}${e.endTime ? `–${e.endTime}` : ""}`}
                  {e.label && <span className="text-muted"> · {e.label}</span>}
                  {e.venue && <span className="block text-sm break-words">{e.venue}</span>}
                  {e.crew && <span className="block text-sm text-muted">Crew: {e.crew}</span>}
                  {e.notes && <span className="block text-sm text-muted">{e.notes}</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      } />
  );

  const money = (
    <EditableSection id="money" title="Money" heading={SH}
      form={<MoneyForm bookingId={b.id} expected={b.expectedAmount} percent={b.depositPercent} depositDue={b.depositDue ?? ""} balanceDue={b.balanceDue ?? ""} defaultPercent={defaults.percent || 30} />}
      view={
        <div className="grid gap-3">
          <p className="text-xl font-bold tabular-nums">{b.expectedAmount ? rm(b.expectedAmount) : <span className="text-sm font-normal text-muted">No agreed amount yet.</span>}</p>
          {b.depositPercent && (
            <div className="grid gap-1 text-sm" data-testid="booking-plan-summary">
              <p>
                {b.depositPercent}% deposit{deposit > 0 ? ` ${rm(deposit)}` : ""}{" "}
                {depositPaid ? <span className="text-ok font-semibold">paid ✓</span> : <>{b.depositDue ? `due ${fmtDate(b.depositDue)}` : "not paid yet"}{lineBadge(!!b.depositDue && b.depositDue < today)}</>}
              </p>
              <p>
                {total > 0 && fin.paid >= total ? <span className="text-ok font-semibold">Paid in full ✓</span> : <>
                  Balance{total > 0 ? ` ${rm(round2(total - Math.max(fin.paid, deposit)))}` : ""} {b.balanceDue ? `due ${fmtDate(b.balanceDue)}` : "due before the shoot"}{lineBadge(!!b.balanceDue && b.balanceDue < today)}
                </>}
              </p>
            </div>
          )}
          {!b.depositPercent && fin.balance > 0 && invoiceDue && <p className="text-sm">{rm(fin.balance)} due {fmtDate(invoiceDue)}{lineBadge(invoiceDue < today)}</p>}
          <dl className="flex flex-wrap gap-x-5 gap-y-2 text-sm m-0">
            <Stat k="Invoiced" v={rm(fin.invoiced)} testid="booking-invoiced" />
            <Stat k="Paid" v={rm(fin.paid)} testid="booking-paid" />
            <Stat k="Balance" v={rm(fin.balance)} testid="booking-balance" />
          </dl>
          <div className="grid gap-2">
            {/* "Mark delivered" is the toggle in Delivery, so it isn't repeated here. */}
            {step && step.kind !== "create" && step.kind !== "quote" && step.kind !== "delivered" && <NextStepButton step={step} jobKey={`job-b${b.id}`} />}
            <div className="flex flex-wrap gap-2">
              <Link href={`/invoices/new?${q}`} data-testid="booking-new-invoice" className={`btn grow ${step?.kind === "create" ? "" : "btn-ghost"}`}>{step?.kind === "create" ? "Create invoice" : "New invoice"}</Link>
              <Link href={`/quotes/new?${q}`} data-testid="booking-new-quote" className="btn btn-ghost grow">New quote</Link>
            </div>
          </div>
          <div className="grid gap-2" data-testid="booking-documents">
            <p className="label !mb-0">Quotes and invoices</p>
            {docs.length === 0 ? <p className="text-sm text-muted">Nothing linked yet.</p> : (
              <ul className="list-none p-0 m-0 divide-y divide-line">
                {docs.map((d) => (
                  <li key={d.id} className="py-1">
                    <Link href={`/${d.docType === "invoice" ? "invoices" : "quotes"}/${d.id}`} data-testid={`booking-doc-${d.id}`}
                      className="flex items-center justify-between gap-3 min-h-11 text-sm rounded-lg hover:bg-surface2">
                      <span className="min-w-0"><span className="font-semibold">{d.number}</span> <span className="text-muted">· {rm(d.total)}{d.docType === "invoice" && d.balance > 0 ? ` · ${rm(d.balance)} due` : ""}</span></span>
                      <StatusBadge status={d.status} />
                    </Link>
                    {payments.filter((p) => p.document_id === d.id).map((p) => (
                      <a key={p.id} href={`/api/documents/${d.id}/receipt?payment=${p.id}`} target="_blank" rel="noopener" data-testid={`booking-receipt-${p.id}`}
                        className="min-h-11 flex items-center text-sm text-amber underline">Receipt · {rm(Number(p.amount))} on {fmtDate(p.paid_date)}</a>
                    ))}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      } />
  );

  const delivery = enquiry ? (
    <section className="card grid gap-3 content-start" data-testid="followup-card">
      <div className="flex items-center justify-between gap-3">
        <SH className="text-base font-semibold">Enquiry follow-up</SH>
        {flags.followUpDue && <span className="badge badge-overdue" data-testid="followup-chip">Follow up</span>}
      </div>
      <p className="text-sm text-muted" data-testid="followup-date">{b.followUpDate ? `Follow up on ${fmtDate(b.followUpDate)}.` : "No follow-up date yet."}</p>
      <FollowUpDate key={b.followUpDate ?? ""} bookingId={b.id} value={b.followUpDate ?? ""} />
      <Link href={`/quotes/new?${q}`} className="btn" data-testid="enquiry-create-quote">Create quote</Link>
    </section>
  ) : b.status !== "cancelled" && (
    <div data-testid="delivery-card">
      <EditableSection id="delivery" title="Delivery" heading={SH}
        form={<DeliveryForm bookingId={b.id} dueDate={b.dueDate ?? ""} dueTime={b.dueTime} deliveredDate={b.deliveredDate ?? ""} galleryUrl={b.galleryUrl} hasAlbum={b.hasAlbum} amendmentRounds={b.amendmentRounds} albumNotes={b.albumNotes} />}
        view={
          <div className="grid gap-3">
            {flags.deliveryOverdue && <p><span className="badge badge-overdue" data-testid="delivery-overdue">Delivery overdue</span></p>}
            <DeliveredToggle id={b.id} delivered={delivered} />
            <p className="text-sm text-muted">
              {delivered && b.deliveredDate ? <span data-testid="delivered-on">Delivered {fmtDate(b.deliveredDate)}</span>
                : b.dueDate ? `Due ${fmtDate(b.dueDate)}${b.dueTime ? ` ${b.dueTime}` : ""}` : "No due date."}
            </p>
            {b.galleryUrl ? (
              <div className="flex flex-wrap gap-2">
                <a href={b.galleryUrl} target="_blank" rel="noopener noreferrer" className="btn btn-ghost" data-testid="gallery-open">Open gallery</a>
                <CopyLink url={b.galleryUrl} />
              </div>
            ) : <p className="text-sm text-muted">No gallery link yet.</p>}
            <p className="text-sm">
              Album: {b.hasAlbum ? `Yes${b.amendmentRounds ? ` · ${b.amendmentRounds}` : ""}${b.albumStatus !== "none" ? ` · ${ALBUM_LABELS[b.albumStatus]}` : ""}` : "No"}
            </p>
            {b.hasAlbum && <AlbumStepper key={b.albumStatus} bookingId={b.id} status={b.albumStatus} />}
            {b.hasAlbum && b.albumNotes && <p className="text-sm text-muted whitespace-pre-wrap">{b.albumNotes}</p>}
          </div>
        } />
    </div>
  );

  const notes = (
    <EditableSection id="notes" title="Notes" heading={SH} form={<NotesForm bookingId={b.id} notes={b.notes} />}
      view={<p className="text-sm whitespace-pre-wrap break-words text-muted">{b.notes || "No notes."}</p>} />
  );

  return (
    <div className="grid grid-cols-1 gap-3 min-w-0">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <H className="page-title break-words" data-testid="booking-title">{b.title}</H>
          <p className="text-sm text-muted break-words" data-testid="booking-client">{b.clientName || "No client"}{b.client?.company ? ` · ${b.client.company}` : ""}</p>
          <p className="flex flex-wrap items-center gap-2 text-sm text-muted mt-1">
            <span className="badge" data-testid="booking-status">{cap(b.status)}</span>
            {b.categoryName && <span data-testid="booking-category">{b.categoryName}</span>}
          </p>
        </div>
        <JobMenu bookingId={b.id} title={b.title} cancelled={b.status === "cancelled"} inCalendar={links.length > 0} />
      </div>
      {cal === "created" && <FlashToast key={`${b.id}-cal`} message="Saved and added to your calendar" drop={["cal"]} />}
      {saved && <FlashToast key={`${b.id}-saved`} message="Saved" drop={["saved"]} />}
      {cal && cal !== "created" && cal !== "failed" && calNotice(cal) && <p role="status" className="text-ok text-sm" data-testid="calendar-notice">{calNotice(cal)}</p>}

      <Sections key={b.id}>
        {/* Same order on screen and for the keyboard: when, money, delivery, notes. Wide: when + delivery | money + notes. */}
        <div className="grid grid-cols-1 gap-3 items-start xl:grid-cols-2 xl:grid-rows-[auto_auto_1fr]" data-testid="booking-summary">
          <div className="min-w-0 xl:col-start-1 xl:row-start-1">{when}</div>
          <div className="min-w-0 xl:col-start-2 xl:row-start-1 xl:row-span-2">{money}</div>
          {delivery && <div className="min-w-0 xl:col-start-1 xl:row-start-2 xl:row-span-2">{delivery}</div>}
          <div className="min-w-0 xl:col-start-2 xl:row-start-3">{notes}</div>
        </div>
      </Sections>

      <details className="min-w-0" data-testid="checklist-more">
        <summary className="cursor-pointer font-semibold min-h-11 flex items-center gap-2">Checklist <span className="text-sm font-normal text-muted">{progress(b.checklist, b.hasAlbum).label}</span></summary>
        <Checklist bookingId={b.id} hasAlbum={b.hasAlbum} checklist={b.checklist} suggestInvoiceSent={sentInvoice} />
      </details>
      <details className="min-w-0" data-testid="costs-more">
        <summary className="cursor-pointer font-semibold min-h-11 flex items-center">Costs and profit</summary>
        <div className="grid gap-3">
          <BookingProfit bookingId={b.id} invoiced={fin.invoiced} received={fin.paid} />
          <div data-testid="booking-costs-slot"><CostsSection bookingId={b.id} /></div>
        </div>
      </details>
      <CalendarCard kind="booking" id={b.id} fail={cal === "failed"} />
    </div>
  );
}
