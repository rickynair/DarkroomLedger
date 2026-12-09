import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { ALBUM_LABELS } from "@/lib/album";
import { bookingFinancials, deliveryFlags, getBooking } from "@/lib/bookings";
import { listDocuments } from "@/lib/documents";
import { rm } from "@/lib/money";
import { ActionButton } from "../../invoices/ActionButton";
import { StatusBadge, fmtDate } from "../../invoices/ui";
import { deleteBookingAction } from "../actions";
import { Checklist } from "./Checklist";
import { DeliveryCard } from "./DeliveryCard";
import { todayKL } from "@/lib/dates";
import CostsSection from "./CostsSection";
import BookingProfit from "./BookingProfit";
import { linksFor } from "@/lib/google/sync";
import { CalendarCard, calNotice } from "../../calendar/CalendarCard";

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export default async function BookingPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ cal?: string }> }) {
  await requireSession();
  const { id } = await params;
  const { cal } = await searchParams;
  const b = await getBooking(Number(id));
  if (!b) notFound();
  const docs = await listDocuments({ bookingIds: [b.id] });
  const calLinks = (await linksFor("booking", b.id)).length > 0;
  const fin = bookingFinancials(docs);
  const sentInvoice = docs.some((d) => d.docType === "invoice" && d.storedStatus !== "draft" && d.storedStatus !== "void");
  const flags = deliveryFlags(b, todayKL());
  const q = new URLSearchParams({ booking: String(b.id) });
  return (
    <div className="grid gap-4 max-w-3xl">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="page-title break-words" data-testid="booking-title">{b.title}</h1>
          <p className="text-sm text-muted" data-testid="booking-client">{b.clientName || "No client"}{b.client?.company ? ` · ${b.client.company}` : ""}</p>
          {b.categoryName && <p className="text-sm text-muted" data-testid="booking-category">{b.categoryName}</p>}
        </div>
        <span className="badge" data-testid="booking-status">{cap(b.status)}</span>
      </div>

      {b.depositPercent && (
        <p className="text-sm text-muted" data-testid="booking-plan-summary">
          Payment plan: {b.depositPercent}% deposit{b.depositDue ? ` due ${fmtDate(b.depositDue)}` : ""}, balance{b.balanceDue ? ` due ${fmtDate(b.balanceDue)}` : " due before the shoot"}.
        </p>
      )}
      <div className="flex flex-wrap gap-2 items-start">
        <Link href={`/bookings/${b.id}/edit`} data-testid="booking-edit" className="btn btn-ghost">Edit</Link>
        <Link href={`/invoices/new?${q}`} data-testid="booking-new-invoice" className="btn">New invoice for this booking</Link>
        <Link href={`/quotes/new?${q}`} data-testid="booking-new-quote" className="btn btn-ghost">New quote</Link>
        <ActionButton action={deleteBookingAction.bind(null, b.id)} label="Delete" testid="booking-delete" className="btn btn-danger" confirmText={`Delete this booking? Linked quotes and invoices are kept.${calLinks ? " Its Google Calendar entries stay (use Remove from Google Calendar first if you want them gone)." : ""}`} />
      </div>

      {cal && cal !== "failed" && calNotice(cal) && <p role="status" className="text-ok text-sm" data-testid="calendar-notice">{calNotice(cal)}</p>}
      <section className="card grid grid-cols-2 gap-3 text-sm sm:grid-cols-4" data-testid="booking-summary">
        <Stat k="Delivery due" v={b.dueDate ? `${fmtDate(b.dueDate)}${b.dueTime ? ` ${b.dueTime}` : ""}` : "—"} />
        <Stat k="Album" v={b.hasAlbum ? `${b.amendmentRounds ? `Yes · ${b.amendmentRounds}` : "Yes"}${b.albumStatus !== "none" ? ` · ${ALBUM_LABELS[b.albumStatus]}` : ""}` : "No"} />
        <Stat k="Invoiced" v={rm(fin.invoiced)} testid="booking-invoiced" />
        <Stat k="Paid" v={rm(fin.paid)} testid="booking-paid" />
        <Stat k="Balance" v={rm(fin.balance)} testid="booking-balance" />
      </section>
      {b.status === "enquiry" ? (
        <section className="card grid gap-3" data-testid="followup-card">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-semibold">Enquiry follow-up</h2>
            {flags.followUpDue && <span className="badge badge-overdue" data-testid="followup-chip">Follow up</span>}
          </div>
          <p className="text-sm text-muted" data-testid="followup-date">{b.followUpDate ? `Follow up on ${fmtDate(b.followUpDate)}.` : "No follow-up date yet. Set one from Edit."}</p>
          <div><Link href={`/quotes/new?${q}`} className="btn" data-testid="enquiry-create-quote">Create quote from this enquiry</Link></div>
        </section>
      ) : b.status !== "cancelled" && (
        <>
          {flags.deliveryOverdue && <p className="text-sm"><span className="badge badge-overdue" data-testid="delivery-overdue">Delivery overdue</span></p>}
          <DeliveryCard bookingId={b.id} status={b.status} hasAlbum={b.hasAlbum} deliveredDate={b.deliveredDate ?? ""} galleryUrl={b.galleryUrl} albumStatus={b.albumStatus} albumNotes={b.albumNotes} />
        </>
      )}
      {b.notes && <section className="card text-sm"><h2 className="font-semibold mb-1">Notes</h2><p className="whitespace-pre-wrap text-muted">{b.notes}</p></section>}

      <section className="card grid gap-3" data-testid="booking-events">
        <h2 className="font-semibold">Events</h2>
        {b.events.length === 0 ? <p className="text-sm text-muted">No events added.</p> : (
          <ul className="grid gap-3">
            {b.events.map((e, n) => (
              <li key={e.id} className="text-sm" data-testid={`booking-event-row-${n}`}>
                <span className="font-medium">{e.label || "Event"}</span> · {fmtDate(e.eventDate)}
                {e.startTime && ` · ${e.startTime}${e.endTime ? `–${e.endTime}` : ""}`}
                {e.venue && <span className="block text-muted">{e.venue}</span>}
                {e.crew && <span className="block text-muted">Crew: {e.crew}</span>}
                {e.notes && <span className="block text-muted">{e.notes}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <CalendarCard kind="booking" id={b.id} fail={cal === "failed"} />

      <section className="card grid gap-3" data-testid="booking-documents">
        <h2 className="font-semibold">Quotes &amp; invoices</h2>
        {docs.length === 0 ? <p className="text-sm text-muted">Nothing linked yet.</p> : (
          <ul className="grid gap-2">
            {docs.map((d) => (
              <li key={d.id}>
                <Link href={`/${d.docType === "invoice" ? "invoices" : "quotes"}/${d.id}`} data-testid={`booking-doc-${d.id}`}
                  className="flex items-center justify-between gap-3 min-h-11 text-sm border border-line rounded-lg px-3 py-2 hover:bg-surface2">
                  <span><span className="font-medium">{d.number}</span> <span className="text-muted">· {rm(d.total)}{d.docType === "invoice" && d.balance > 0 ? ` · ${rm(d.balance)} due` : ""}</span></span>
                  <StatusBadge status={d.status} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Checklist bookingId={b.id} hasAlbum={b.hasAlbum} checklist={b.checklist} suggestInvoiceSent={sentInvoice} />

      <BookingProfit bookingId={b.id} invoiced={fin.invoiced} received={fin.paid} />

      <div data-testid="booking-costs-slot">
        <CostsSection bookingId={b.id} />
      </div>
    </div>
  );
}
const Stat = ({ k, v, testid }: { k: string; v: string; testid?: string }) => (
  <div><div className="text-muted text-xs">{k}</div><div className="font-semibold" data-testid={testid}>{v}</div></div>
);
