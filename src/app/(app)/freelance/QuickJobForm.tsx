"use client";
import { startTransition, useActionState, useState } from "react";
import { quickSaveGig, type GigFormState } from "../gigs/actions";
import { ClashWarning } from "../jobs/ClashWarning";
import { keepForm } from "@/lib/safeAction";

const save = keepForm(quickSaveGig);

export type QuickValues = {
  shoot_date: string; shoot_time: string; start_time: string; end_time: string; location: string; owner_name: string;
  payment_amount: string; name: string; shooter_role: string; owner_contact: string; notes: string;
};

const CHECKS: Partial<Record<keyof QuickValues, (v: string) => string>> = {
  shoot_date: (v) => (v ? "" : "Pick the shoot date"),
  owner_name: (v) => (v.trim() ? "" : "Enter who hired you"),
  payment_amount: (v) => (/^\d{1,9}(\.\d{1,2})?$/.test(v.trim()) ? "" : "Enter an amount like 800 or 800.50"),
};

/** New freelance job: date, location, who hired me, payment. Everything else is optional under More details. */
export function QuickJobForm({ initial, clients, clientId, calLink }: {
  initial: QuickValues; clients: string[]; clientId?: number | null; calLink?: { cal: string; ev: string };
}) {
  const [state, action, pending] = useActionState<GigFormState, FormData>(save, {});
  const [v, setV] = useState(initial);
  const [local, setLocal] = useState<Partial<Record<keyof QuickValues, string>>>({});
  const set = (k: keyof QuickValues) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const x = e.target.value;
    // A contact filled in from one client must not follow the job to another one.
    const contact = k === "owner_name" && clientId && initial.owner_contact
      ? (cur: string) => (x === initial.owner_name ? cur || initial.owner_contact : cur === initial.owner_contact ? "" : cur) : null;
    setV((p) => ({ ...p, ...(contact && { owner_contact: contact(p.owner_contact) }), [k]: x, ...(k === "start_time" && x && { shoot_time: Number(x.slice(0, 2)) < 12 ? "AM" : "PM" }) }));
    if (local[k] !== undefined) setLocal((p) => ({ ...p, [k]: CHECKS[k]?.(x) ?? "" })); // clears as soon as it is fixed
  };
  const blur = (k: keyof QuickValues) => () => setLocal((p) => ({ ...p, [k]: CHECKS[k]!(v[k]) }));
  const msg = (k: string) => local[k as keyof QuickValues] ?? state.fieldErrors?.[k] ?? "";
  const err = (k: string) => msg(k) ? <p id={`q-${k}-err`} className="text-badtext text-xs mt-1" role="alert">{msg(k)}</p> : null;
  const a11y = (k: string) => ({ "aria-invalid": !!msg(k), "aria-describedby": msg(k) ? `q-${k}-err` : undefined });
  const known = clients.some((c) => c.toLowerCase() === v.owner_name.trim().toLowerCase());
  const moreOpen = !!(initial.owner_contact || initial.notes || initial.end_time);

  return (
    <form noValidate className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const found = Object.fromEntries(Object.entries(CHECKS).map(([k, f]) => [k, f(v[k as keyof QuickValues])]));
        setLocal(found);
        const bad = Object.keys(found).find((k) => found[k]);
        if (bad) { (form.elements.namedItem(bad) as HTMLElement | null)?.focus(); return; }
        const fd = new FormData(form);
        startTransition(() => action(fd));
      }}>
      {calLink && <><input type="hidden" name="cal_id" value={calLink.cal} /><input type="hidden" name="cal_ev" value={calLink.ev} /></>}
      {clientId && v.owner_name === initial.owner_name && <input type="hidden" name="client_id" value={clientId} />}
      {state.error && <p role="alert" className="card border-bad text-badtext text-sm" data-testid="gig-error">{state.error}</p>}
      <div>
        <div className="flex flex-wrap gap-2">
          <div className="grow basis-40 min-w-0">
            <label className="label" htmlFor="q-date">Date</label>
            <input id="q-date" name="shoot_date" type="date" className="input" value={v.shoot_date} onChange={set("shoot_date")} onBlur={blur("shoot_date")} data-testid="gig-date" {...a11y("shoot_date")} />
          </div>
          <div className="w-24">
            <label className="label" htmlFor="q-ampm">AM or PM</label>
            <select id="q-ampm" name="shoot_time" className="select" value={v.shoot_time} onChange={set("shoot_time")} data-testid="gig-time">
              <option value="">-</option><option>AM</option><option>PM</option>
            </select>
          </div>
          <div className="grow basis-28 min-w-0">
            <label className="label" htmlFor="q-start">Start time</label>
            <input id="q-start" name="start_time" type="time" className="input" value={v.start_time} onChange={set("start_time")} data-testid="gig-start-time" />
          </div>
        </div>
        {err("shoot_date")}{err("start_time")}
        <ClashWarning date={v.shoot_date} />
      </div>
      <div>
        <label className="label" htmlFor="q-loc">Location</label>
        <input id="q-loc" name="location" className="input" value={v.location} onChange={set("location")} maxLength={300} autoComplete="off" data-testid="gig-location" />
      </div>
      <div>
        <label className="label" htmlFor="q-who">Who hired me</label>
        <input id="q-who" name="owner_name" className="input" list="q-who-list" value={v.owner_name} onChange={set("owner_name")} onBlur={blur("owner_name")} maxLength={200} autoComplete="off" data-testid="gig-owner" {...a11y("owner_name")} />
        <datalist id="q-who-list">{clients.map((c) => <option key={c} value={c} />)}</datalist>
        {err("owner_name")}
        {v.owner_name.trim() && !known && <p className="text-xs text-muted mt-1">New name. Saved as a freelance client.</p>}
      </div>
      <div>
        <label className="label" htmlFor="q-amt">Payment agreed (RM)</label>
        <input id="q-amt" name="payment_amount" className="input" inputMode="decimal" value={v.payment_amount} onChange={set("payment_amount")} onBlur={blur("payment_amount")} data-testid="gig-amount" {...a11y("payment_amount")} />
        {err("payment_amount")}
      </div>
      <details open={moreOpen || !!msg("end_time") || !!msg("name")}>
        <summary className="font-semibold cursor-pointer min-h-11 flex items-center" data-testid="gig-more">More details</summary>
        <div className="grid gap-3 mt-2">
          <div>
            <label className="label" htmlFor="q-name">Job name (made from who and location if empty)</label>
            <input id="q-name" name="name" className="input" value={v.name} onChange={set("name")} maxLength={200} data-testid="gig-name" />
            {err("name")}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="q-role">Role</label>
              <select id="q-role" name="shooter_role" className="select" value={v.shooter_role} onChange={set("shooter_role")} data-testid="gig-role"><option>Main</option><option>2nd Shooter</option></select>
            </div>
            <div>
              <label className="label" htmlFor="q-end">End time</label>
              <input id="q-end" name="end_time" type="time" className="input" value={v.end_time} onChange={set("end_time")} data-testid="gig-end-time" />
              {err("end_time")}
            </div>
          </div>
          <div>
            <label className="label" htmlFor="q-contact">Contact</label>
            <input id="q-contact" name="owner_contact" className="input" value={v.owner_contact} onChange={set("owner_contact")} maxLength={200} data-testid="gig-contact" />
          </div>
          <div>
            <label className="label" htmlFor="q-notes">Notes</label>
            <textarea id="q-notes" name="notes" className="textarea" rows={3} value={v.notes} onChange={set("notes")} maxLength={4000} data-testid="gig-notes" />
          </div>
        </div>
      </details>
      <button className="btn" disabled={pending} data-testid="gig-save">{pending ? "Saving…" : "Save job"}</button>
    </form>
  );
}
