"use client";
import { useActionState } from "react";
import { switchClientKind, type ClientState } from "./actions";
import type { ClientKind } from "@/lib/clients";

/** Moves a client to the other kind; the server refuses if it already has documents/jobs of the current kind. */
export function SwitchKindButton({ id, to, blocked }: { id: number; to: ClientKind; blocked: string | null }) {
  const [state, action, pending] = useActionState(switchClientKind.bind(null, id, to), null as ClientState);
  const label = to === "freelance" ? "Freelance" : "Own project";
  return (
    <form
      action={action}
      onSubmit={(e) => { if (!confirm(`Change this client to ${label}? You can change it back while it has no documents or jobs.`)) e.preventDefault(); }}
      className="card grid gap-2"
    >
      <h2 className="font-semibold text-sm">Client type</h2>
      {blocked ? (
        <p className="text-sm text-muted" data-testid="client-kind-blocked">{blocked}</p>
      ) : (
        <div>
          <button type="submit" disabled={pending} data-testid="client-kind-switch" className="btn btn-ghost">
            {pending ? "Changing…" : `Change to ${label}`}
          </button>
        </div>
      )}
      {state?.error && <p role="alert" data-testid="client-kind-error" className="text-bad text-sm">{state.error}</p>}
    </form>
  );
}
