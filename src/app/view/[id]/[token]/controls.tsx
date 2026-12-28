"use client";
import { useState, useTransition } from "react";
import { acceptQuoteAction } from "./actions";

export function CopyButton({ value, label, testid }: { value: string; label: string; testid: string }) {
  const [state, setState] = useState<"" | "Copied" | "Press and hold to copy">("");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setState("Copied");
    } catch {
      setState("Press and hold to copy");
    }
    setTimeout(() => setState(""), 2000);
  };
  return (
    <button type="button" className="btn btn-ghost shrink-0 !px-3 text-sm" onClick={copy} aria-label={`Copy ${label}`} data-testid={testid}>
      <span aria-live="polite">{state || "Copy"}</span>
    </button>
  );
}

/** Accepting is a two-step tap: the first opens the confirmation, the second sends it. */
export function AcceptQuote({ id, token, version, number, total, hasTerms }: { id: string; token: string; version: string; number: string; total: string; hasTerms: boolean }) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const accept = () =>
    start(async () => {
      setError("");
      try {
        const r = await acceptQuoteAction(id, token, version);
        if (r?.error) { setError(r.error); setConfirming(false); } // read the page again before a second try
      } catch {
        setError("Couldn't reach us. Check your connection and try again.");
      }
    });
  return (
    <div className="grid gap-2">
      {!confirming ? (
        <button type="button" className="btn w-full" onClick={() => setConfirming(true)} data-testid="view-accept">Accept quote</button>
      ) : (
        <div className="card grid gap-3" role="group" aria-label="Confirm acceptance" data-testid="view-accept-confirm">
          <p className="text-sm">
            Accept quotation {number} for <strong>{total}</strong>?{hasTerms ? " This also accepts the terms and conditions below." : ""}
          </p>
          <button type="button" className="btn w-full" onClick={accept} disabled={pending} data-testid="view-accept-yes">
            {pending ? "Accepting..." : "Yes, accept quote"}
          </button>
          <button type="button" className="btn btn-ghost w-full" onClick={() => setConfirming(false)} disabled={pending}>Not yet</button>
        </div>
      )}
      {error && <p role="alert" className="text-badtext text-sm" data-testid="view-accept-error">{error}</p>}
    </div>
  );
}
