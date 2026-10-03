"use client";
import { useActionState, useState } from "react";
import { recordPaymentAction, type ActionState } from "./actions";

export function PaymentForm({
  docId, today, balance, stages,
}: { docId: number; today: string; balance: number; stages: { id: number; label: string; outstanding: number }[] }) {
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("");
  const [note, setNote] = useState("");
  const [stage, setStage] = useState("");
  const [date, setDate] = useState(today);
  const [state, action, pending] = useActionState(async (prev: ActionState, fd: FormData) => {
    const r = await recordPaymentAction(docId, prev, fd);
    if (r?.ok) { setAmount(""); setNote(""); setMethod(""); setStage(""); }
    return r;
  }, null as ActionState);
  return (
    <form action={action} className="card grid gap-3 md:grid-cols-2" data-testid="payment-form">
      <h2 className="font-semibold md:col-span-2">Record payment</h2>
      {state?.error && <p role="alert" data-testid="payment-error" className="text-bad text-sm md:col-span-2">{state.error}</p>}
      {state?.ok && <p role="status" data-testid="payment-ok" className="text-ok text-sm md:col-span-2">{state.ok}</p>}
      <div>
        <label htmlFor="payment-date" className="label">Date</label>
        <input id="payment-date" name="paidDate" type="date" required value={date} onChange={(e) => setDate(e.target.value)} className="input" data-testid="payment-date" />
      </div>
      <div>
        <label htmlFor="payment-amount" className="label">Amount (RM, max {balance.toFixed(2)})</label>
        <input id="payment-amount" name="amount" type="number" inputMode="decimal" step="0.01" min="0.01" max={balance} required value={amount} onChange={(e) => setAmount(e.target.value)} className="input" data-testid="payment-amount" />
      </div>
      <div>
        <label htmlFor="payment-method" className="label">Method</label>
        <input id="payment-method" name="method" value={method} onChange={(e) => setMethod(e.target.value)} list="pay-methods" className="input" placeholder="Bank transfer, cash…" data-testid="payment-method" />
        <datalist id="pay-methods"><option value="Bank transfer" /><option value="Cash" /><option value="DuitNow" /><option value="Card" /></datalist>
      </div>
      <div>
        <label htmlFor="payment-stage" className="label">Apply to stage</label>
        <select id="payment-stage" name="stageId" className="select" data-testid="payment-stage" value={stage} onChange={(e) => setStage(e.target.value)}>
          <option value="">Auto (earliest unpaid)</option>
          {stages.filter((s) => s.outstanding > 0).map((s) => <option key={s.id} value={s.id}>{s.label} (RM {s.outstanding.toFixed(2)} due)</option>)}
        </select>
      </div>
      <div className="md:col-span-2">
        <label htmlFor="payment-note" className="label">Note</label>
        <input id="payment-note" name="note" value={note} onChange={(e) => setNote(e.target.value)} className="input" data-testid="payment-note" />
      </div>
      <div className="md:col-span-2">
        <button type="submit" disabled={pending} className="btn w-full sm:w-auto" data-testid="payment-save">{pending ? "Saving…" : "Record payment"}</button>
      </div>
    </form>
  );
}
