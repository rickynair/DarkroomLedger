"use client";
import { useActionState, useState } from "react";
import { recordPaymentAction, type ActionState } from "./actions";
import { rm } from "@/lib/money";

/** One-tap "Deposit received": confirm sheet over the normal recordPayment path (stage 1, full outstanding amount). */
export function DepositReceived({
  docId, stageId, label, amount, today, lastMethod,
}: { docId: number; stageId: number; label: string; amount: number; today: string; lastMethod: string }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(async (prev: ActionState, fd: FormData) => {
    const r = await recordPaymentAction(docId, prev, fd);
    if (r?.ok) setOpen(false);
    return r;
  }, null as ActionState);
  return (
    <>
      <button type="button" className="btn" data-testid="deposit-received" onClick={() => setOpen(true)}>Deposit received</button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4" role="dialog" aria-modal="true" aria-labelledby="dep-title" data-testid="deposit-sheet">
          <form action={action} className="card w-full sm:max-w-md grid gap-3 !rounded-b-none sm:!rounded-b-xl">
            <h2 id="dep-title" className="font-semibold">{label} received</h2>
            <p className="text-sm text-muted">Records {rm(amount)} against this invoice and creates a receipt.</p>
            {state?.error && <p role="alert" data-testid="deposit-error" className="text-bad text-sm">{state.error}</p>}
            <input type="hidden" name="stageId" value={stageId} />
            <input type="hidden" name="amount" value={amount} />
            <input type="hidden" name="note" value="" />
            <div>
              <label htmlFor="dep-date" className="label">Date</label>
              <input id="dep-date" name="paidDate" type="date" required defaultValue={today} className="input" data-testid="deposit-date" />
            </div>
            <div>
              <label htmlFor="dep-method" className="label">Method</label>
              <input id="dep-method" name="method" defaultValue={lastMethod} list="dep-methods" className="input" placeholder="Bank transfer, cash…" data-testid="deposit-method" />
              <datalist id="dep-methods"><option value="Bank transfer" /><option value="Cash" /><option value="DuitNow" /><option value="Card" /></datalist>
            </div>
            <div className="flex gap-2 justify-end">
              <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>Cancel</button>
              <button type="submit" disabled={pending} className="btn" data-testid="deposit-confirm">{pending ? "Saving…" : `Record ${rm(amount)}`}</button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
