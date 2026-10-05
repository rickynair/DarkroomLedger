"use client";
import { useActionState, useState } from "react";
import { saveCostAction, type CostState } from "../costs-actions";
import { COST_KINDS } from "@/lib/cost-kinds";
import type { Cost } from "@/lib/costs";

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Quick-add (no `cost`) or edit form. The datalist suggests the people already in "People I pay". */
export function CostForm({ bookingId, cost, today, vendors }: { bookingId: number; cost?: Cost; today: string; vendors: string[] }) {
  const [state, action, pending] = useActionState<CostState, FormData>(saveCostAction.bind(null, bookingId), null);
  const v = state?.values;
  const k = cost ? `c${cost.id}` : "new";
  return (
    <form action={action} className="grid gap-3" key={cost ? "edit" : `add-${state?.stamp ?? 0}`} data-testid={cost ? `cost-edit-form-${cost.id}` : "cost-add-form"}>
      {cost && <input type="hidden" name="cost_id" value={cost.id} />}
      {state?.error && <p role="alert" className="text-badtext text-sm" data-testid="cost-error">{state.error}</p>}
      {state?.ok && cost && <p role="status" className="text-ok text-sm" data-testid="cost-saved">Saved.</p>}
      <div className="grid gap-3 grid-cols-2">
        <div className="col-span-2 sm:col-span-1">
          <label className="label" htmlFor={`${k}-payee`}>Paid to</label>
          <input id={`${k}-payee`} name="payee" className="input" list={`${k}-vendors`} maxLength={200} autoComplete="off" defaultValue={v?.payee ?? cost?.payee ?? ""} data-testid="cost-payee" />
          <datalist id={`${k}-vendors`}>{vendors.map((v) => <option key={v} value={v} />)}</datalist>
        </div>
        <div className="col-span-2 sm:col-span-1">
          <label className="label" htmlFor={`${k}-kind`}>Type</label>
          <select id={`${k}-kind`} name="kind" className="select" defaultValue={v?.kind ?? cost?.kind ?? "freelancer"} data-testid="cost-kind">
            {COST_KINDS.map((c) => <option key={c} value={c}>{cap(c)}</option>)}
          </select>
        </div>
      </div>
      <div className="grid gap-3 grid-cols-2">
        <div>
          <label className="label" htmlFor={`${k}-role`}>Role</label>
          <input id={`${k}-role`} name="role" className="input" maxLength={200} placeholder="e.g. 2nd shooter" defaultValue={v?.role ?? cost?.role ?? ""} data-testid="cost-role" />
        </div>
        <div>
          <label className="label" htmlFor={`${k}-amt`}>Amount (RM)</label>
          <input id={`${k}-amt`} name="amount" inputMode="decimal" className="input" placeholder="0.00" defaultValue={v?.amount ?? (cost ? cost.amount.toFixed(2) : "")} data-testid="cost-amount" />
        </div>
      </div>
      <div>
        <label className="label" htmlFor={`${k}-desc`}>Description</label>
        <input id={`${k}-desc`} name="description" className="input" maxLength={500} defaultValue={v?.description ?? cost?.description ?? ""} data-testid="cost-description" />
      </div>
      <div>
        <label className="label" htmlFor={`${k}-due`}>Due date</label>
        <input id={`${k}-due`} name="due_date" type="date" className="input" defaultValue={v?.due_date ?? cost?.dueDate ?? ""} data-testid="cost-due" />
      </div>
      <PaidFields k={k} cost={cost} today={today} values={v} key={cost ? "edit" : `paid-${state?.stamp ?? 0}`} />
      <div>
        <button className="btn" disabled={pending} data-testid="cost-save">{pending ? "Saving…" : cost ? "Save changes" : "Add cost"}</button>
      </div>
    </form>
  );
}

/** Own component so its checkbox state resets with the add form after a successful save. */
function PaidFields({ k, cost, today, values }: { k: string; cost?: Cost; today: string; values?: Record<string, string> }) {
  const [paid, setPaid] = useState(values ? values.paid === "on" : (cost?.paid ?? false));
  return (
    <>
      <label className="flex items-center gap-3 min-h-11 text-sm">
        <input type="checkbox" name="paid" className="size-5 accent-[var(--accent-solid)]" checked={paid} onChange={(e) => setPaid(e.target.checked)} data-testid="cost-paid" />
        Already paid
      </label>
      {paid && (
        <div>
          <label className="label" htmlFor={`${k}-pd`}>Date paid</label>
          <input id={`${k}-pd`} name="paid_date" type="date" className="input" defaultValue={values?.paid_date || cost?.paidDate || today} data-testid="cost-paid-date" />
        </div>
      )}
    </>
  );
}
