"use client";
import Link from "next/link";
import { useActionState, useRef, useState } from "react";
import { saveBookingAction } from "./actions";
import { ClashWarning } from "../jobs/ClashWarning";

type Ev = { k: number; label: string; eventDate: string; startTime: string; endTime: string; venue: string; crew: string; notes: string };
export type BookingInitial = {
  clientId: number | null; categoryId: number | null; title: string; status: string; hasAlbum: boolean;
  amendmentRounds: string; dueDate: string; dueTime: "" | "AM" | "PM"; notes: string; followUpDate?: string; expectedAmount?: number | null; depositPercent?: number | null; depositDue?: string; balanceDue?: string; events: Omit<Ev, "k">[];
};
const STATUSES = ["enquiry", "confirmed", "shot", "editing", "delivered", "closed", "cancelled"];

export function BookingForm({
  simple = false, id, initial, clients, categories, calLink,
}: { simple?: boolean; id: number | null; initial: BookingInitial; clients: { id: number; label: string }[]; categories: { id: number; name: string }[]; calLink?: { cal: string; ev: string } }) {
  const [state, action, pending] = useActionState(saveBookingAction.bind(null, id), null);
  const seq = useRef(100);
  const [clientId, setClientId] = useState(initial.clientId);
  const [categoryId, setCategoryId] = useState(initial.categoryId);
  const [title, setTitle] = useState(initial.title);
  const [status, setStatus] = useState(initial.status);
  const [hasAlbum, setHasAlbum] = useState(initial.hasAlbum);
  const [rounds, setRounds] = useState(initial.amendmentRounds);
  const [dueDate, setDueDate] = useState(initial.dueDate);
  const [dueTime, setDueTime] = useState(initial.dueTime);
  const [notes, setNotes] = useState(initial.notes);
  const [followUp, setFollowUp] = useState(initial.followUpDate ?? "");
  const [expected, setExpected] = useState(initial.expectedAmount ? String(initial.expectedAmount) : "");
  // Payment plan: off unless this job already has one.
  const [plan, setPlan] = useState(!!initial.depositPercent);
  const [depPct, setDepPct] = useState(String(initial.depositPercent ?? 30));
  const [depDue, setDepDue] = useState(initial.depositDue ?? "");
  const [balDue, setBalDue] = useState(initial.balanceDue ?? "");
  const [events, setEvents] = useState<Ev[]>(() => {
    const base = initial.events.map((e, i) => ({ ...e, k: i }));
    // Short form: the first event is the When/Where on top, so there is always one to type into.
    if (simple && base.length === 0) base.push({ k: 0, label: "", eventDate: "", startTime: "", endTime: "", venue: "", crew: "", notes: "" });
    return base;
  });
  const up = (k: number, p: Partial<Ev>) => setEvents((c) => c.map((e) => (e.k === k ? { ...e, ...p } : e)));

  const payload = JSON.stringify({
    clientId, categoryId, title, status, hasAlbum, amendmentRounds: rounds, dueDate, dueTime, notes, followUpDate: status === "enquiry" ? followUp : "",
    expectedAmount: expected.trim() === "" ? null : Number(expected),
    depositPercent: plan ? Number(depPct) || null : null, depositDue: plan ? depDue : "", balanceDue: plan ? balDue : "",
    events: events.filter((e) => e.eventDate || e.label || e.venue || e.crew || e.notes).map((e) => ({
      label: e.label, eventDate: e.eventDate, startTime: e.startTime, endTime: e.endTime, venue: e.venue, crew: e.crew, notes: e.notes,
    })),
  });

  const restFields = (
    <>
        <div className="grid gap-2" data-testid="booking-plan">
          <label className="flex items-center gap-2 min-h-11 text-sm">
            <input type="checkbox" className="size-5" data-testid="booking-plan-toggle" checked={plan} onChange={(e) => setPlan(e.target.checked)} />
            Plan a deposit and balance
          </label>
          {plan && (
            <div className="grid grid-cols-3 gap-2">
              <div><label className="label" htmlFor="booking-dep-pct">Deposit %</label><input id="booking-dep-pct" data-testid="booking-dep-pct" inputMode="decimal" className="input" value={depPct} onChange={(e) => setDepPct(e.target.value)} /></div>
              <div><label className="label" htmlFor="booking-dep-due">Deposit due</label><input id="booking-dep-due" data-testid="booking-dep-due" type="date" className="input" value={depDue} onChange={(e) => setDepDue(e.target.value)} /></div>
              <div><label className="label" htmlFor="booking-bal-due">Balance due</label><input id="booking-bal-due" data-testid="booking-bal-due" type="date" className="input" value={balDue} onChange={(e) => setBalDue(e.target.value)} /></div>
            </div>
          )}
        </div>
        <div>
          <label htmlFor="booking-category" className="label">Category</label>
          <select id="booking-category" data-testid="booking-category" className="select" value={categoryId ?? ""} onChange={(e) => setCategoryId(e.target.value ? Number(e.target.value) : null)}>
            <option value="">No category</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="booking-status" className="label">Status</label>
          <select id="booking-status" data-testid="booking-status" className="select" value={status} onChange={(e) => setStatus(e.target.value)}>
            {STATUSES.map((s) => <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>)}
          </select>
        </div>
        <div className="flex items-end">
          <label className="flex items-center gap-2 min-h-11 text-sm">
            <input type="checkbox" className="size-5" data-testid="booking-has-album" checked={hasAlbum} onChange={(e) => setHasAlbum(e.target.checked)} />
            Includes an album
          </label>
        </div>
        {status === "enquiry" && (
          <div>
            <label htmlFor="booking-follow-up" className="label">Follow up on</label>
            <input id="booking-follow-up" data-testid="booking-follow-up" type="date" className="input" value={followUp} onChange={(e) => setFollowUp(e.target.value)} />
          </div>
        )}
        {hasAlbum && (
          <div>
            <label htmlFor="booking-rounds" className="label">Amendment rounds</label>
            <input id="booking-rounds" data-testid="booking-amendment-rounds" className="input" value={rounds} onChange={(e) => setRounds(e.target.value)} placeholder="e.g. 2 rounds" />
          </div>
        )}
        <div>
          <label htmlFor="booking-due" className="label">Delivery due</label>
          <div className="flex gap-2">
            <input id="booking-due" data-testid="booking-due-date" type="date" className="input" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            <select aria-label="Delivery due AM or PM" data-testid="booking-due-time" className="select !w-24" value={dueTime} onChange={(e) => setDueTime(e.target.value as "" | "AM" | "PM")}>
              <option value="">-</option><option value="AM">AM</option><option value="PM">PM</option>
            </select>
          </div>
        </div>
        <div className="md:col-span-2">
          <label htmlFor="booking-notes" className="label">Notes</label>
          <textarea id="booking-notes" data-testid="booking-notes" rows={3} className="textarea" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
    </>
  );

  return (
    <form action={action} className="grid gap-4" data-testid="booking-form">
      <input type="hidden" name="payload" value={payload} />
      {calLink && <><input type="hidden" name="cal_id" value={calLink.cal} /><input type="hidden" name="cal_ev" value={calLink.ev} /></>}
      {state?.error && <p role="alert" data-testid="booking-error" className="card text-bad text-sm">{state.error}</p>}

      <section className="card grid gap-4 md:grid-cols-2">
        <h2 className="font-semibold md:col-span-2">Booking details</h2>
        <div className="md:col-span-2">
          <label htmlFor="booking-title" className="label">Title *</label>
          <input id="booking-title" data-testid="booking-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Arun & Priya - Wedding" />
        </div>
        <div>
          <label htmlFor="booking-client" className="label">Client</label>
          <select id="booking-client" data-testid="booking-client" className="select" value={clientId ?? ""} onChange={(e) => setClientId(e.target.value ? Number(e.target.value) : null)}>
            <option value="">No client</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </div>
        {simple && events[0] && (
          <>
            <div>
              <label htmlFor="bev-date-0" className="label">When</label>
              <input id="bev-date-0" data-testid="booking-event-date-0" type="date" className="input" value={events[0].eventDate} onChange={(x) => up(events[0].k, { eventDate: x.target.value })} />
              <ClashWarning date={events[0].eventDate} skip={id ? { kind: "own", id } : undefined} />
            </div>
            <div>
              <label htmlFor="bev-venue-0" className="label">Where</label>
              <input id="bev-venue-0" data-testid="booking-event-venue-0" className="input" value={events[0].venue} onChange={(x) => up(events[0].k, { venue: x.target.value })} />
            </div>
          </>
        )}
        <div>
          <label htmlFor="booking-expected" className="label">How much (RM, optional)</label>
          <input id="booking-expected" data-testid="booking-expected" inputMode="decimal" className="input" value={expected} onChange={(e) => setExpected(e.target.value)} placeholder="e.g. 2500" />
          <p className="text-xs text-muted mt-1">What you expect to charge. The invoice starts from it. Money received is counted from invoices.</p>
        </div>
        {!simple && restFields}
      </section>
      {simple ? (
        <details className="card" data-testid="booking-more">
          <summary className="font-semibold cursor-pointer min-h-11 flex items-center">More details</summary>
          <div className="grid gap-4 md:grid-cols-2 mt-2">{restFields}</div>
        </details>
      ) : null}

      {simple ? <details className="card" data-testid="booking-more-events"><summary className="font-semibold cursor-pointer min-h-11 flex items-center">More shoot days</summary><div className="mt-2">      <section className="grid gap-3">
        {events.length === 0 && !simple && <p className="text-sm text-muted">No events yet. Add each shoot day.</p>}
        {events.map((e, n) => {
          if (simple && n === 0) return null;
          const bad = e.startTime && e.endTime && e.endTime <= e.startTime;
          return (
            <div key={e.k} className="grid gap-3 border border-line rounded-lg p-3 md:grid-cols-2" data-testid={`booking-event-${n}`}>
              <div>
                <label htmlFor={`bev-label-${n}`} className="label">Label</label>
                <input id={`bev-label-${n}`} data-testid={`booking-event-label-${n}`} className="input" value={e.label} onChange={(x) => up(e.k, { label: x.target.value })} placeholder="e.g. Ceremony" />
              </div>
              <div>
                <label htmlFor={`bev-date-${n}`} className="label">Date</label>
                <input id={`bev-date-${n}`} data-testid={`booking-event-date-${n}`} type="date" className="input" value={e.eventDate} onChange={(x) => up(e.k, { eventDate: x.target.value })} />
              </div>
              <div>
                <label htmlFor={`bev-start-${n}`} className="label">Start time</label>
                <input id={`bev-start-${n}`} data-testid={`booking-event-start-${n}`} type="time" className="input" value={e.startTime} onChange={(x) => up(e.k, { startTime: x.target.value })} />
              </div>
              <div>
                <label htmlFor={`bev-end-${n}`} className="label">End time</label>
                <input id={`bev-end-${n}`} data-testid={`booking-event-end-${n}`} type="time" className="input" value={e.endTime} onChange={(x) => up(e.k, { endTime: x.target.value })} aria-invalid={bad ? true : undefined} />
                {bad && <p role="alert" className="text-bad text-sm mt-1">End time must be after the start time.</p>}
              </div>
              <div className="md:col-span-2">
                <label htmlFor={`bev-venue-${n}`} className="label">Venue</label>
                <input id={`bev-venue-${n}`} data-testid={`booking-event-venue-${n}`} className="input" value={e.venue} onChange={(x) => up(e.k, { venue: x.target.value })} />
              </div>
              <div className="md:col-span-2">
                <label htmlFor={`bev-crew-${n}`} className="label">Crew</label>
                <input id={`bev-crew-${n}`} data-testid={`booking-event-crew-${n}`} className="input" value={e.crew} onChange={(x) => up(e.k, { crew: x.target.value })} placeholder="Who is shooting / assisting" />
              </div>
              <div className="md:col-span-2">
                <label htmlFor={`bev-notes-${n}`} className="label">Event notes</label>
                <input id={`bev-notes-${n}`} data-testid={`booking-event-notes-${n}`} className="input" value={e.notes} onChange={(x) => up(e.k, { notes: x.target.value })} />
              </div>
              <div className="md:col-span-2">
                <button type="button" className="btn btn-ghost btn-danger" data-testid={`booking-event-remove-${n}`} onClick={() => setEvents((c) => c.filter((i) => i.k !== e.k))}>Remove event</button>
              </div>
            </div>
          );
        })}
        <div>
          <button type="button" className="btn btn-ghost" data-testid="booking-add-event"
            onClick={() => setEvents((c) => [...c, { k: ++seq.current, label: "", eventDate: "", startTime: "", endTime: "", venue: "", crew: "", notes: "" }])}>+ Add event</button>
        </div>
      </section>
</div></details> : (
      <section className="card grid gap-3">
        <h2 className="font-semibold">Events</h2>
        {events.length === 0 && !simple && <p className="text-sm text-muted">No events yet. Add each shoot day.</p>}
        {events.map((e, n) => {
          if (simple && n === 0) return null;
          const bad = e.startTime && e.endTime && e.endTime <= e.startTime;
          return (
            <div key={e.k} className="grid gap-3 border border-line rounded-lg p-3 md:grid-cols-2" data-testid={`booking-event-${n}`}>
              <div>
                <label htmlFor={`bev-label-${n}`} className="label">Label</label>
                <input id={`bev-label-${n}`} data-testid={`booking-event-label-${n}`} className="input" value={e.label} onChange={(x) => up(e.k, { label: x.target.value })} placeholder="e.g. Ceremony" />
              </div>
              <div>
                <label htmlFor={`bev-date-${n}`} className="label">Date</label>
                <input id={`bev-date-${n}`} data-testid={`booking-event-date-${n}`} type="date" className="input" value={e.eventDate} onChange={(x) => up(e.k, { eventDate: x.target.value })} />
              </div>
              <div>
                <label htmlFor={`bev-start-${n}`} className="label">Start time</label>
                <input id={`bev-start-${n}`} data-testid={`booking-event-start-${n}`} type="time" className="input" value={e.startTime} onChange={(x) => up(e.k, { startTime: x.target.value })} />
              </div>
              <div>
                <label htmlFor={`bev-end-${n}`} className="label">End time</label>
                <input id={`bev-end-${n}`} data-testid={`booking-event-end-${n}`} type="time" className="input" value={e.endTime} onChange={(x) => up(e.k, { endTime: x.target.value })} aria-invalid={bad ? true : undefined} />
                {bad && <p role="alert" className="text-bad text-sm mt-1">End time must be after the start time.</p>}
              </div>
              <div className="md:col-span-2">
                <label htmlFor={`bev-venue-${n}`} className="label">Venue</label>
                <input id={`bev-venue-${n}`} data-testid={`booking-event-venue-${n}`} className="input" value={e.venue} onChange={(x) => up(e.k, { venue: x.target.value })} />
              </div>
              <div className="md:col-span-2">
                <label htmlFor={`bev-crew-${n}`} className="label">Crew</label>
                <input id={`bev-crew-${n}`} data-testid={`booking-event-crew-${n}`} className="input" value={e.crew} onChange={(x) => up(e.k, { crew: x.target.value })} placeholder="Who is shooting / assisting" />
              </div>
              <div className="md:col-span-2">
                <label htmlFor={`bev-notes-${n}`} className="label">Event notes</label>
                <input id={`bev-notes-${n}`} data-testid={`booking-event-notes-${n}`} className="input" value={e.notes} onChange={(x) => up(e.k, { notes: x.target.value })} />
              </div>
              <div className="md:col-span-2">
                <button type="button" className="btn btn-ghost btn-danger" data-testid={`booking-event-remove-${n}`} onClick={() => setEvents((c) => c.filter((i) => i.k !== e.k))}>Remove event</button>
              </div>
            </div>
          );
        })}
        <div>
          <button type="button" className="btn btn-ghost" data-testid="booking-add-event"
            onClick={() => setEvents((c) => [...c, { k: ++seq.current, label: "", eventDate: "", startTime: "", endTime: "", venue: "", crew: "", notes: "" }])}>+ Add event</button>
        </div>
      </section>
      )}

      <div className="flex flex-col-reverse sm:flex-row gap-2 sm:justify-end">
        <Link href={id ? `/bookings/${id}` : "/jobs"} className="btn btn-ghost">Cancel</Link>
        <button type="submit" disabled={pending} data-testid="booking-save" className="btn">{pending ? "Saving…" : id ? "Save changes" : simple ? "Add job" : "Create booking"}</button>
      </div>
    </form>
  );
}
