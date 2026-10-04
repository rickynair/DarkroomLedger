"use client";
import { useOptimistic, useState, useTransition } from "react";
import { applicableSteps, progress, type Checklist as CL } from "@/lib/checklist";
import { toggleStepAction } from "../actions";

export function Checklist({ bookingId, hasAlbum, checklist, suggestInvoiceSent }: {
  bookingId: number; hasAlbum: boolean; checklist: CL; suggestInvoiceSent: boolean;
}) {
  const [optimistic, setOptimistic] = useOptimistic(checklist, (cur, p: { key: string; value: boolean }) => ({ ...cur, [p.key]: p.value }));
  const [, start] = useTransition();
  const [error, setError] = useState("");
  const steps = applicableSteps(hasAlbum);
  const pr = progress(optimistic, hasAlbum);

  function toggle(key: string, value: boolean) {
    setError("");
    start(async () => {
      setOptimistic({ key, value });
      const r = await toggleStepAction(bookingId, key, value);
      if (r?.error) setError(r.error);
    });
  }

  return (
    <section className="card grid gap-3" data-testid="checklist">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-semibold">Workflow checklist</h2>
        <span className={`text-sm ${pr.complete ? "text-ok" : "text-muted"}`} data-testid="checklist-progress">{pr.label}</span>
      </div>
      <div className="h-2 rounded-full bg-surface2 overflow-hidden" aria-hidden="true">
        <div className="h-full bg-amber" style={{ width: `${pr.total ? (pr.done / pr.total) * 100 : 0}%` }} />
      </div>
      {suggestInvoiceSent && !optimistic.invoice_sent && (
        <div className="flex items-center justify-between gap-3 flex-wrap border border-line rounded-lg p-3 text-sm" data-testid="checklist-suggest">
          <span>A linked invoice has been sent. Tick &ldquo;Invoice sent&rdquo;?</span>
          <button type="button" className="btn btn-ghost" data-testid="checklist-suggest-accept" onClick={() => toggle("invoice_sent", true)}>Tick it</button>
        </div>
      )}
      {error && <p role="alert" className="text-bad text-sm">{error}</p>}
      <ul className="grid gap-1">
        {steps.map((s) => (
          <li key={s.key}>
            <label className="flex items-center gap-3 min-h-11 text-sm cursor-pointer">
              <input type="checkbox" className="size-5 shrink-0" data-testid={`checklist-step-${s.key}`}
                checked={optimistic[s.key] === true} onChange={(e) => toggle(s.key, e.target.checked)} />
              <span className={optimistic[s.key] ? "text-muted line-through" : ""}>{s.label}</span>
            </label>
          </li>
        ))}
      </ul>
    </section>
  );
}
