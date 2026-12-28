import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { getGig, gigProfit } from "@/lib/gigs";
import { listGigExpenses } from "@/lib/expenses";
import { todayKL } from "@/lib/dates";
import { listGigClientOptions } from "@/lib/clients";
import { GigForm } from "../../GigForm";
import { deleteGig } from "../../actions";
import { AddExpensesToInvoice, GigProfit } from "../../GigProfit";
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
      <Link href={`/freelance/${gig.id}`} className="text-sm text-amber underline min-h-11 inline-flex items-center w-fit" data-testid="gig-open-job">Open the job page</Link>
      {sp.invoiceError && <p role="alert" className="card border-bad text-bad text-sm" data-testid="gig-invoice-error">{sp.invoiceError}</p>}
      <section className="card grid gap-2" aria-label="Invoice">
        <h2 className="font-semibold">Invoice</h2>
        <GigInvoiceBlock gig={gig} />
        {gig.invoice && <p className="text-sm text-muted">Payments are recorded on the invoice, and this job follows it.</p>}
        <AddExpensesToInvoice gig={gig} unbilled={profit?.unbilled ?? 0} />
      </section>
      <CalendarCard kind="gig" id={gig.id} />
      <GigExpenses gigId={gig.id} shootDate={gig.shoot_date} today={todayKL()} expenses={expenses} />
      {profit && <GigProfit profit={profit} />}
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
