"use client";
import { useActionState } from "react";
import { saveDepositDefaults } from "./depositActions";

export function DepositDefaultsForm({ percent, termsDays }: { percent: number; termsDays: number }) {
  const [state, action, pending] = useActionState(saveDepositDefaults, null);
  return (
    <form action={action} className="grid gap-3">
      <p className="text-sm text-muted">New invoices start with a booking deposit (due on the issue date) and a balance (due on the event date). You can still edit or remove them on each invoice. Set 0% to switch this off.</p>
      {state?.ok && <p role="status" data-testid="deposit-defaults-saved" className="text-ok text-sm">Saved.</p>}
      {state?.error && <p role="alert" data-testid="deposit-defaults-error" className="text-bad text-sm">{state.error}</p>}
      <div className="grid gap-3 grid-cols-2">
        <div><label className="label" htmlFor="dep-pct">Deposit (%)</label><input id="dep-pct" name="deposit_percent" type="number" inputMode="numeric" min="0" max="100" step="1" defaultValue={percent} className="input" data-testid="default-deposit-percent" /></div>
        <div><label className="label" htmlFor="dep-days">Balance due (days)</label><input id="dep-days" name="terms_days" type="number" inputMode="numeric" min="0" max="365" step="1" defaultValue={termsDays} className="input" data-testid="default-terms-days" /></div>
      </div>
      <p className="text-xs text-muted">Balance is due on the event date. With no event date, it is due this many days after the issue date.</p>
      <div><button className="btn btn-ghost" disabled={pending} data-testid="deposit-defaults-save">{pending ? "Saving…" : "Save defaults"}</button></div>
    </form>
  );
}
