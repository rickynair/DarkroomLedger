"use client";
import { useActionState, useState, useTransition } from "react";
import { saveExpenseAction, deleteExpenseAction, type ExpenseState } from "../earnings/expenses/actions";
import type { Expense } from "@/lib/expenses";
import { rm } from "@/lib/money";

const CHIPS: { label: string; category: string }[] = [
  { label: "Toll", category: "Travel" }, { label: "Petrol", category: "Travel" }, { label: "Parking", category: "Travel" },
  { label: "Meals", category: "Other" }, { label: "Accommodation", category: "Travel" }, { label: "Other", category: "Other" },
];

const fmt = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

function ExpenseRowForm({ gigId, expense, date, onDone }: { gigId: number; expense?: Expense; date: string; onDone?: () => void }) {
  const [state, action, pending] = useActionState<ExpenseState, FormData>(async (p, fd) => {
    const r = await saveExpenseAction(p, fd);
    if (r?.ok) onDone?.();
    return r;
  }, null);
  const [vendor, setVendor] = useState(expense?.vendor ?? "");
  const [category, setCategory] = useState<string>(expense?.category ?? "Travel");
  const k = expense ? `x${expense.id}` : "xnew";
  return (
    <form action={action} className="grid gap-3" key={expense ? "edit" : `add-${state?.stamp ?? 0}`} data-testid={expense ? `gig-expense-edit-${expense.id}` : "gig-expense-form"}>
      {expense && <input type="hidden" name="id" value={expense.id} />}
      <input type="hidden" name="gig_id" value={gigId} />
      <input type="hidden" name="category" value={category} />
      {!expense && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Quick add">
          {CHIPS.map((c) => (
            <button key={c.label} type="button" data-testid={`gig-expense-chip-${c.label.toLowerCase()}`}
              className={`min-h-11 px-3 rounded-full border text-sm ${vendor === c.label ? "border-amber text-amber bg-surface2" : "border-line text-muted"}`}
              onClick={() => { setVendor(c.label); setCategory(c.category); }}>{c.label}</button>
          ))}
        </div>
      )}
      {state?.error && <p role="alert" className="text-bad text-sm" data-testid="gig-expense-error">{state.error}</p>}
      <div className="grid gap-3 grid-cols-2">
        <div>
          <label className="label" htmlFor={`${k}-amt`}>Amount (RM)</label>
          <input id={`${k}-amt`} name="amount" inputMode="decimal" className="input" placeholder="0.00" defaultValue={expense ? expense.amount.toFixed(2) : ""} data-testid="gig-expense-amount" />
        </div>
        <div>
          <label className="label" htmlFor={`${k}-date`}>Date</label>
          <input id={`${k}-date`} name="spent_date" type="date" className="input" defaultValue={expense?.spentDate ?? date} data-testid="gig-expense-date" />
        </div>
      </div>
      <div>
        <label className="label" htmlFor={`${k}-vendor`}>What for</label>
        <input id={`${k}-vendor`} name="vendor" className="input" maxLength={200} value={vendor} onChange={(e) => setVendor(e.target.value)} placeholder="Toll, petrol..." data-testid="gig-expense-vendor" />
      </div>
      <div>
        <label className="label" htmlFor={`${k}-note`}>Note</label>
        <input id={`${k}-note`} name="note" className="input" maxLength={500} defaultValue={expense?.note ?? ""} data-testid="gig-expense-note" />
      </div>
      <div>
        <label className="label" htmlFor={`${k}-rcpt`}>Receipt note</label>
        <input id={`${k}-rcpt`} name="receipt_note" className="input" maxLength={300} defaultValue={expense?.receiptNote ?? ""} placeholder="e.g. receipt in the car" data-testid="gig-expense-receipt" />
      </div>
      <label className="flex items-center gap-3 min-h-11">
        <input type="checkbox" name="reimbursable" defaultChecked={expense?.reimbursable ?? false} className="size-5 accent-[var(--accent)]" data-testid="gig-expense-reimbursable" />
        <span>Client will reimburse me</span>
      </label>
      <div className="flex flex-wrap gap-2">
        <button className="btn min-h-11" disabled={pending} data-testid="gig-expense-save">{pending ? "Saving..." : expense ? "Save changes" : "Add expense"}</button>
        {expense && <DeleteBtn id={expense.id} />}
      </div>
    </form>
  );
}

function DeleteBtn({ id }: { id: number }) {
  const [pending, start] = useTransition();
  return (
    <button type="button" className="btn btn-danger min-h-11" disabled={pending} data-testid="gig-expense-delete"
      onClick={() => { if (confirm("Delete this expense?")) start(async () => { const r = await deleteExpenseAction(id); if (r?.error) alert(r.error); }); }}>
      {pending ? "Deleting..." : "Delete"}
    </button>
  );
}

/** Tolls, petrol and other costs of one freelance job. Totals, the reimbursable subtotal, and a quick-add form. */
export function GigExpenses({ gigId, shootDate, today, expenses }: { gigId: number; shootDate: string | null; today: string; expenses: Expense[] }) {
  const total = expenses.reduce((s, e) => s + e.amount, 0);
  const reimb = expenses.filter((e) => e.reimbursable).reduce((s, e) => s + e.amount, 0);
  return (
    <section className="card grid gap-3" aria-label="Expenses" data-testid="gig-expenses">
      <h2 className="font-semibold">Expenses</h2>
      <p className="text-sm text-muted">Tolls, petrol, parking and other costs of this job.</p>
      <ExpenseRowForm gigId={gigId} date={shootDate ?? today} />
      {expenses.length > 0 && (
        <>
          <ul className="grid gap-2 list-none p-0 m-0" data-testid="gig-expense-list">
            {expenses.map((e) => (
              <li key={e.id} className="rounded-lg border border-line" data-testid={`gig-expense-row-${e.id}`}>
                <details>
                  <summary className="cursor-pointer min-h-11 px-3 py-2 flex items-center justify-between gap-3 text-sm">
                    <span className="min-w-0">
                      <span className="font-medium">{e.vendor || e.category}</span>
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                        <span>{fmt(e.spentDate)}{e.note ? ` · ${e.note}` : ""}</span>
                        {e.reimbursable && <span className="badge badge-sent">Reimbursable</span>}
                        {e.billedNumber && <span className="badge badge-paid" data-testid="gig-expense-billed">Billed on {e.billedNumber}</span>}
                      </span>
                    </span>
                    <span className="font-semibold shrink-0">{rm(e.amount)}</span>
                  </summary>
                  <div className="px-3 pb-3"><ExpenseRowForm gigId={gigId} expense={e} date={today} /></div>
                </details>
              </li>
            ))}
          </ul>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div><dt className="text-muted">Total expenses</dt><dd className="font-bold" data-testid="gig-expenses-total">{rm(total)}</dd></div>
            <div><dt className="text-muted">Client reimburses</dt><dd className="font-bold" data-testid="gig-expenses-reimbursable">{rm(reimb)}</dd></div>
          </dl>
        </>
      )}
    </section>
  );
}
