import { requireSession } from "@/lib/auth";
import { listGigClientOptions } from "@/lib/clients";
import { gigPrefillFromEvent } from "@/lib/google/prefill";
import { GigForm } from "../GigForm";

type SP = { client?: string | string[]; cal?: string; ev?: string };

export default async function NewGig({ searchParams }: { searchParams: Promise<SP> }) {
  await requireSession();
  const sp = await searchParams;
  const raw = Array.isArray(sp.client) ? sp.client[0] : sp.client;
  const clients = await listGigClientOptions();
  // Coming from the calendar inbox: copy the entry's details into the form and link the new job to it when saved.
  const fromCal = sp.cal && sp.ev ? await gigPrefillFromEvent(sp.cal, sp.ev) : null;
  const ok = fromCal && !("error" in fromCal) ? fromCal : null;
  return (
    <div className="grid gap-4 max-w-2xl">
      <h1 className="page-title">New freelance job</h1>
      {fromCal && "error" in fromCal && <p role="alert" className="card border-bad text-bad text-sm" data-testid="gig-prefill-error">{fromCal.error}</p>}
      {ok && <p className="text-sm text-muted" data-testid="gig-prefill-note">Filled in from your Google Calendar entry. Check the details, then save.{ok.copiedFromLast ? " The price and role come from your last job with this client." : ""}</p>}
      <GigForm clients={clients} initialClientId={ok?.clientId ?? (raw ? Number(raw) : null)} prefill={ok?.fields} calLink={ok?.calLink} />
    </div>
  );
}
