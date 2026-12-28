"use client";
import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { rm } from "@/lib/money";
import type { DepositDefaults } from "@/lib/depositSchedule";
import { createOwnJobAction } from "../../bookings/actions";
import { keepForm } from "@/lib/safeAction";
import { ClashWarning } from "../../jobs/ClashWarning";

export type PackageOption = { id: number; name: string; price: number; categoryId: number; category: string };
type ClientOption = { id: number; label: string; name: string };
type Initial = {
  clientId: number | null; title: string; notes: string; amount: string; phone: string;
  event: { label: string; eventDate: string; startTime: string; endTime: string; venue: string } | null;
};

const STATUSES = ["confirmed", "enquiry", "shot", "editing", "delivered", "closed", "cancelled"];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const num = (v: string) => Number(v.replace(/[,\s]/g, ""));
const plusDays = (d: string, n: number) => {
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};

const save = keepForm(createOwnJobAction);

/** Client, date and time, venue, package or amount. Everything else is optional and tucked away. */
export function QuickOwnForm({ clients, packages, deposit, today, initial, calLink }: {
  clients: ClientOption[]; packages: PackageOption[]; deposit: DepositDefaults; today: string; initial: Initial; calLink?: { cal: string; ev: string };
}) {
  const router = useRouter();
  const [state, action, pending] = useActionState(save, null);
  const [clientText, setClientText] = useState(() => clients.find((c) => c.id === initial.clientId)?.label ?? "");
  const [picked, setPicked] = useState<number | "new" | null>(initial.clientId);
  const [list, setList] = useState(false);
  const [active, setActive] = useState(-1);
  const [phone, setPhone] = useState(initial.phone);
  const [date, setDate] = useState(initial.event?.eventDate ?? "");
  const [start, setStart] = useState(initial.event?.startTime ?? "");
  const [end, setEnd] = useState(initial.event?.endTime ?? "");
  const [venue, setVenue] = useState(initial.event?.venue ?? "");
  const [pkgId, setPkgId] = useState("");
  const [amount, setAmount] = useState(initial.amount);
  const [plan, setPlan] = useState(false);
  const [pct, setPct] = useState(String(deposit.percent || 30));
  const [depDue, setDepDue] = useState(today);
  const [balDue, setBalDue] = useState<string | null>(null);
  const [title, setTitle] = useState(initial.title);
  const [status, setStatus] = useState("confirmed");
  const [notes, setNotes] = useState(initial.notes);
  const [more, setMore] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const text = clientText.trim();
  const exact = clients.find((c) => c.label.toLowerCase() === text.toLowerCase() || c.name.toLowerCase() === text.toLowerCase());
  const client = typeof picked === "number" ? clients.find((c) => c.id === picked) : picked === "new" ? undefined : exact;
  // Submitting (Enter) with the list still open must keep the typed name; `isNew` only decides what is shown.
  const sendNew = !client && !!text;
  const isNew = sendNew && (picked === "new" || !list);
  const matches = clients.filter((c) => !text || c.label.toLowerCase().includes(text.toLowerCase())).slice(0, 6);
  const options: (ClientOption | "new")[] = text && !exact ? [...matches, "new"] : matches;
  const pkg = packages.find((p) => String(p.id) === pkgId);
  const balance = balDue ?? (date || plusDays(today, deposit.termsDays));
  const categories = [...new Set(packages.map((p) => p.category))];

  const choose = (o: ClientOption | "new") => {
    if (o === "new") setPicked("new");
    else { setPicked(o.id); setClientText(o.label); }
    setList(false); setActive(-1);
    setErrors((e) => ({ ...e, client: "" }));
  };

  const check = () => ({
    client: !text && !title.trim() ? "Choose a client, or type a new client's name." : "",
    amount: amount.trim() && !(num(amount) >= 0) ? "Enter the amount as a number, like 2500." : "",
    end: start && end && end <= start ? "End time must be after the start time." : "",
    pct: plan && !(num(pct) >= 1 && num(pct) <= 99) ? "Enter a percentage from 1 to 99." : "",
  });
  /** Show a field's error when it is left; clear it as soon as it is fixed. */
  const blur = (k: keyof ReturnType<typeof check>) => () => setErrors((e) => ({ ...e, [k]: check()[k] }));
  const live = check();
  const err = (k: keyof typeof live) => (errors[k] && live[k] ? <p role="alert" id={`err-${k}`} className="text-badtext text-sm mt-1">{live[k]}</p> : null);
  const invalid = (k: keyof typeof live) => (errors[k] && live[k] ? { "aria-invalid": true, "aria-describedby": `err-${k}` } : {});

  const name = client?.name ?? text;
  const derived = [name, pkg?.category ?? pkg?.name].filter(Boolean).join(" · ");
  const event = { label: initial.event?.label ?? "", eventDate: date, startTime: start, endTime: end, venue };
  const payload = JSON.stringify({
    clientId: client?.id ?? null, categoryId: pkg?.categoryId ?? null, title: (title.trim() || derived).slice(0, 200), status, hasAlbum: false,
    notes: [pkg ? `Package: ${pkg.name}` : "", notes].filter(Boolean).join("\n"),
    expectedAmount: amount.trim() ? num(amount) : null,
    depositPercent: plan ? num(pct) : null, depositDue: plan ? depDue : "", balanceDue: plan ? balance : "",
    events: date || start || venue ? [event] : [],
  });

  return (
    <form action={action} noValidate className="grid gap-4" data-testid="booking-form"
      onSubmit={(e) => {
        const bad = Object.entries(check()).filter(([, v]) => v);
        if (!bad.length) return;
        e.preventDefault();
        setErrors(Object.fromEntries(bad));
        if (bad.some(([k]) => k === "end")) setMore(true);
        const id = { client: "own-client", amount: "own-amount", end: "own-end", pct: "own-dep-pct" }[bad[0][0] as keyof typeof live];
        requestAnimationFrame(() => document.getElementById(id)?.focus());
      }}>
      <input type="hidden" name="payload" value={payload} />
      {sendNew && <><input type="hidden" name="client_name" value={text} /><input type="hidden" name="client_phone" value={phone} /></>}
      {calLink && <><input type="hidden" name="cal_id" value={calLink.cal} /><input type="hidden" name="cal_ev" value={calLink.ev} /></>}

      <div>
        <label htmlFor="own-client" className="label">Client</label>
        <input id="own-client" data-testid="booking-client" className="input" autoComplete="off" role="combobox" aria-expanded={list} aria-controls="own-client-list" aria-autocomplete="list"
          aria-activedescendant={list && active >= 0 ? `own-client-opt-${active}` : undefined} placeholder="Type a name" value={clientText} {...invalid("client")}
          onChange={(e) => { setClientText(e.target.value); setPicked(null); setList(true); setActive(-1); }}
          onFocus={() => setList(!client)} onClick={() => setList(true)}
          onBlur={() => { setList(false); blur("client")(); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault(); setList(true);
              setActive((a) => (options.length ? (a + (e.key === "ArrowDown" ? 1 : a < 0 ? 0 : -1) + options.length) % options.length : -1));
            } else if (e.key === "Enter" && list && active >= 0 && options[active]) { e.preventDefault(); choose(options[active]); }
            else if (e.key === "Escape" && list) { e.preventDefault(); e.stopPropagation(); setList(false); }
          }} />
        <ul id="own-client-list" role="listbox" aria-label="Clients" hidden={!list || !options.length} className="list-none p-1 m-0 mt-1 rounded-[.6rem] border border-line bg-surface">
          {list && options.map((o, i) => (
            <li key={o === "new" ? "new" : o.id} id={`own-client-opt-${i}`} role="option" aria-selected={i === active} data-testid={o === "new" ? "client-new" : `client-option-${o.id}`}
              onPointerDown={(e) => e.preventDefault()} onClick={() => choose(o)}
              className={`min-h-11 px-3 flex items-center rounded-lg cursor-pointer hover:bg-surface2 ${i === active ? "bg-surface2 font-semibold" : ""}`}>
              {o === "new" ? `New client: ${text}` : o.label}
            </li>
          ))}
        </ul>
        {err("client")}
        {isNew && (
          <div className="mt-2">
            <p className="text-sm text-muted mb-2" role="status">New client “{text}” will be added.</p>
            <label htmlFor="own-phone" className="label">Phone (optional)</label>
            <input id="own-phone" data-testid="booking-client-phone" type="tel" className="input" maxLength={40} value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
        )}
      </div>

      <div>
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,8rem)] gap-2">
          <div><label htmlFor="own-date" className="label">Date</label><input id="own-date" data-testid="booking-event-date-0" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></div>
          <div><label htmlFor="own-start" className="label">Time</label><input id="own-start" data-testid="booking-event-start-0" type="time" className="input" value={start} onChange={(e) => setStart(e.target.value)} onBlur={blur("end")} /></div>
        </div>
        <ClashWarning date={date} />
      </div>

      <div><label htmlFor="own-venue" className="label">Venue</label><input id="own-venue" data-testid="booking-event-venue-0" className="input" value={venue} onChange={(e) => setVenue(e.target.value)} /></div>

      <div className="grid gap-2">
        {packages.length > 0 && (
          <div>
            <label htmlFor="own-package" className="label">Package</label>
            <select id="own-package" data-testid="booking-package" className="select" value={pkgId}
              onChange={(e) => {
                setPkgId(e.target.value);
                const p = packages.find((x) => String(x.id) === e.target.value);
                if (p) setAmount(String(p.price));
              }}>
              <option value="">Custom amount</option>
              {categories.map((c) => (
                <optgroup key={c} label={c}>{packages.filter((p) => p.category === c).map((p) => <option key={p.id} value={p.id}>{p.name} · {rm(p.price)}</option>)}</optgroup>
              ))}
            </select>
          </div>
        )}
        <div>
          <label htmlFor="own-amount" className="label">Amount (RM)</label>
          <input id="own-amount" data-testid="booking-expected" inputMode="decimal" className="input" value={amount} onChange={(e) => setAmount(e.target.value)} onBlur={blur("amount")} {...invalid("amount")} />
          {err("amount")}
        </div>
      </div>

      <div className="grid gap-2">
        <label className="flex items-center gap-2 min-h-11 text-sm">
          <input type="checkbox" className="size-5" data-testid="booking-plan-toggle" checked={plan} onChange={(e) => setPlan(e.target.checked)} />
          Add a deposit
        </label>
        {plan && (
          <>
            <div>
              <label htmlFor="own-dep-pct" className="label">Deposit %</label>
              <input id="own-dep-pct" data-testid="booking-dep-pct" inputMode="decimal" className="input" value={pct} onChange={(e) => setPct(e.target.value)} onBlur={blur("pct")} {...invalid("pct")} />
              {err("pct")}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div><label htmlFor="own-dep-due" className="label">Deposit due</label><input id="own-dep-due" data-testid="booking-dep-due" type="date" className="input" value={depDue} onChange={(e) => setDepDue(e.target.value)} /></div>
              <div><label htmlFor="own-bal-due" className="label">Balance due</label><input id="own-bal-due" data-testid="booking-bal-due" type="date" className="input" value={balance} onChange={(e) => setBalDue(e.target.value)} /></div>
            </div>
          </>
        )}
      </div>

      <details open={more} onToggle={(e) => setMore(e.currentTarget.open)} data-testid="booking-more">
        <summary className="cursor-pointer font-semibold min-h-11 flex items-center">More details</summary>
        <div className="grid gap-4">
          <div><label htmlFor="own-title" className="label">Title</label><input id="own-title" data-testid="booking-title" className="input" maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={derived || "Client · package"} /></div>
          <div>
            <label htmlFor="own-status" className="label">Status</label>
            <select id="own-status" data-testid="booking-status" className="select" value={status} onChange={(e) => setStatus(e.target.value)}>
              {STATUSES.map((s) => <option key={s} value={s}>{cap(s)}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="own-end" className="label">End time</label>
            <input id="own-end" data-testid="booking-event-end-0" type="time" className="input" value={end} onChange={(e) => setEnd(e.target.value)} onBlur={blur("end")} {...invalid("end")} />
            {err("end")}
          </div>
          <div><label htmlFor="own-notes" className="label">Notes</label><textarea id="own-notes" data-testid="booking-notes" rows={3} className="textarea" value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
        </div>
      </details>

      {state?.error && <p role="alert" data-testid="booking-error" className="text-badtext text-sm">{state.error}</p>}
      <div className="flex gap-2 justify-end sticky bottom-0 bg-bg py-2">
        <button type="button" className="btn btn-ghost" onClick={() => router.push("/own", { scroll: false })}>Cancel</button>
        <button type="submit" disabled={pending} data-testid="booking-save" className="btn grow md:grow-0">{pending ? "Saving…" : "Save job"}</button>
      </div>
    </form>
  );
}
