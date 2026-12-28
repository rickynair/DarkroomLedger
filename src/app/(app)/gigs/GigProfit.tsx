import type { GigWithInvoice, gigProfit } from "@/lib/gigs";
import { rm } from "@/lib/money";
import { addExpensesToInvoiceAction } from "./actions";

/** Bill the reimbursable expenses that are not on the job's invoice yet. */
export function AddExpensesToInvoice({ gig, unbilled }: { gig: GigWithInvoice; unbilled: number }) {
  if (!gig.invoice || unbilled <= 0) return null;
  return (
    <form action={addExpensesToInvoiceAction} className="grid gap-1">
      <input type="hidden" name="id" value={gig.id} />
      <button className="btn btn-ghost min-h-11 w-full sm:w-fit" data-testid="gig-add-expenses-to-invoice">Add expenses to invoice ({rm(unbilled)})</button>
      <p className="text-xs text-muted">{gig.invoice.storedStatus === "draft" ? "Adds the reimbursable expenses not yet billed as lines on the draft." : "The invoice has been sent, so this creates an add-on invoice for them."}</p>
    </form>
  );
}

export function GigProfit({ profit }: { profit: NonNullable<Awaited<ReturnType<typeof gigProfit>>> }) {
  return (
    <section className="card grid gap-2" aria-label="Job profit" data-testid="gig-profit">
      <h2 className="font-semibold">Profit on this job</h2>
      <dl className="grid grid-cols-3 gap-3 text-sm">
        <div className="min-w-0"><dt className="text-muted">Received</dt><dd className="font-bold break-words" data-testid="gig-profit-received">{rm(profit.received)}</dd></div>
        <div className="min-w-0"><dt className="text-muted">Expenses</dt><dd className="font-bold break-words" data-testid="gig-profit-expenses">{rm(profit.expenses)}</dd></div>
        <div className="min-w-0"><dt className="text-muted">Profit</dt><dd className="font-bold break-words" data-testid="gig-profit-profit">{rm(profit.profit)}</dd></div>
      </dl>
    </section>
  );
}
