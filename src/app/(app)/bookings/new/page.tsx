import { requireSession } from "@/lib/auth";
import { listCategories } from "@/lib/catalog";
import { clientLabel, listClients } from "@/lib/clients";
import { bookingPrefillFromEvent } from "@/lib/google/prefill";
import { BookingForm } from "../BookingForm";

export default async function NewBookingPage({ searchParams }: { searchParams: Promise<{ client?: string; cal?: string; ev?: string }> }) {
  await requireSession();
  const sp = await searchParams;
  const [clients, categories] = await Promise.all([listClients(), listCategories()]);
  // Coming from the calendar inbox: copy the entry into the form and link the new booking to it when saved.
  const fromCal = sp.cal && sp.ev ? await bookingPrefillFromEvent(sp.cal, sp.ev) : null;
  const ok = fromCal && !("error" in fromCal) ? fromCal : null;
  const cid = Number(sp.client) || ok?.clientId || 0;
  return (
    <div className="grid gap-4 max-w-3xl">
      <h1 className="page-title">New booking</h1>
      {fromCal && "error" in fromCal && <p role="alert" className="card border-bad text-bad text-sm" data-testid="booking-prefill-error">{fromCal.error}</p>}
      {ok && <p className="text-sm text-muted" data-testid="booking-prefill-note">Filled in from your Google Calendar entry. Check the details, then save.</p>}
      <BookingForm id={null} clients={clients.map((c) => ({ id: c.id, label: clientLabel(c) }))} categories={categories.map((c) => ({ id: c.id, name: c.name }))}
        calLink={ok?.calLink}
        initial={{ clientId: clients.some((c) => c.id === cid) ? cid : null, categoryId: null, title: ok?.title ?? "", status: "confirmed", hasAlbum: false, amendmentRounds: "", dueDate: "", dueTime: "", notes: ok?.notes ?? "",
          events: ok ? [{ ...ok.event, crew: "", notes: "" }] : [] }} />
    </div>
  );
}
