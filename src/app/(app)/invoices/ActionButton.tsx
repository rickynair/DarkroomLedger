"use client";
import { useActionState } from "react";
import type { ActionState } from "./actions";

/** A button that runs a bound server action and shows its error/ok message. */
export function ActionButton({
  action, label, testid, className = "btn", confirmText,
}: {
  action: (prev: ActionState) => Promise<ActionState>;
  label: string; testid?: string; className?: string; confirmText?: string;
}) {
  const [state, formAction, pending] = useActionState(action, null as ActionState);
  return (
    <form
      action={formAction}
      onSubmit={(e) => { if (confirmText && !confirm(confirmText)) e.preventDefault(); }}
      className="grid gap-1"
    >
      <button type="submit" disabled={pending} data-testid={testid} className={className}>
        {pending ? "Working…" : label}
      </button>
      {state?.error && <p role="alert" data-testid={testid ? `${testid}-error` : undefined} className="text-bad text-sm max-w-sm">{state.error}</p>}
      {state?.ok && <p role="status" className="text-ok text-sm">{state.ok}</p>}
    </form>
  );
}
