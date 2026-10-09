import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { getGig, gigProfit } from "@/lib/gigs";
import { listGigExpenses } from "@/lib/expenses";
import { todayKL } from "@/lib/dates";
import { rm } from "@/lib/money";
import { listGigClientOptions } from "@/lib/clients";
import { GigForm } from "../../GigForm";
import { addExpensesToInvoiceAction, deleteGig } from "../../actions";
import { GigExpenses } from "../../GigExpenses";
import { GigInvoiceBlock } from "../../GigInvoiceBlock";
import { CalendarCard } from "../../../calendar/CalendarCard";
import { linksFor } from "@/lib/google/sync";
import { activeConnection } from "@/lib/google/client";

export default async function EditGig({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ client?: string | string[]; invoiceError?: string }> }) {
  await requireSession();
  const { id } = await params;
  const sp = await searchParams;
  const raw = Array.isArray(sp.client) ? sp.client[0] : sp.client;
  const gig = await getGig(Number(id));
  if (!gig) notFound();
  const [clients, expenses, profit, calLinks, calConn] = await Promise.all([listGigClientOptions(), listGigExpenses(gig.id), gigProfit(gig.id), linksFor("gig", gig.id), activeConnection()]);
  return (
    <div className="grid gap-4 max-w-2xl">
      <h1 className="page-title">Edit freelance job</h1>
      {sp.invoiceError && <p role="alert" className="card border-bad text-bad text-sm" data-testid="gig-invoice-error">{sp.invoiceError}</p>}
      <section className="card grid gap-2" aria-label="Invoice">
        <h2 className="font-semibold">Invoice</h2>
        <GigInvoiceBlock gig={gig} />
        {gig.invoice && <p className="text-sm text-muted">Payments are recorded on the invoice, and this job follows it.</p>}
        {gig.invoice && profit && profit.unbilled > 0 && (
          <form action={addExpensesToInvoiceAction} className="grid gap-1">
            <input type="hidden" name="id" value={gig.id} />
            <button className="btn btn-ghost min-h-11 w-full sm:w-fit" data-testid="gig-add-expenses-to-invoice">Add expenses to invoice ({rm(profit.unbilled)})</button>
            <p className="text-xs text-muted">{gig.invoice.storedStatus === "draft" ? "Adds the reimbursable expenses not yet billed as lines on the draft." : "The invoice has been sent, so this creates an add-on invoice for them."}</p>
          </form>
        )}
      </section>
      <CalendarCard kind="gig" id={gig.id} />
      <GigExpenses gigId={gig.id} shootDate={gig.shoot_date} today={todayKL()} expenses={expenses} />
      {profit && (
        <section className="card grid gap-2" aria-label="Job profit" data-testid="gig-profit">
          <h2 className="font-semibold">Profit on this job</h2>
          <dl className="grid grid-cols-3 gap-3 text-sm">
            <div className="min-w-0"><dt className="text-muted">Received</dt><dd className="font-bold break-words" data-testid="gig-profit-received">{rm(profit.received)}</dd></div>
            <div className="min-w-0"><dt className="text-muted">Expenses</dt><dd className="font-bold break-words" data-testid="gig-profit-expenses">{rm(profit.expenses)}</dd></div>
            <div className="min-w-0"><dt className="text-muted">Profit</dt><dd className="font-bold break-words" data-testid="gig-profit-profit">{rm(profit.profit)}</dd></div>
          </dl>
        </section>
      )}
      <GigForm gig={gig} clients={clients} initialClientId={raw ? Number(raw) : null} />
      <form action={deleteGig} className="card grid gap-2">
        <input type="hidden" name="id" value={gig.id} />
        <p className="text-sm text-muted">Deleting removes this job permanently.</p>
        {calConn && calLinks.length > 0 && (
          <label className="flex items-center gap-3 min-h-11 text-sm">
            <input type="checkbox" name="delete_calendar" className="size-5 accent-[var(--accent)]" data-testid="gig-delete-calendar" />
            <span>Also delete its Google Calendar entry</span>
          </label>
        )}
        <button className="btn btn-danger" data-testid="gig-delete">Delete job</button>
      </form>
    </div>
  );
}
