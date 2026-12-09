import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { listCategories } from "@/lib/catalog";
import { clientLabel, listClients, listGigClientOptions } from "@/lib/clients";
import { bookingPrefillFromEvent, gigPrefillFromEvent } from "@/lib/google/prefill";
import { BookingForm } from "../../bookings/BookingForm";
import { GigForm } from "../../gigs/GigForm";

type SP = { kind?: string; client?: string | string[]; cal?: string; ev?: string };

/** Short "Add job": Who, When, Where, How much, plus an Own / Freelance switch. Everything else is under More details. */
export default async function NewJobPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireSession();
  const sp = await searchParams;
  const kind = sp.kind === "freelance" ? "freelance" : "own";
  const raw = Array.isArray(sp.client) ? sp.client[0] : sp.client;
  const keep = new URLSearchParams();
  if (sp.cal && sp.ev) { keep.set("cal", sp.cal); keep.set("ev", sp.ev); }
  const tabHref = (k: string) => `/jobs/new?${new URLSearchParams({ kind: k, ...Object.fromEntries(keep) })}`;

  let form: React.ReactNode;
  if (kind === "freelance") {
    const clients = await listGigClientOptions();
    const fromCal = sp.cal && sp.ev ? await gigPrefillFromEvent(sp.cal, sp.ev) : null;
    const ok = fromCal && !("error" in fromCal) ? fromCal : null;
    form = (
      <>
        {fromCal && "error" in fromCal && <p role="alert" className="card border-bad text-bad text-sm" data-testid="gig-prefill-error">{fromCal.error}</p>}
        {ok && <p className="text-sm text-muted" data-testid="gig-prefill-note">Filled in from your Google Calendar entry. Check the details, then save.</p>}
        <GigForm simple clients={clients} initialClientId={ok?.clientId ?? (raw ? Number(raw) : null)} prefill={ok?.fields} calLink={ok?.calLink} />
      </>
    );
  } else {
    const [clients, categories] = await Promise.all([listClients(), listCategories()]);
    const fromCal = sp.cal && sp.ev ? await bookingPrefillFromEvent(sp.cal, sp.ev) : null;
    const ok = fromCal && !("error" in fromCal) ? fromCal : null;
    const cid = Number(raw) || ok?.clientId || 0;
    form = (
      <>
        {fromCal && "error" in fromCal && <p role="alert" className="card border-bad text-bad text-sm" data-testid="booking-prefill-error">{fromCal.error}</p>}
        {ok && <p className="text-sm text-muted" data-testid="booking-prefill-note">Filled in from your Google Calendar entry. Check the details, then save.</p>}
        <BookingForm simple id={null} clients={clients.map((c) => ({ id: c.id, label: clientLabel(c) }))} categories={categories.map((c) => ({ id: c.id, name: c.name }))}
          calLink={ok?.calLink}
          initial={{ clientId: clients.some((c) => c.id === cid) ? cid : null, categoryId: null, title: ok?.title ?? "", status: "confirmed", hasAlbum: false, amendmentRounds: "", dueDate: "", dueTime: "", notes: ok?.notes ?? "",
            events: ok ? [{ ...ok.event, crew: "", notes: "" }] : [] }} />
      </>
    );
  }
  return (
    <div className="grid gap-4 max-w-2xl">
      <h1 className="page-title">Add job</h1>
      <div role="tablist" aria-label="Job type" className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-surface2 border border-line">
        {[{ k: "own", label: "Own" }, { k: "freelance", label: "Freelance" }].map((t) => (
          <Link key={t.k} role="tab" aria-selected={kind === t.k} href={tabHref(t.k)} data-testid={`newjob-kind-${t.k}`}
            className={`min-h-11 grid place-items-center rounded-lg text-sm font-semibold ${kind === t.k ? "bg-accent-solid text-[color:var(--on-accent)]" : "text-muted"}`}>{t.label}</Link>
        ))}
      </div>
      <p className="text-xs text-muted">{kind === "own" ? "Your own client. You will invoice them from the job page." : "You were hired by someone else (main or 2nd shooter)."}</p>
      {form}
    </div>
  );
}
