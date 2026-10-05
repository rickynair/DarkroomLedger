import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { rm } from "@/lib/money";
import { todayKL } from "@/lib/dates";
import { addMonths, currentYm, isYm, monthLabel } from "@/lib/earnings";
import { listExpenses } from "@/lib/expenses";
import { listBookingOptions } from "@/lib/bookings";
import { fmtDate } from "../../invoices/ui";
import { ExpenseForm } from "./ExpenseForm";

export default async function ExpensesPage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  await requireSession();
  const sp = await searchParams;
  const nowYm = currentYm();
  const ym = isYm(sp.m) ? sp.m : nowYm;
  const [rows, bookings] = await Promise.all([listExpenses(ym), listBookingOptions()]);
  const today = todayKL();
  const total = rows.reduce((s, r) => s + r.amount, 0);
  const byCat = [...rows.reduce((m, r) => m.set(r.category, (m.get(r.category) ?? 0) + r.amount), new Map<string, number>())].sort((a, b) => b[1] - a[1]);
  // A new expense defaults to today, or to the 1st of a past month being browsed so it lands in that month.
  const addDate = ym === nowYm ? today : `${ym}-01`;
  return (
    <div className="grid gap-4 max-w-2xl min-w-0">
      <div className="flex items-center justify-between gap-3">
        <h1 className="page-title">Expenses</h1>
        <Link href="/earnings?mode=profit" className="btn btn-ghost" data-testid="expenses-back">Earnings</Link>
      </div>
      <p className="text-sm text-muted">Business costs that are not tied to one booking: gear, travel, software, rent. Costs paid to freelancers and editors for a booking go on that booking.</p>

      <section className="card grid gap-3" aria-labelledby="exp-add">
        <h2 id="exp-add" className="font-semibold">Add an expense</h2>
        <ExpenseForm today={addDate} bookings={bookings} />
      </section>

      <div className="flex items-center justify-between gap-2">
        <Link href={`/earnings/expenses?m=${addMonths(ym, -1)}`} aria-label="Previous month" className="btn btn-ghost min-w-11 !px-3" data-testid="expenses-prev">‹</Link>
        <h2 className="font-semibold" data-testid="expenses-period">{monthLabel(ym, true)}</h2>
        {ym < nowYm ? <Link href={`/earnings/expenses?m=${addMonths(ym, 1)}`} aria-label="Next month" className="btn btn-ghost min-w-11 !px-3" data-testid="expenses-next">›</Link> : <span className="min-w-11" />}
      </div>

      <section className="card grid gap-1" aria-label="Month total">
        <div className="label !mb-0">Spent in {monthLabel(ym, true)}</div>
        <div className="text-2xl font-bold" data-testid="expenses-total">{rm(total)}</div>
        {byCat.length > 0 && <p className="text-xs text-muted" data-testid="expenses-by-category">{byCat.map(([c, n]) => `${c} ${rm(n)}`).join(" · ")}</p>}
      </section>

      {rows.length === 0 ? <p className="text-sm text-muted" data-testid="expenses-empty">No expenses recorded for this month.</p> : (
        <ul className="grid gap-2 list-none p-0 m-0" data-testid="expenses-list">
          {rows.map((e) => (
            <li key={e.id} className="card !p-0" data-testid={`expense-row-${e.id}`}>
              <details>
                <summary className="cursor-pointer min-h-11 px-3 py-2 flex items-center justify-between gap-3 text-sm">
                  <span className="min-w-0">
                    <span className="font-medium">{e.vendor || e.category}</span>
                    <span className="block text-xs text-muted truncate">{fmtDate(e.spentDate)} · {e.category}{e.note ? ` · ${e.note}` : ""}{e.bookingTitle ? ` · ${e.bookingTitle}` : ""}</span>
                  </span>
                  <span className="font-semibold shrink-0" data-testid="expense-row-amount">{rm(e.amount)}</span>
                </summary>
                <div className="px-3 pb-3"><ExpenseForm expense={e} today={today} bookings={bookings} /></div>
              </details>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
