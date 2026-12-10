import Link from "next/link";
import type { GigWithInvoice } from "@/lib/gigs";
import { createGigInvoiceAction } from "./actions";

/** Invoice status for one freelance job: link to its invoice, or a button to create it. `compact` = the row in the Bookings list. */
export function GigInvoiceBlock({ gig, compact = false }: { gig: GigWithInvoice; compact?: boolean }) {
  const inv = gig.invoice;
  const btn = compact ? "btn btn-ghost min-h-11 grow" : "btn min-h-11 w-full sm:w-fit";
  if (inv) {
    return (
      <div className="flex flex-wrap items-center gap-2" data-testid="gig-invoice">
        <Link href={`/invoices/${inv.id}`} className={btn} data-testid="gig-view-invoice">View invoice {inv.number}</Link>
        <span className="badge badge-sent" data-testid="gig-invoice-status">{inv.status}</span>
      </div>
    );
  }
  if (!gig.client_id) {
    return compact ? (
      <Link href={`/gigs/${gig.id}/edit`} className="text-sm text-amber underline min-h-11 inline-flex items-center" data-testid="gig-invoice-needs-client">Add a client to invoice this job</Link>
    ) : (
      <p className="text-sm text-muted" data-testid="gig-invoice-needs-client">
        To invoice this job, choose a freelance client below (or create one) and save. Then you can create the invoice here.
      </p>
    );
  }
  return (
    <form action={createGigInvoiceAction} className={compact ? "grow flex" : undefined}>
      <input type="hidden" name="id" value={gig.id} />
      <button className={btn} data-testid="gig-create-invoice">Create invoice</button>
    </form>
  );
}
