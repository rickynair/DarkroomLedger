"use client";
import { useActionState, useTransition } from "react";
import { saveExpenseAction, deleteExpenseAction, type ExpenseState } from "./actions";
import { EXPENSE_CATEGORIES } from "@/lib/expense-categories";
import type { Expense } from "@/lib/expenses";

type BookingOpt = { id: number; label: string };
type GigOpt = { id: number; label: string };

/** Quick-add (no `expense`) or edit form. Same fields; the optional ones sit under "More details". */
export function ExpenseForm({ expense, today, bookings, gigs = [] }: { expense?: Expense; today: string; bookings: BookingOpt[]; gigs?: GigOpt[] }) {
  const [state, action, pending] = useActionState<ExpenseState, FormData>(saveExpenseAction, null);
  const k = expense ? `e${expense.id}` : "new";
  const moreOpen = !!(expense && (expense.bookingId || expense.gigId || expense.receiptNote));
  return (
    <form action={action} className="grid gap-3" key={expense ? "edit" : `add-${state?.stamp ?? 0}`} data-testid={expense ? `expense-edit-form-${expense.id}` : "expense-add-form"}>
      {expense && <input type="hidden" name="id" value={expense.id} />}
      {state?.error && <p role="alert" className="text-bad text-sm" data-testid="expense-error">{state.error}</p>}
      {state?.ok && expense && <p role="status" className="text-ok text-sm" data-testid="expense-saved">Saved.</p>}
      <div className="grid gap-3 grid-cols-2">
        <div>
          <label className="label" htmlFor={`${k}-amt`}>Amount (RM)</label>
          <input id={`${k}-amt`} name="amount" inputMode="decimal" className="input" placeholder="0.00" defaultValue={expense ? expense.amount.toFixed(2) : ""} data-testid="expense-amount" />
        </div>
        <div>
          <label className="label" htmlFor={`${k}-date`}>Date paid</label>
          <input id={`${k}-date`} name="spent_date" type="date" className="input" defaultValue={expense?.spentDate ?? today} data-testid="expense-date" />
        </div>
      </div>
      <div className="grid gap-3 grid-cols-2">
        <div>
          <label className="label" htmlFor={`${k}-cat`}>Category</label>
          <select id={`${k}-cat`} name="category" className="select" defaultValue={expense?.category ?? "Other"} data-testid="expense-category">
            {EXPENSE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor={`${k}-vendor`}>Paid to</label>
          <input id={`${k}-vendor`} name="vendor" className="input" maxLength={200} defaultValue={expense?.vendor ?? ""} data-testid="expense-vendor" />
        </div>
      </div>
      <div>
        <label className="label" htmlFor={`${k}-note`}>Note</label>
        <input id={`${k}-note`} name="note" className="input" maxLength={500} defaultValue={expense?.note ?? ""} data-testid="expense-note" />
      </div>
      <details open={moreOpen}>
        <summary className="cursor-pointer text-sm text-muted min-h-11 flex items-center">More details</summary>
        <div className="grid gap-3 pt-1">
          <div>
            <label className="label" htmlFor={`${k}-bk`}>For a booking (optional)</label>
            <select id={`${k}-bk`} name="booking_id" className="select" defaultValue={expense?.bookingId ?? ""} data-testid="expense-booking">
              <option value="">Not for one booking</option>
              {bookings.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor={`${k}-gig`}>For a freelance job (optional)</label>
            <select id={`${k}-gig`} name="gig_id" className="select" defaultValue={expense?.gigId ?? ""} data-testid="expense-gig">
              <option value="">Not for a freelance job</option>
              {gigs.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
            </select>
            <p className="text-xs text-muted mt-1">An expense belongs to a booking or a freelance job, not both.</p>
          </div>
          {expense?.gigId && (
            <label className="flex items-center gap-3 min-h-11">
              <input type="checkbox" name="reimbursable" defaultChecked={expense.reimbursable} className="size-5 accent-[var(--accent)]" />
              <span>Client will reimburse me</span>
            </label>
          )}
          <div>
            <label className="label" htmlFor={`${k}-rcpt`}>Receipt note</label>
            <input id={`${k}-rcpt`} name="receipt_note" className="input" maxLength={300} placeholder="e.g. paper receipt in the blue folder" defaultValue={expense?.receiptNote ?? ""} data-testid="expense-receipt" />
          </div>
        </div>
      </details>
      <div className="flex flex-wrap gap-2">
        <button className="btn" disabled={pending} data-testid="expense-save">{pending ? "Saving…" : expense ? "Save changes" : "Add expense"}</button>
        {expense && <DeleteButton id={expense.id} />}
      </div>
    </form>
  );
}

function DeleteButton({ id }: { id: number }) {
  const [pending, start] = useTransition();
  return (
    <button type="button" className="btn btn-danger" disabled={pending} data-testid="expense-delete"
      onClick={() => { if (confirm("Delete this expense?")) start(async () => { const r = await deleteExpenseAction(id); if (r?.error) alert(r.error); }); }}>
      {pending ? "Deleting…" : "Delete"}
    </button>
  );
}
