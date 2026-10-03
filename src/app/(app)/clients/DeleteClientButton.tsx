"use client";
import { useActionState } from "react";
import { deleteClient, type ClientState } from "./actions";

export function DeleteClientButton({ id }: { id: number }) {
  const [state, action, pending] = useActionState(deleteClient.bind(null, id), null as ClientState);
  return (
    <form
      action={action}
      onSubmit={(e) => { if (!confirm("Delete this client? This cannot be undone.")) e.preventDefault(); }}
      className="card grid gap-2"
    >
      <h2 className="font-semibold text-sm">Danger zone</h2>
      {state?.error && <p role="alert" data-testid="client-delete-error" className="text-bad text-sm">{state.error}</p>}
      <div>
        <button type="submit" disabled={pending} data-testid="client-delete" className="btn btn-danger">
          {pending ? "Deleting…" : "Delete client"}
        </button>
      </div>
    </form>
  );
}
