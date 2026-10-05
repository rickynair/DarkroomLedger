"use client";
import { useActionState, useState } from "react";
import {
  addAdjustmentAction, createAddOnAction, deletePaymentAction, sendRevisionAction, voidDocumentAction, type ActionState,
} from "./actions";

const Msg = ({ s, id }: { s: ActionState; id: string }) => (
  <>
    {s?.error && <p role="alert" data-testid={`${id}-error`} className="text-bad text-sm">{s.error}</p>}
    {s?.ok && <p role="status" data-testid={`${id}-ok`} className="text-ok text-sm">{s.ok}</p>}
  </>
);

/** "Void invoice" with a required reason. Collapsed by default so it is hard to hit by accident. */
export function VoidPanel({ docId, kind }: { docId: number; kind: "invoice" | "quote" }) {
  const [state, action, pending] = useActionState(voidDocumentAction.bind(null, docId), null as ActionState);
  return (
    <details className="card" data-testid="void-panel">
      <summary className="cursor-pointer min-h-11 flex items-center text-sm font-semibold" data-testid="void-open">Void {kind}</summary>
      <form action={action} className="grid gap-2 pt-2">
        <p className="text-sm text-muted">Voiding cancels this {kind} but keeps the record. It can&apos;t be undone, edited or paid.</p>
        <label htmlFor="void-reason" className="label">Reason (required)</label>
        <textarea id="void-reason" name="reason" required rows={2} maxLength={500} className="input" data-testid="void-reason" />
        <Msg s={state} id="void" />
        <button type="submit" disabled={pending} className="btn btn-danger w-full sm:w-auto" data-testid="void-confirm">{pending ? "Voiding…" : `Void ${kind}`}</button>
      </form>
    </details>
  );
}

export type Chip = { label: string; description: string; rate: string };

export function AddOnForm({ parentId, chips }: { parentId: number; chips: Chip[] }) {
  const [state, action, pending] = useActionState(createAddOnAction.bind(null, parentId), null as ActionState);
  const [description, setDescription] = useState("");
  const [qty, setQty] = useState("1");
  const [rate, setRate] = useState("");
  return (
    <details className="card" data-testid="addon-panel">
      <summary className="cursor-pointer min-h-11 flex items-center text-sm font-semibold" data-testid="addon-open">Add extra charge</summary>
      <form action={action} className="grid gap-3 pt-2 sm:grid-cols-3">
        <p className="text-sm text-muted sm:col-span-3">Creates a new draft invoice for the same client, linked to this one. This invoice stays as it is.</p>
        <div className="flex gap-2 flex-wrap sm:col-span-3" aria-label="Quick fill">
          {chips.map((c) => (
            <button key={c.label} type="button" data-testid="addon-chip"
              className="min-h-11 px-3 rounded-full border border-line text-sm text-muted hover:bg-surface2"
              onClick={() => { setDescription(c.description); if (c.rate) setRate(c.rate); }}>{c.label}</button>
          ))}
        </div>
        <div className="sm:col-span-3">
          <label htmlFor="addon-desc" className="label">Description</label>
          <input id="addon-desc" name="description" required maxLength={500} className="input" value={description} onChange={(e) => setDescription(e.target.value)} data-testid="addon-description" />
        </div>
        <div>
          <label htmlFor="addon-qty" className="label">Qty</label>
          <input id="addon-qty" name="qty" type="number" inputMode="decimal" step="0.01" min="0.01" required className="input" value={qty} onChange={(e) => setQty(e.target.value)} data-testid="addon-qty" />
        </div>
        <div>
          <label htmlFor="addon-rate" className="label">Rate (RM)</label>
          <input id="addon-rate" name="rate" type="number" inputMode="decimal" step="0.01" min="0" required className="input" value={rate} onChange={(e) => setRate(e.target.value)} data-testid="addon-rate" />
        </div>
        <div className="flex items-end">
          <button type="submit" disabled={pending} className="btn w-full" data-testid="addon-create">{pending ? "Creating…" : "Create add-on invoice"}</button>
        </div>
        <div className="sm:col-span-3"><Msg s={state} id="addon" /></div>
      </form>
    </details>
  );
}

export function CreditForm({ docId, today, balance }: { docId: number; today: string; balance: number }) {
  const [state, action, pending] = useActionState(async (prev: ActionState, fd: FormData) => addAdjustmentAction(docId, prev, fd), null as ActionState);
  return (
    <details className="card" data-testid="credit-panel">
      <summary className="cursor-pointer min-h-11 flex items-center text-sm font-semibold" data-testid="credit-open">Issue credit / adjustment</summary>
      <form action={action} className="grid gap-3 pt-2 sm:grid-cols-3">
        <p className="text-sm text-muted sm:col-span-3">Reduces the balance (for example a discount given afterwards or a partial refund of the work). It is printed on the PDF as &quot;Credit / adjustment&quot;.</p>
        <div>
          <label htmlFor="credit-date" className="label">Date</label>
          <input id="credit-date" name="date" type="date" required defaultValue={today} className="input" data-testid="credit-date" />
        </div>
        <div>
          <label htmlFor="credit-amount" className="label">Amount (RM, max {balance.toFixed(2)})</label>
          <input id="credit-amount" name="amount" type="number" inputMode="decimal" step="0.01" min="0.01" max={balance} required className="input" data-testid="credit-amount" />
        </div>
        <div className="sm:col-span-3">
          <label htmlFor="credit-reason" className="label">Reason (required)</label>
          <input id="credit-reason" name="reason" required maxLength={500} className="input" data-testid="credit-reason" />
        </div>
        <div className="sm:col-span-3"><Msg s={state} id="credit" /></div>
        <div className="sm:col-span-3">
          <button type="submit" disabled={pending} className="btn w-full sm:w-auto" data-testid="credit-save">{pending ? "Saving…" : "Record credit"}</button>
        </div>
      </form>
    </details>
  );
}

/** Remove a payment: tap, then confirm with an optional reason. */
export function DeletePaymentButton({ docId, paymentId }: { docId: number; paymentId: number }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(deletePaymentAction.bind(null, docId, paymentId), null as ActionState);
  if (!open)
    return <button type="button" className="btn btn-ghost btn-danger" data-testid={`payment-remove-${paymentId}`} onClick={() => setOpen(true)}>Remove</button>;
  return (
    <form action={action} className="grid gap-2 w-full sm:w-64" data-testid={`payment-remove-form-${paymentId}`}>
      <label htmlFor={`rm-reason-${paymentId}`} className="label">Reason (optional)</label>
      <input id={`rm-reason-${paymentId}`} name="reason" maxLength={300} className="input" data-testid="payment-remove-reason" placeholder="e.g. entered twice" />
      <Msg s={state} id="payment-remove" />
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className="btn btn-danger flex-1" data-testid="payment-remove-confirm">{pending ? "Removing…" : "Remove payment"}</button>
        <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </form>
  );
}

/** Mark a revised invoice as sent; offers to carry the original's payments over. */
export function RevisionSend({ docId, originalNumber, paymentsTotal }: { docId: number; originalNumber: string; paymentsTotal: string | null }) {
  const [state, action, pending] = useActionState(sendRevisionAction.bind(null, docId), null as ActionState);
  return (
    <form action={action} className="card grid gap-2" data-testid="revision-send">
      <p className="text-sm">Sending this revision will void <span className="font-medium">{originalNumber}</span> (&quot;Replaced by&quot; this invoice).</p>
      {paymentsTotal && (
        <label className="flex items-start gap-2 text-sm min-h-11">
          <input type="checkbox" name="transfer" defaultChecked className="size-5 mt-0.5 accent-[var(--accent)]" data-testid="revision-transfer" />
          <span>Move payments ({paymentsTotal}) from {originalNumber} onto this invoice</span>
        </label>
      )}
      <Msg s={state} id="revision-send" />
      <button type="submit" disabled={pending} className="btn w-full sm:w-auto" data-testid="doc-mark-sent">{pending ? "Working…" : "Mark as sent"}</button>
    </form>
  );
}
