"use client";
import { useRef, useState } from "react";
import { ClashWarning } from "../../jobs/ClashWarning";
import { saveDeliveryDetailsAction, saveMoneyAction, saveNotesAction, saveWhenAction } from "../../bookings/actions";
import { SectionForm } from "./Sections";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");
const num = (v: string) => (v.trim() === "" ? null : Number(v.replace(/[,\s]/g, "")));

function Field({ id, label, className = "", ...rest }: { id: string; label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className={`min-w-0 ${className}`}>
      <label htmlFor={id} className="label">{label}</label>
      <input id={id} className="input" data-testid={id} {...rest} />
    </div>
  );
}

export type Day = { id: number | null; label: string; eventDate: string; startTime: string; endTime: string; venue: string; crew: string };
const blank: Day = { id: null, label: "", eventDate: "", startTime: "", endTime: "", venue: "", crew: "" };

export function WhenForm({ bookingId, days }: { bookingId: number; days: Day[] }) {
  const seq = useRef(days.length);
  const [known] = useState(() => days.flatMap((d) => (d.id ? [d.id] : [])));
  const [rows, setRows] = useState(() => (days.length ? days : [blank]).map((d, k) => ({ ...d, k })));
  const up = (k: number, p: Partial<Day>) => setRows((c) => c.map((r) => (r.k === k ? { ...r, ...p } : r)));
  return (
    <SectionForm id="when" save={() => saveWhenAction(bookingId, { known, events: rows.map((r) => ({ ...r, k: undefined })) })}>
      {rows.map((r, n) => {
        const bad = !!(r.startTime && r.endTime && r.endTime <= r.startTime);
        return (
          <fieldset key={r.k} className="grid grid-cols-2 gap-3 min-w-0 border-0 border-b border-line p-0 m-0 pb-3" data-testid={`booking-event-${n}`}>
            <legend className="text-sm font-semibold mb-2">Day {n + 1}</legend>
            <div className="col-span-2">
              <label htmlFor={`booking-event-date-${n}`} className="label">Date</label>
              <input id={`booking-event-date-${n}`} data-testid={`booking-event-date-${n}`} type="date" className="input" value={r.eventDate} onChange={(e) => up(r.k, { eventDate: e.target.value })} />
              <ClashWarning date={r.eventDate} skip={{ kind: "own", id: bookingId }} />
            </div>
            <Field id={`booking-event-start-${n}`} label="Start" type="time" value={r.startTime} onChange={(e) => up(r.k, { startTime: e.target.value })} />
            <Field id={`booking-event-end-${n}`} label="End" type="time" value={r.endTime} onChange={(e) => up(r.k, { endTime: e.target.value })} aria-invalid={bad || undefined} />
            {bad && <p role="alert" className="col-span-2 text-badtext text-sm">End time must be after the start time.</p>}
            <Field id={`booking-event-venue-${n}`} label="Venue" className="col-span-2" value={r.venue} onChange={(e) => up(r.k, { venue: e.target.value })} />
            <Field id={`booking-event-label-${n}`} label="Label" className="col-span-2" value={r.label} onChange={(e) => up(r.k, { label: e.target.value })} />
            <Field id={`booking-event-crew-${n}`} label="Crew" className="col-span-2" value={r.crew} onChange={(e) => up(r.k, { crew: e.target.value })} />
            <button type="button" className="btn btn-ghost btn-danger col-span-2" data-dirty data-testid={`booking-event-remove-${n}`} onClick={() => setRows((c) => c.filter((x) => x.k !== r.k))}>Remove day {n + 1}</button>
          </fieldset>
        );
      })}
      <button type="button" className="btn btn-ghost w-fit" data-dirty data-testid="booking-add-event" onClick={() => setRows((c) => [...c, { ...blank, k: ++seq.current }])}>Add day</button>
    </SectionForm>
  );
}

export function MoneyForm({ bookingId, expected, percent, depositDue, balanceDue, defaultPercent }: {
  bookingId: number; expected: number | null; percent: number | null; depositDue: string; balanceDue: string; defaultPercent: number;
}) {
  const [plan, setPlan] = useState(!!percent);
  return (
    <SectionForm id="money" save={async (fd) => {
      const amount = num(str(fd, "expected")), pct = num(str(fd, "pct"));
      if (amount !== null && !(amount >= 0)) return { error: "Enter the agreed amount as a number, like 2500." };
      if (plan && !(pct !== null && pct >= 1 && pct <= 99)) return { error: "Enter a deposit percentage from 1 to 99." };
      return saveMoneyAction(bookingId, {
        expectedAmount: amount, depositPercent: plan ? pct : null, depositDue: plan ? str(fd, "depositDue") : "", balanceDue: plan ? str(fd, "balanceDue") : "",
      });
    }}>
      <Field id="booking-expected" name="expected" label="Agreed amount (RM)" inputMode="decimal" defaultValue={expected ?? ""} />
      <label className="flex items-center gap-2 min-h-11 text-sm">
        <input type="checkbox" className="size-5" data-testid="booking-plan-toggle" checked={plan} onChange={(e) => setPlan(e.target.checked)} />
        Plan a deposit and balance
      </label>
      {plan && (
        <div className="grid gap-3">
          <Field id="booking-dep-pct" name="pct" label="Deposit %" inputMode="decimal" defaultValue={percent ?? defaultPercent} />
          <Field id="booking-dep-due" name="depositDue" label="Deposit due" type="date" defaultValue={depositDue} />
          <Field id="booking-bal-due" name="balanceDue" label="Balance due" type="date" defaultValue={balanceDue} />
        </div>
      )}
    </SectionForm>
  );
}

export function DeliveryForm({ bookingId, dueDate, dueTime, deliveredDate, galleryUrl, hasAlbum, amendmentRounds, albumNotes }: {
  bookingId: number; dueDate: string; dueTime: string; deliveredDate: string; galleryUrl: string; hasAlbum: boolean; amendmentRounds: string; albumNotes: string;
}) {
  const [album, setAlbum] = useState(hasAlbum);
  return (
    <SectionForm id="delivery" save={(fd) => saveDeliveryDetailsAction(bookingId, {
      dueDate: str(fd, "dueDate"), dueTime: str(fd, "dueTime"), deliveredDate: str(fd, "deliveredDate"), galleryUrl: str(fd, "galleryUrl"),
      hasAlbum: album, amendmentRounds: album ? str(fd, "rounds") : amendmentRounds, albumNotes: album ? str(fd, "albumNotes") : albumNotes,
    })}>
      <Field id="booking-due-date" name="dueDate" label="Delivery due" type="date" defaultValue={dueDate} />
      <div>
        <label htmlFor="booking-due-time" className="label">Due AM or PM</label>
        <select id="booking-due-time" name="dueTime" data-testid="booking-due-time" className="select" defaultValue={dueTime}>
          <option value="">Any time</option><option value="AM">AM</option><option value="PM">PM</option>
        </select>
      </div>
      <Field id="delivered-date" name="deliveredDate" label="Delivered on" type="date" defaultValue={deliveredDate} />
      <Field id="gallery-url" name="galleryUrl" label="Gallery link" inputMode="url" autoCapitalize="none" placeholder="https://…" defaultValue={galleryUrl} />
      <label className="flex items-center gap-2 min-h-11 text-sm">
        <input type="checkbox" className="size-5" data-testid="booking-has-album" checked={album} onChange={(e) => setAlbum(e.target.checked)} />
        Includes an album
      </label>
      {album && (
        <>
          <Field id="booking-amendment-rounds" name="rounds" label="Amendment rounds" defaultValue={amendmentRounds} placeholder="e.g. 2 rounds" />
          <div>
            <label htmlFor="album-notes" className="label">Album notes</label>
            <textarea id="album-notes" name="albumNotes" data-testid="album-notes" rows={3} className="textarea" defaultValue={albumNotes} />
          </div>
        </>
      )}
    </SectionForm>
  );
}

export function NotesForm({ bookingId, notes }: { bookingId: number; notes: string }) {
  return (
    <SectionForm id="notes" save={(fd) => saveNotesAction(bookingId, str(fd, "notes"))}>
      <div>
        <label htmlFor="booking-notes" className="label">Notes</label>
        <textarea id="booking-notes" name="notes" data-testid="booking-notes" rows={6} maxLength={4000} className="textarea" defaultValue={notes} />
      </div>
    </SectionForm>
  );
}
