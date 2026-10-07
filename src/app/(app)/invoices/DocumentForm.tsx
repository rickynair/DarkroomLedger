"use client";
import { useActionState, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { computeTotals, rm, round2, stageAmount } from "@/lib/money";
import { saveDocumentAction } from "./actions";
import { depositSchedule, type DepositDefaults } from "@/lib/depositSchedule";
import { QUICK_EXTRA_NAMES } from "@/lib/extras";
import type { CatalogMap } from "./formData";

type Ev = { k: number; label: string; eventDate: string; startTime: string; endTime: string; venue: string };
type It = { k: number; description: string; qty: string; rate: string; inclusions: string[]; catalogItemId: number | null; customised: boolean };
type St = { k: number; id: number | null; label: string; amountType: "percent" | "amount"; amountValue: string; dueDate: string };

export type FormInitial = {
  clientId: number | null; categoryId: number | null; bookingId: number | null; issueDate: string; dueDate: string;
  events: Omit<Ev, "k">[]; items: Omit<It, "k">[];
  discountType: "percent" | "amount"; discountValue: string; taxEnabled: boolean; taxRate: string;
  notes: string; termsText: string; stages: Omit<St, "k">[];
};

function plusDays(date: string, n: number) {
  const d = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return "";
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const strip = <T extends { k: number }>(o: T): Omit<T, "k"> => {
  const c = { ...o } as Partial<T>;
  delete c.k;
  return c as Omit<T, "k">;
};

export function DocumentForm({
  type, id, number, initial, clients, categories, catalogs, bookings = [], depositDefaults,
}: {
  type: "invoice" | "quote"; id: number | null; number: string | null; initial: FormInitial;
  clients: { id: number; label: string; kind?: "own" | "freelance" }[]; categories: { id: number; name: string }[]; catalogs: CatalogMap; bookings?: { id: number; label: string }[];
  depositDefaults?: DepositDefaults;
}) {
  const isInvoice = type === "invoice";
  const action = saveDocumentAction.bind(null, type, id);
  const [state, formAction, pending] = useActionState(action, null);
  const seq = useRef(1000);
  const nk = () => ++seq.current;

  const [clientId, setClientId] = useState<number | null>(initial.clientId);
  const [categoryId, setCategoryId] = useState<number | null>(initial.categoryId);
  const [bookingId, setBookingId] = useState<number | null>(initial.bookingId);
  const [issueDate, setIssueDate] = useState(initial.issueDate);
  const [dueDate, setDueDate] = useState(initial.dueDate);
  const [dueTouched, setDueTouched] = useState(id != null); // existing documents keep their saved due date
  const dueOffset = isInvoice ? 14 : 30;
  function changeIssue(v: string) {
    setIssueDate(v);
    if (!dueTouched) {
      const nd = plusDays(v, dueOffset);
      if (nd) setDueDate(nd);
    }
  }
  const dueBefore = !!dueDate && !!issueDate && dueDate < issueDate;
  const [events, setEvents] = useState<Ev[]>(() => initial.events.map((e, i) => ({ ...e, k: i })));
  const [items, setItems] = useState<It[]>(() =>
    (initial.items.length ? initial.items : [{ description: "", qty: "1", rate: "", inclusions: [], catalogItemId: null, customised: false }]).map((e, i) => ({ ...e, k: 100 + i })));
  const [discountType, setDiscountType] = useState(initial.discountType);
  const [discountValue, setDiscountValue] = useState(initial.discountValue);
  const [taxEnabled, setTaxEnabled] = useState(initial.taxEnabled);
  const [taxRate, setTaxRate] = useState(initial.taxRate);
  const [notes, setNotes] = useState(initial.notes);
  const [terms, setTerms] = useState(initial.termsText);
  const [stages, setStages] = useState<St[]>(() => initial.stages.map((s, i) => ({ ...s, k: 500 + i })));
  // Deposit-first: a brand-new invoice starts with "Booking deposit" + "Balance" that follow the issue/event dates
  // until the owner edits any stage (then the stages are theirs, exactly like manual stages).
  const canAskDeposit = isInvoice && id == null && (depositDefaults?.percent ?? 0) > 0;
  const [autoDeposit, setAutoDeposit] = useState(canAskDeposit && initial.stages.length === 0);
  const sched = useMemo(
    () => depositSchedule({ percent: depositDefaults?.percent ?? 0, termsDays: depositDefaults?.termsDays ?? 7, issueDate, eventDates: events.map((e) => e.eventDate) })
      .map((x, i) => ({ ...x, k: 500 + i, id: null }) as St),
    [depositDefaults, issueDate, events],
  );
  const shown: St[] = autoDeposit ? sched : stages;
  const editStages = (fn: (cur: St[]) => St[]) => { setStages(fn(shown)); setAutoDeposit(false); };
  const depositOn = shown.some((x) => x.label === "Booking deposit");
  const focusK = useRef<number | null>(null);

  const totals = useMemo(
    () => computeTotals({
      items: items.map((i) => ({ qty: Number(i.qty) || 0, rate: Number(i.rate) || 0 })),
      discountType, discountValue, taxEnabled, taxRate,
    }),
    [items, discountType, discountValue, taxEnabled, taxRate],
  );
  const stageTotal = round2(shown.reduce((s, st) => s + stageAmount(totals.total, { amount_type: st.amountType, amount_value: st.amountValue }), 0));
  const stageDiff = round2(stageTotal - totals.total);
  const stagesMismatch = shown.length > 0 && Math.abs(stageDiff) > 0.01;

  function pickCategory(v: string) {
    const next = v ? Number(v) : null;
    const prevTerms = categoryId ? catalogs[categoryId]?.terms ?? "" : "";
    setCategoryId(next);
    // Replace terms only if the user hasn't customised them.
    if (!terms.trim() || terms === prevTerms) setTerms(next ? catalogs[next]?.terms ?? "" : "");
  }

  function addChip(chip: CatalogMap[number]["chips"][number], focusQty = false) {
    const line: Omit<It, "k"> = {
      description: chip.name, qty: "1", rate: String(chip.price),
      inclusions: chip.kind === "package" ? chip.inclusions : [], catalogItemId: chip.id, customised: false,
    };
    const k = nk();
    if (focusQty) focusK.current = k;
    setItems((cur) => {
      const blank = cur.length === 1 && !cur[0].description.trim() && !cur[0].rate;
      return blank ? [{ ...line, k }] : [...cur, { ...line, k }];
    });
  }

  const upItem = (k: number, p: Partial<It>) => setItems((c) => c.map((i) => (i.k === k ? { ...i, ...p } : i)));
  /** Editing description, rate or inclusions of a catalog-derived line marks it as customised. */
  const editItem = (k: number, p: Partial<It>) =>
    setItems((c) => c.map((i) => (i.k === k ? { ...i, ...p, customised: i.customised || i.catalogItemId != null } : i)));
  const upEv = (k: number, p: Partial<Ev>) => setEvents((c) => c.map((i) => (i.k === k ? { ...i, ...p } : i)));
  const upSt = (k: number, p: Partial<St>) => editStages((c) => c.map((i) => (i.k === k ? { ...i, ...p } : i)));

  function preset() {
    const lastEvent = [...events].map((e) => e.eventDate).filter(Boolean).sort().pop() ?? "";
    setAutoDeposit(false);
    setStages([
      { k: nk(), id: null, label: "Booking deposit", amountType: "percent", amountValue: "30", dueDate: issueDate },
      { k: nk(), id: null, label: "2nd payment", amountType: "percent", amountValue: "40", dueDate: "" },
      { k: nk(), id: null, label: "Balance", amountType: "percent", amountValue: "30", dueDate: lastEvent || dueDate },
    ]);
  }

  const payload = JSON.stringify({
    clientId, categoryId, bookingId, issueDate, dueDate,
    events: events.filter((e) => e.eventDate || e.label || e.venue).map(strip),
    items: items.filter((i) => i.description.trim() || i.rate).map(strip),
    discountType, discountValue, taxEnabled, taxRate, notes, termsText: terms,
    stages: isInvoice ? shown.map(strip) : [],
  });

  const chips = categoryId ? catalogs[categoryId]?.chips ?? [] : [];
  const groups: [string, string][] = [["package", "Packages"], ["unit", "Services"], ["addon", "Add-ons"]];
  const quick = chips.filter((c) => QUICK_EXTRA_NAMES.includes(c.name));
  const sectionTitle = "font-semibold";

  return (
    <form action={formAction} className="grid gap-4" data-testid="doc-form">
      <input type="hidden" name="payload" value={payload} />
      {state?.error && <p role="alert" data-testid="doc-error" className="card text-bad text-sm">{state.error}</p>}

      <section className="card grid gap-4 md:grid-cols-2">
        <h2 className={`${sectionTitle} md:col-span-2`}>{isInvoice ? "Invoice" : "Quote"} details</h2>
        <div>
          <label className="label">Number</label>
          <div className="min-h-11 flex items-center text-sm" data-testid="doc-number">{number ?? `Assigned on first save (${isInvoice ? "INV" : "QUO"}-0000)`}</div>
        </div>
        <div>
          <label htmlFor="doc-client" className="label">Client</label>
          <select id="doc-client" data-testid="doc-client" className="select" value={clientId ?? ""} onChange={(e) => setClientId(e.target.value ? Number(e.target.value) : null)}>
            <option value="">Select a client…</option>
            {clients.some((c) => c.kind === "freelance") ? (
              <>
                {clients.some((c) => c.kind !== "freelance") && (
                  <optgroup label="Own projects">{clients.filter((c) => c.kind !== "freelance").map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</optgroup>
                )}
                <optgroup label="Freelance">{clients.filter((c) => c.kind === "freelance").map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</optgroup>
              </>
            ) : clients.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
          {clients.length === 0 && (
            <p className="text-sm text-muted mt-1">
              <Link className="text-amber underline" href="/clients/new?kind=own">Add a client</Link> or{" "}
              <Link className="text-amber underline" href="/clients/new?kind=freelance">add a freelance client</Link> first.
            </p>
          )}
        </div>
        <div className="md:col-span-2">
          <label htmlFor="doc-category" className="label">Category</label>
          <select id="doc-category" data-testid="doc-category" className="select" value={categoryId ?? ""} onChange={(e) => pickCategory(e.target.value)}>
            <option value="">No category</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        {(bookings.length > 0 || bookingId) && (
          <div className="md:col-span-2">
            <label htmlFor="doc-booking" className="label">Booking (optional)</label>
            <select id="doc-booking" data-testid="doc-booking" className="select" value={bookingId ?? ""} onChange={(e) => setBookingId(e.target.value ? Number(e.target.value) : null)}>
              <option value="">No booking</option>
              {bookings.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
            </select>
          </div>
        )}
        <div>
          <label htmlFor="doc-issue-date" className="label">Issue date</label>
          <input id="doc-issue-date" data-testid="doc-issue-date" type="date" className="input" value={issueDate} onChange={(e) => changeIssue(e.target.value)} required />
        </div>
        <div>
          <label htmlFor="doc-due-date" className="label">{isInvoice ? "Due date" : "Valid until"}</label>
          <input id="doc-due-date" data-testid="doc-due-date" type="date" className="input" value={dueDate} onChange={(e) => { setDueTouched(true); setDueDate(e.target.value); }} aria-invalid={dueBefore || undefined} />
          {dueBefore && <p role="alert" data-testid="doc-due-hint" className="text-bad text-sm mt-1">Due date is before the issue date.</p>}
        </div>
      </section>

      <section className="card grid gap-3">
        <h2 className={sectionTitle}>Dates &amp; venues</h2>
        {events.length === 0 && <p className="text-sm text-muted">No event dates yet. Add one for each shoot day.</p>}
        {events.map((e, n) => (
          <div key={e.k} className="grid gap-3 border border-line rounded-lg p-3 md:grid-cols-2" data-testid={`doc-event-${n}`}>
            <div>
              <label htmlFor={`ev-label-${n}`} className="label">Label</label>
              <input id={`ev-label-${n}`} data-testid={`doc-event-label-${n}`} className="input" placeholder="e.g. Wedding day" value={e.label} onChange={(x) => upEv(e.k, { label: x.target.value })} />
            </div>
            <div>
              <label htmlFor={`ev-date-${n}`} className="label">Date</label>
              <input id={`ev-date-${n}`} data-testid={`doc-event-date-${n}`} type="date" className="input" value={e.eventDate} onChange={(x) => upEv(e.k, { eventDate: x.target.value })} />
            </div>
            <div>
              <label htmlFor={`ev-start-${n}`} className="label">Start time</label>
              <input id={`ev-start-${n}`} data-testid={`doc-event-start-${n}`} type="time" className="input" value={e.startTime} onChange={(x) => upEv(e.k, { startTime: x.target.value })} />
            </div>
            <div>
              <label htmlFor={`ev-end-${n}`} className="label">End time</label>
              <input id={`ev-end-${n}`} data-testid={`doc-event-end-${n}`} type="time" className="input" value={e.endTime} onChange={(x) => upEv(e.k, { endTime: x.target.value })} aria-invalid={e.startTime && e.endTime && e.endTime <= e.startTime ? true : undefined} />
              {e.startTime && e.endTime && e.endTime <= e.startTime && <p role="alert" data-testid={`doc-event-time-hint-${n}`} className="text-bad text-sm mt-1">End time must be after the start time.</p>}
            </div>
            <div className="md:col-span-2">
              <label htmlFor={`ev-venue-${n}`} className="label">Venue</label>
              <input id={`ev-venue-${n}`} data-testid={`doc-event-venue-${n}`} className="input" value={e.venue} onChange={(x) => upEv(e.k, { venue: x.target.value })} />
            </div>
            <div className="md:col-span-2">
              <button type="button" className="btn btn-ghost btn-danger" data-testid={`doc-event-remove-${n}`} onClick={() => setEvents((c) => c.filter((i) => i.k !== e.k))}>Remove date</button>
            </div>
          </div>
        ))}
        <div>
          <button type="button" className="btn btn-ghost" data-testid="doc-add-event"
            onClick={() => setEvents((c) => [...c, { k: nk(), label: "", eventDate: "", startTime: "", endTime: "", venue: "" }])}>+ Add date</button>
        </div>
      </section>

      <section className="card grid gap-3">
        <h2 className={sectionTitle}>Line items</h2>
        {categoryId && chips.length > 0 && (
          <div className="grid gap-2" data-testid="doc-chips">
            <p className="text-xs text-muted">Tap to add from the catalog</p>
            {groups.map(([kind, title]) => {
              const list = chips.filter((c) => c.kind === kind && !quick.includes(c));
              if (!list.length) return null;
              return (
                <div key={kind}>
                  <div className="text-xs text-muted mb-1">{title}</div>
                  <div className="flex flex-wrap gap-2">
                    {list.map((c) => (
                      <button key={c.id} type="button" data-testid={`doc-chip-${c.id}`} onClick={() => addChip(c)}
                        className="min-h-11 px-3 rounded-full border border-line bg-surface2 text-sm hover:border-amber text-left">
                        + {c.name} <span className="text-amber">{rm(c.price)}</span>{c.unitLabel ? <span className="text-muted"> {c.unitLabel}</span> : null}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        {categoryId && quick.length > 0 && (
          <div data-testid="doc-quick-extras">
            <div className="text-xs text-muted mb-1">Quick extras</div>
            <div className="flex flex-wrap gap-2">
              {quick.map((c) => (
                <button key={c.id} type="button" data-testid={`doc-chip-${c.id}`} data-extra={c.name} onClick={() => addChip(c, true)}
                  className="min-h-11 px-3 rounded-full border border-line bg-surface2 text-sm hover:border-amber text-left">
                  + {c.name} <span className="text-amber">{rm(c.price)}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        {categoryId && chips.length === 0 && <p className="text-sm text-muted">No active catalog items for this category yet.</p>}
        {items.map((it, n) => (
          <div key={it.k} className="grid gap-3 border border-line rounded-lg p-3 grid-cols-2 md:grid-cols-[1fr_6rem_8rem_auto]" data-testid={`doc-item-${n}`}>
            <div className="col-span-2 md:col-span-1">
              <label htmlFor={`it-desc-${n}`} className="label">Description</label>
              <input id={`it-desc-${n}`} data-testid={`doc-item-desc-${n}`} className="input" value={it.description} onChange={(e) => editItem(it.k, { description: e.target.value })} />
            </div>
            <div>
              <label htmlFor={`it-qty-${n}`} className="label">Qty</label>
              <input id={`it-qty-${n}`} ref={(el) => { if (el && focusK.current === it.k) { focusK.current = null; el.focus(); el.select(); } }} data-testid={`doc-item-qty-${n}`} type="number" inputMode="decimal" min="0" step="0.01" className="input" value={it.qty} onChange={(e) => upItem(it.k, { qty: e.target.value })} />
            </div>
            <div>
              <label htmlFor={`it-rate-${n}`} className="label">Rate (RM)</label>
              <input id={`it-rate-${n}`} data-testid={`doc-item-rate-${n}`} type="number" inputMode="decimal" min="0" step="0.01" className="input" value={it.rate} onChange={(e) => editItem(it.k, { rate: e.target.value })} />
            </div>
            <div className="col-span-2 md:col-span-1 flex items-end justify-between gap-3">
              <span className="text-sm font-semibold min-h-11 flex items-center" data-testid={`doc-item-amount-${n}`}>{rm((Number(it.qty) || 0) * (Number(it.rate) || 0))}</span>
              <button type="button" className="btn btn-ghost btn-danger" aria-label={`Remove line ${n + 1}`} data-testid={`doc-item-remove-${n}`}
                onClick={() => setItems((c) => (c.length > 1 ? c.filter((i) => i.k !== it.k) : [{ ...c[0], description: "", rate: "", qty: "1", inclusions: [], catalogItemId: null, customised: false }]))}>Remove</button>
            </div>
            {it.customised && (
              <p className="col-span-2 md:col-span-4"><span className="badge badge-sent" data-testid={`doc-item-customised-${n}`}>Customised</span></p>
            )}
            {it.inclusions.length > 0 && (
              <ul className="col-span-2 md:col-span-4 list-disc pl-5 text-sm text-muted" data-testid={`doc-item-inclusions-${n}`}>
                {it.inclusions.map((x, i) => <li key={i}>{x}</li>)}
              </ul>
            )}
            <details className="col-span-2 md:col-span-4 text-sm">
              <summary className="cursor-pointer min-h-11 flex items-center text-muted">Edit inclusions</summary>
              <label htmlFor={`it-inc-${n}`} className="label">One inclusion per line</label>
              <textarea id={`it-inc-${n}`} data-testid={`doc-item-inclusions-edit-${n}`} rows={4} className="textarea"
                value={it.inclusions.join("\n")} onChange={(e) => editItem(it.k, { inclusions: e.target.value.split("\n") })} />
            </details>
          </div>
        ))}
        <div>
          <button type="button" className="btn btn-ghost" data-testid="doc-add-item"
            onClick={() => setItems((c) => [...c, { k: nk(), description: "", qty: "1", rate: "", inclusions: [], catalogItemId: null, customised: false }])}>+ Add line</button>
        </div>
      </section>

      <section className="card grid gap-4 md:grid-cols-2">
        <h2 className={`${sectionTitle} md:col-span-2`}>Discount &amp; tax</h2>
        <div>
          <label htmlFor="doc-discount-value" className="label">Discount</label>
          <div className="flex gap-2">
            <input id="doc-discount-value" data-testid="doc-discount-value" type="number" inputMode="decimal" min="0" step="0.01" className="input" value={discountValue} onChange={(e) => setDiscountValue(e.target.value)} />
            <select aria-label="Discount type" data-testid="doc-discount-type" className="select !w-28" value={discountType} onChange={(e) => setDiscountType(e.target.value as "percent" | "amount")}>
              <option value="percent">%</option><option value="amount">RM</option>
            </select>
          </div>
        </div>
        <div>
          <label className="flex items-center gap-2 min-h-11 text-sm">
            <input type="checkbox" className="size-5" data-testid="doc-tax-toggle" checked={taxEnabled} onChange={(e) => setTaxEnabled(e.target.checked)} />
            Apply tax
          </label>
          {taxEnabled && (
            <>
              <label htmlFor="doc-tax-rate" className="label">Tax rate (%)</label>
              <input id="doc-tax-rate" data-testid="doc-tax-rate" type="number" inputMode="decimal" min="0" max="100" step="0.01" className="input" value={taxRate} onChange={(e) => setTaxRate(e.target.value)} />
            </>
          )}
        </div>
        <dl className="md:col-span-2 border-t border-line pt-3 grid gap-1 text-sm" data-testid="doc-totals">
          <div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd data-testid="doc-subtotal">{rm(totals.subtotal)}</dd></div>
          {totals.discount > 0 && <div className="flex justify-between"><dt className="text-muted">Discount</dt><dd>− {rm(totals.discount)}</dd></div>}
          {taxEnabled && <div className="flex justify-between"><dt className="text-muted">Tax</dt><dd data-testid="doc-tax-amount">{rm(totals.tax)}</dd></div>}
          <div className="flex justify-between font-bold text-lg"><dt>Total</dt><dd data-testid="doc-total">{rm(totals.total)}</dd></div>
        </dl>
      </section>

      {isInvoice && (
        <section className="card grid gap-3" data-testid="doc-stages">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <h2 className={sectionTitle}>Payment schedule</h2>
            <button type="button" className="btn btn-ghost" data-testid="stage-preset" onClick={preset}>Deposit 30% / 2nd 40% / Balance 30%</button>
          </div>
          {canAskDeposit && (
            <label className="flex items-center gap-2 min-h-11 text-sm font-medium">
              <input type="checkbox" className="size-5" data-testid="deposit-toggle" checked={depositOn}
                onChange={(e) => { if (e.target.checked) setAutoDeposit(true); else { setAutoDeposit(false); setStages([]); } }} />
              Ask for a deposit ({depositDefaults?.percent}%)
            </label>
          )}
          {shown.length === 0 && <p className="text-sm text-muted">No stages: the full amount is due by the due date.</p>}
          {shown.map((s, n) => (
            <div key={s.k} className="grid gap-3 border border-line rounded-lg p-3 grid-cols-2 md:grid-cols-[1fr_8rem_6rem_10rem]" data-testid={`stage-${n}`}>
              <div className="col-span-2 md:col-span-1">
                <label htmlFor={`st-label-${n}`} className="label">Label</label>
                <input id={`st-label-${n}`} data-testid={`stage-label-${n}`} className="input" list="stage-labels" value={s.label} onChange={(e) => upSt(s.k, { label: e.target.value })} />
              </div>
              <div>
                <label htmlFor={`st-amount-${n}`} className="label">Amount</label>
                <input id={`st-amount-${n}`} data-testid={`stage-amount-${n}`} type="number" inputMode="decimal" min="0" step="0.01" className="input" value={s.amountValue} onChange={(e) => upSt(s.k, { amountValue: e.target.value })} />
              </div>
              <div>
                <label htmlFor={`st-type-${n}`} className="label">Type</label>
                <select id={`st-type-${n}`} data-testid={`stage-type-${n}`} className="select" value={s.amountType} onChange={(e) => upSt(s.k, { amountType: e.target.value as "percent" | "amount" })}>
                  <option value="percent">%</option><option value="amount">RM</option>
                </select>
              </div>
              <div className="col-span-2 md:col-span-1">
                <label htmlFor={`st-due-${n}`} className="label">Due date</label>
                <input id={`st-due-${n}`} data-testid={`stage-due-${n}`} type="date" className="input" value={s.dueDate} onChange={(e) => upSt(s.k, { dueDate: e.target.value })} />
              </div>
              <div className="col-span-2 md:col-span-4 flex items-center justify-between gap-3">
                <span className="text-sm" data-testid={`stage-rm-${n}`}>{rm(stageAmount(totals.total, { amount_type: s.amountType, amount_value: s.amountValue }))}</span>
                <button type="button" className="btn btn-ghost btn-danger" data-testid={`stage-remove-${n}`} onClick={() => editStages((c) => c.filter((i) => i.k !== s.k))}>Remove</button>
              </div>
            </div>
          ))}
          <datalist id="stage-labels"><option value="Booking deposit" /><option value="2nd payment" /><option value="Balance" /></datalist>
          <div>
            <button type="button" className="btn btn-ghost" data-testid="stage-add"
              onClick={() => editStages((c) => [...c, { k: nk(), id: null, label: c.length === 0 ? "Booking deposit" : "", amountType: "percent", amountValue: "", dueDate: "" }])}>+ Add stage</button>
          </div>
          {shown.length > 0 && (
            <p data-testid="stage-summary" className={`text-sm ${stagesMismatch ? "text-amber" : "text-muted"}`} role={stagesMismatch ? "alert" : undefined}>
              Stages total {rm(stageTotal)} of {rm(totals.total)}.
              {stagesMismatch && ` Off by ${rm(Math.abs(stageDiff))}: stages must add up to the total before you can mark the invoice as sent.`}
            </p>
          )}
        </section>
      )}

      <section className="card grid gap-4">
        <div>
          <label htmlFor="doc-notes" className="label">Notes</label>
          <textarea id="doc-notes" data-testid="doc-notes" rows={3} className="textarea" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
        <div>
          <label htmlFor="doc-terms" className="label">Terms &amp; conditions (editable for this document)</label>
          <textarea id="doc-terms" data-testid="doc-terms" rows={6} className="textarea" value={terms} onChange={(e) => setTerms(e.target.value)} />
        </div>
      </section>

      <div className="action-bar flex flex-row gap-2 sm:justify-end">
        <span className="sm:hidden self-center text-sm font-bold order-first pr-1" aria-hidden="true">{rm(totals.total)}</span>
        <Link href={id ? `/${isInvoice ? "invoices" : "quotes"}/${id}` : `/${isInvoice ? "invoices" : "quotes"}`} className="btn btn-ghost">Cancel</Link>
        <button type="submit" disabled={pending} data-testid="doc-save" className="btn flex-1 sm:flex-none">{pending ? "Saving…" : id ? "Save changes" : `Save ${type}`}</button>
      </div>
    </form>
  );
}
