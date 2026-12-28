import { requireSession } from "@/lib/auth";
import { listCategories } from "@/lib/catalog";
import { clientLabel, listClients } from "@/lib/clients";
import { todayKL } from "@/lib/dates";
import { bookingPrefillFromEvent } from "@/lib/google/prefill";
import { readPm } from "@/lib/parsemsg";
import { FormSheet } from "@/components/ui/FormSheet";
import { BookingForm } from "../../bookings/BookingForm";
import { JobList, type ListParams } from "../../jobs/JobList";
import { PasteBox } from "../../jobs/PasteBox";

type SP = ListParams & { client?: string | string[]; ev?: string; pm?: string };

export default async function NewOwnPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireSession();
  const sp = await searchParams;
  const pm = readPm(sp.pm);
  const [clients, categories] = await Promise.all([listClients(), listCategories()]);
  const fromCal = sp.cal && sp.ev ? await bookingPrefillFromEvent(sp.cal, sp.ev) : null;
  const ok = fromCal && !("error" in fromCal) ? fromCal : null;
  const cid = Number(Array.isArray(sp.client) ? sp.client[0] : sp.client) || ok?.clientId || 0;
  return (
    <>
      <JobList kind="own" searchParams={Promise.resolve({})} />
      <FormSheet title="New own job" closeHref="/own">
        <div className="grid gap-4">
          <PasteBox kind="own" today={todayKL()} />
          {pm && <p className="text-sm text-muted" data-testid="paste-note">Filled in from the message you pasted. Check the details, then save.</p>}
          {fromCal && "error" in fromCal && <p role="alert" className="card border-bad text-bad text-sm" data-testid="booking-prefill-error">{fromCal.error}</p>}
          {ok && <p className="text-sm text-muted" data-testid="booking-prefill-note">Filled in from your Google Calendar entry. Check the details, then save.</p>}
          <BookingForm key={sp.pm ?? "x"} simple id={null} clients={clients.map((c) => ({ id: c.id, label: clientLabel(c) }))} categories={categories.map((c) => ({ id: c.id, name: c.name }))}
            calLink={ok?.calLink}
            initial={{ clientId: clients.some((c) => c.id === cid) ? cid : null, categoryId: null, title: ok?.title ?? pm?.title ?? "", status: "confirmed", hasAlbum: false, amendmentRounds: "", dueDate: "", dueTime: "", notes: ok?.notes ?? pm?.notes ?? "",
              events: ok ? [{ ...ok.event, crew: "", notes: "" }] : pm && (pm.date || pm.location) ? [{ label: "Shoot", eventDate: pm.date, startTime: pm.startTime, endTime: pm.endTime, venue: pm.location, crew: "", notes: "" }] : [] }} />
        </div>
      </FormSheet>
    </>
  );
}
