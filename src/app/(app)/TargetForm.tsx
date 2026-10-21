"use client";
import { useActionState, useState } from "react";
import { saveYearlyTarget } from "./targetActions";

export function TargetForm({ current }: { current: number | null }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(async (p: Parameters<typeof saveYearlyTarget>[0], fd: FormData) => {
    const r = await saveYearlyTarget(p, fd);
    if (r.ok) setOpen(false);
    return r;
  }, null);
  if (!open)
    return <button type="button" onClick={() => setOpen(true)} className="text-xs text-muted underline text-left min-h-11" data-testid="target-open">{current ? "Change yearly target" : "Set a yearly target (optional)"}</button>;
  return (
    <form action={action} className="flex gap-2 items-end" data-testid="target-form">
      <div className="grow">
        <label htmlFor="target" className="label">Yearly target (RM)</label>
        <input id="target" name="target" inputMode="decimal" defaultValue={current ?? ""} placeholder="e.g. 60000" className="input" data-testid="target-input" />
        {state?.error && <p role="alert" className="text-bad text-sm mt-1">{state.error}</p>}
      </div>
      <button className="btn" disabled={pending} data-testid="target-save">Save</button>
    </form>
  );
}
