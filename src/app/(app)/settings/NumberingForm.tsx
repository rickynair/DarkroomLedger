"use client";
import { useActionState } from "react";
import { setNumbering } from "./actions";

export function NumberingForm({ nextInvoice, nextQuote }: { nextInvoice: number; nextQuote: number }) {
  const [state, action, pending] = useActionState(setNumbering, null);
  return (
    <form action={action} className="grid gap-3" key={state?.ok ? `ok-${nextInvoice}-${nextQuote}` : "form"}>
      <p className="text-sm text-muted">Already numbering invoices elsewhere (e.g. Canva)? Enter the number the <em>next</em> one should get and Darkroom Ledger continues from there, as INV-0122 for 122.</p>
      {state?.ok && <p role="status" data-testid="numbering-saved" className="text-ok text-sm">Saved. New numbers continue from here.</p>}
      {state?.error && <p role="alert" data-testid="numbering-error" className="text-bad text-sm">{state.error}</p>}
      <div className="grid gap-3 grid-cols-2">
        <div><label className="label" htmlFor="num-inv">Next invoice number</label><input id="num-inv" name="next_invoice" inputMode="numeric" pattern="[0-9]*" defaultValue={nextInvoice} className="input" data-testid="next-invoice" /></div>
        <div><label className="label" htmlFor="num-quo">Next quote number</label><input id="num-quo" name="next_quote" inputMode="numeric" pattern="[0-9]*" defaultValue={nextQuote} className="input" data-testid="next-quote" /></div>
      </div>
      <div><button className="btn btn-ghost" disabled={pending} data-testid="numbering-save">{pending ? "Saving…" : "Save numbering"}</button></div>
    </form>
  );
}
