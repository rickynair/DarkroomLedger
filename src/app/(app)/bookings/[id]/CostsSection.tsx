import { listCosts, listVendors } from "@/lib/costs";
import { todayKL } from "@/lib/dates";
import { rm, round2 } from "@/lib/money";
import { fmtDate } from "../../invoices/ui";
import { CostForm } from "./CostForm";
import { CostActions } from "./CostActions";
import Link from "next/link";

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** What this booking costs: freelancers, editors and vendors, paid or still to pay. */
export default async function CostsSection({ bookingId }: { bookingId: number }) {
  const [costs, vendors] = await Promise.all([listCosts(bookingId), listVendors({ activeOnly: true })]);
  const today = todayKL();
  const total = round2(costs.reduce((s, c) => s + c.amount, 0));
  const unpaid = round2(costs.filter((c) => !c.paid).reduce((s, c) => s + c.amount, 0));
  return (
    <section className="card grid gap-3 min-w-0" aria-label="Costs" data-testid="booking-costs">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-semibold">Costs</h2>
        <Link href="/bookings/vendors" className="text-sm text-muted underline min-h-11 inline-flex items-center" data-testid="costs-vendors-link">People I pay</Link>
      </div>
      {costs.length === 0 ? (
        <p className="text-sm text-muted" data-testid="costs-empty">No costs yet. Add what you pay freelancers, editors or vendors for this job.</p>
      ) : (
        <>
          <ul className="grid gap-2" data-testid="costs-list">
            {costs.map((c) => (
              <li key={c.id} className="border border-line rounded-lg p-3 grid gap-2 min-w-0" data-testid={`cost-row-${c.id}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="badge" data-testid="cost-kind-chip">{cap(c.kind)}</span>
                      <span className="font-semibold break-words" data-testid="cost-row-payee">{c.payee}</span>
                    </div>
                    {(c.role || c.description) && <div className="text-sm text-muted break-words mt-0.5">{[c.role, c.description].filter(Boolean).join(" · ")}</div>}
                  </div>
                  <span className="font-semibold shrink-0" data-testid="cost-row-amount">{rm(c.amount)}</span>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                  <span className={`badge ${c.paid ? "badge-paid" : "badge-overdue"}`} data-testid="cost-row-status">{c.paid ? `Paid${c.paidDate ? ` ${fmtDate(c.paidDate)}` : ""}` : "Unpaid"}</span>
                  {c.dueDate && <span>Due {fmtDate(c.dueDate)}</span>}
                </div>
                <div className="flex flex-wrap gap-2">
                  <CostActions id={c.id} paid={c.paid} />
                </div>
                <details>
                  <summary className="cursor-pointer text-sm text-muted min-h-11 flex items-center" data-testid="cost-edit">Edit</summary>
                  <CostForm bookingId={bookingId} cost={c} today={today} vendors={vendors.map((v) => v.name)} />
                </details>
              </li>
            ))}
          </ul>
          <dl className="grid grid-cols-2 gap-3 text-sm m-0">
            <div><dt className="text-muted text-xs">Total costs</dt><dd className="font-semibold m-0" data-testid="costs-total">{rm(total)}</dd></div>
            <div><dt className="text-muted text-xs">Still to pay</dt><dd className={`font-semibold m-0 ${unpaid > 0 ? "text-amber" : ""}`} data-testid="costs-unpaid">{rm(unpaid)}</dd></div>
          </dl>
        </>
      )}
      <details className="border-t border-line pt-1" open={costs.length === 0}>
        <summary className="cursor-pointer font-semibold min-h-11 flex items-center" data-testid="cost-add-toggle">Add a cost</summary>
        <CostForm bookingId={bookingId} today={today} vendors={vendors.map((v) => v.name)} />
      </details>
    </section>
  );
}
