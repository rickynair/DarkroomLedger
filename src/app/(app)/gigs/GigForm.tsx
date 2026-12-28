"use client";
import { useActionState, useState, startTransition } from "react";
import Link from "next/link";
import { saveGig, type GigFormState } from "./actions";
import type { GigWithInvoice as Gig } from "@/lib/gigs";
import type { GigClientOption } from "@/lib/clients";
import { ClashWarning } from "../jobs/ClashWarning";

const BLANK = {
  name: "", client_id: "", owner_name: "", owner_contact: "", shoot_date: "", shoot_time: "", start_time: "", end_time: "", location: "",
  shooter_role: "Main", payment_amount: "", paid: false, paid_date: "", photos_handover: "Incomplete",
  next_action: "", due_date: "", due_time: "", notes: "",
};

export function GigForm({ gig, clients = [], initialClientId = null, prefill, calLink, simple = false }: {
  /** Short "Add job" layout: who, when, where and how much on top; role, time and paid status under More details. */
  simple?: boolean;
  gig?: Gig; clients?: GigClientOption[]; initialClientId?: number | null;
  /** Values copied from a Google Calendar entry, and the entry the new job will be linked to. */
  prefill?: Partial<typeof BLANK>; calLink?: { cal: string; ev: string };
}) {
  const pre = initialClientId ? clients.find((c) => c.id === initialClientId) : undefined;
  const [state, action, pending] = useActionState<GigFormState, FormData>(saveGig, {});
  const [v, setV] = useState({
    ...BLANK,
    ...(gig && {
      client_id: gig.client_id ? String(gig.client_id) : "", name: gig.name, owner_name: gig.owner_name, owner_contact: gig.owner_contact, shoot_date: gig.shoot_date ?? "",
      shoot_time: gig.shoot_time, start_time: gig.start_time ?? "", end_time: gig.end_time ?? "", location: gig.location, shooter_role: gig.shooter_role,
      payment_amount: gig.payment_amount.toFixed(2), paid: gig.paid, paid_date: gig.paid_date ?? "",
      photos_handover: gig.photos_handover, next_action: gig.next_action, due_date: gig.due_date ?? "",
      due_time: gig.due_time, notes: gig.notes,
    }),
    ...(!gig && prefill),
    ...(pre && { client_id: String(pre.id), owner_name: pre.owner, owner_contact: pre.contact }),
  });
  const set = (k: keyof typeof BLANK) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setV((p) => ({ ...p, [k]: e.target.value }));
  const pickClient = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const c = clients.find((x) => String(x.id) === e.target.value);
    setV((p) => ({ ...p, client_id: e.target.value, ...(c && { owner_name: c.owner, owner_contact: c.contact }) }));
  };
  const setStart = (e: React.ChangeEvent<HTMLInputElement>) => {
    const t = e.target.value; // exact times win over AM/PM, so keep the AM/PM box in step
    setV((p) => ({ ...p, start_time: t, ...(t && { shoot_time: Number(t.slice(0, 2)) < 12 ? "AM" : "PM" }) }));
  };
  const fe = state.fieldErrors ?? {};
  const moreOpen = !!(pre?.contact) || !!(v.start_time || v.end_time || prefill?.location || prefill?.notes) || !!(gig && (gig.owner_contact || gig.location || gig.next_action || gig.due_date || gig.notes || gig.photos_handover === "Complete")) || !!(fe.due_date || fe.paid_date);
  const err = (k: string) => (fe[k] ? <p className="text-bad text-xs mt-1" role="alert">{fe[k]}</p> : null);

  const TimeSelect = () => (
    <div>
      <label className="label" htmlFor="g-time">Shoot time</label>
      <select id="g-time" name="shoot_time" className="select" value={v.shoot_time} onChange={set("shoot_time")} data-testid="gig-time">
        <option value="">-</option><option>AM</option><option>PM</option>
      </select>
    </div>
  );
  const RoleSelect = () => (
    <div>
      <label className="label" htmlFor="g-role">Role</label>
      <select id="g-role" name="shooter_role" className="select" value={v.shooter_role} onChange={set("shooter_role")} data-testid="gig-role">
        <option>Main</option><option>2nd Shooter</option>
      </select>
    </div>
  );
  const PaidFields = () => (
    <>
      {gig?.invoice && v.paid && <input type="hidden" name="paid" value="on" />}
      <label className="flex items-center gap-3 min-h-11">
        <input type="checkbox" name={gig?.invoice ? undefined : "paid"} className="size-5 accent-[var(--accent)]" checked={v.paid} disabled={!!gig?.invoice}
          onChange={(e) => setV((p) => ({ ...p, paid: e.target.checked }))} data-testid="gig-paid" />
        <span>Paid{gig?.invoice ? ` (set from invoice ${gig.invoice.number})` : ""}</span>
      </label>
      {v.paid && !gig?.invoice && (
        <div>
          <label className="label" htmlFor="g-pd">Paid date (defaults to today)</label>
          <input id="g-pd" name="paid_date" type="date" className="input" value={v.paid_date} onChange={set("paid_date")} data-testid="gig-paid-date" />
          {err("paid_date")}
        </div>
      )}
    </>
  );

  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => action(fd));
      }}
    >
      {gig && <input type="hidden" name="id" value={gig.id} />}
      {calLink && <><input type="hidden" name="cal_id" value={calLink.cal} /><input type="hidden" name="cal_ev" value={calLink.ev} /></>}
      {state.error && <p role="alert" className="card border-bad text-bad text-sm" data-testid="gig-error">{state.error}</p>}

      <div className="card grid gap-3">
        <div>
          <label className="label" htmlFor="g-name">Job name</label>
          <input id="g-name" name="name" className="input" value={v.name} onChange={set("name")} maxLength={200} data-testid="gig-name" />
          {err("name")}
        </div>
        <div>
          <label className="label" htmlFor="g-client">Freelance client</label>
          <select id="g-client" name="client_id" className="select" value={v.client_id} onChange={pickClient} data-testid="gig-client">
            <option value="">- None (type a name below) -</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
          <Link href={`/clients/new?kind=freelance&next=${encodeURIComponent(gig ? `/gigs/${gig.id}/edit` : simple ? "/jobs/new?kind=freelance" : "/gigs/new")}`}
            className="text-sm text-amber underline min-h-11 inline-flex items-center" data-testid="gig-new-client">New freelance client</Link>
        </div>
        <div>
          <label className="label" htmlFor="g-owner">Hired by (owner name)</label>
          <input id="g-owner" name="owner_name" className="input" value={v.owner_name} onChange={set("owner_name")} data-testid="gig-owner" />
        </div>
        <div className={simple ? "" : "grid gap-3 grid-cols-2"}>
          <div>
            <label className="label" htmlFor="g-date">{simple ? "When" : "Shoot date"}</label>
            <input id="g-date" name="shoot_date" type="date" className="input" value={v.shoot_date} onChange={set("shoot_date")} data-testid="gig-date" />
            {err("shoot_date")}
            <ClashWarning date={v.shoot_date} skip={gig ? { kind: "freelance", id: gig.id } : undefined} />
          </div>
          {!simple && TimeSelect()}
        </div>
        {simple && (
          <div>
            <label className="label" htmlFor="g-loc-s">Where</label>
            <input id="g-loc-s" name="location" className="input" value={v.location} onChange={set("location")} data-testid="gig-location" />
          </div>
        )}
        <div className={simple ? "" : "grid gap-3 grid-cols-2"}>
          {!simple && RoleSelect()}
          <div>
            <label className="label" htmlFor="g-amt">{simple ? "How much (RM)" : "Payment (RM)"}</label>
            <input id="g-amt" name="payment_amount" className="input" inputMode="decimal" value={v.payment_amount} onChange={set("payment_amount")} data-testid="gig-amount" />
            {err("payment_amount")}
          </div>
        </div>
        {!simple && PaidFields()}
      </div>

      <details className="card" open={moreOpen}>
        <summary className="font-semibold cursor-pointer min-h-11 flex items-center" data-testid="gig-more">More details</summary>
      <div className="grid gap-3 mt-2">
        {simple && <div className="grid gap-3 grid-cols-2">{TimeSelect()}{RoleSelect()}</div>}
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="g-contact">Owner contact</label>
            <input id="g-contact" name="owner_contact" className="input" value={v.owner_contact} onChange={set("owner_contact")} data-testid="gig-contact" />
          </div>
          {!simple && (
            <div>
              <label className="label" htmlFor="g-loc">Location</label>
              <input id="g-loc" name="location" className="input" value={v.location} onChange={set("location")} data-testid="gig-location" />
            </div>
          )}
        </div>
        {simple && PaidFields()}
        <div className="grid gap-3 grid-cols-2">
          <div>
            <label className="label" htmlFor="g-start">Start time</label>
            <input id="g-start" name="start_time" type="time" className="input" value={v.start_time} onChange={setStart} data-testid="gig-start-time" />
            {err("start_time")}
          </div>
          <div>
            <label className="label" htmlFor="g-end">End time</label>
            <input id="g-end" name="end_time" type="time" className="input" value={v.end_time} onChange={set("end_time")} data-testid="gig-end-time" />
            {err("end_time")}
          </div>
          <p className="text-xs text-muted col-span-2 -mt-1">Optional. Used for the calendar entry; AM/PM follows the start time.</p>
        </div>
        <div>
          <label className="label" htmlFor="g-ho">Photos handover</label>
          <select id="g-ho" name="photos_handover" className="select" value={v.photos_handover} onChange={set("photos_handover")} data-testid="gig-handover">
            <option>Incomplete</option><option>Complete</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="g-na">Next action</label>
          <input id="g-na" name="next_action" className="input" value={v.next_action} onChange={set("next_action")} data-testid="gig-next-action" />
        </div>
        <div className="grid gap-3 grid-cols-2">
          <div>
            <label className="label" htmlFor="g-dd">Due date</label>
            <input id="g-dd" name="due_date" type="date" className="input" value={v.due_date} onChange={set("due_date")} data-testid="gig-due-date" />
            {err("due_date")}
          </div>
          <div>
            <label className="label" htmlFor="g-dt">Due time</label>
            <select id="g-dt" name="due_time" className="select" value={v.due_time} onChange={set("due_time")} data-testid="gig-due-time">
              <option value="">-</option><option>AM</option><option>PM</option>
            </select>
          </div>
        </div>
        <div>
          <label className="label" htmlFor="g-notes">Notes</label>
          <textarea id="g-notes" name="notes" className="textarea" rows={4} value={v.notes} onChange={set("notes")} data-testid="gig-notes" />
        </div>
      </div>
      </details>

      <div className="flex gap-3">
        <button className="btn flex-1 sm:flex-none" disabled={pending} data-testid="gig-save">{pending ? "Saving..." : gig ? "Save changes" : "Add job"}</button>
        <Link href="/jobs?kind=freelance" className="btn btn-ghost">Cancel</Link>
      </div>
    </form>
  );
}
